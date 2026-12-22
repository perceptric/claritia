#!/usr/bin/env bash
# Runs on the OVH server. Pulls the newest Claritia images and restarts the containers whose image changed. Docker
# leaves the rest running. It finds the Compose projects from the containers that run these images, so it needs no
# folder names and never edits a file on the server.
# GitHub Actions calls it over SSH on every push to main (.github/workflows/build-images.yml, job
# "deploy"), as "deploy.sh <commit>". By hand, on the server: ./deploy.sh
# The workflow then waits until https://app.tryclaritia.com/api/version shows the new commit, so a deploy that didn't
# happen fails the run.
#
# Setup, once, on the server (README, Deploy):
#   1. Put this file at /docker/claritia-web/deploy.sh (any folder works) and chmod +x it.
#   2. The SSH user needs Docker (the docker group), a ghcr.io login that can pull these images, and read access to
#      the apps' Compose folders, .env included. It never writes them.
#   3. In that user's ~/.ssh/authorized_keys, lock the CI key to this script and nothing else:
#        command="/docker/claritia-web/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... github-deploy
set -euo pipefail

# The images this deploys, by name: any registry, owner or tag.
IMAGES="claritia-web claritia-runner claritia-relay claritia-intel"
# The image that carries the newest copy of this script (Dockerfile copies it to deploy/deploy.sh).
SCRIPT_IMAGE=claritia-web

SELF=$(readlink -f "$0")
[ -n "${DEPLOY_TMP:-}" ] && trap 'rm -f "$DEPLOY_TMP"' EXIT

# The commit GitHub Actions sent (ssh ... deploy.sh <commit>), only to say what this deploy is for.
COMMIT=""
for word in ${SSH_ORIGINAL_COMMAND:-} "$@"; do
  [[ "$word" =~ ^[0-9a-f]{40}$ ]] && COMMIT=$word
done
echo "deploy: ${COMMIT:+commit $COMMIT, }images $IMAGES"

# One line for each container that runs one of IMAGES: image|project|folder|compose files.
containers() {
  local ids image project dir files name want
  ids=$(docker ps -aq)
  [ -n "$ids" ] || return 0
  # shellcheck disable=SC2086
  # A container that goes away meanwhile is left out.
  { docker inspect -f '{{.Config.Image}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{index .Config.Labels "com.docker.compose.project.config_files"}}' $ids 2>/dev/null || true; } |
    while IFS='|' read -r image project dir files; do
      name=${image##*/}
      name=${name%%[:@]*}
      for want in $IMAGES; do
        if [ "$name" = "$want" ]; then printf '%s|%s|%s|%s\n' "$image" "$project" "$dir" "$files"; fi
      done
    done | sort -u
}

# docker compose for one project, with the files it was started with.
compose() {
  local project=$1 dir=$2 files=$3 file args=()
  shift 3
  IFS=, read -r -a list <<< "$files"
  for file in "${list[@]}"; do
    [ -f "$file" ] && args+=(-f "$file")
  done
  (cd "$dir" && docker compose -p "$project" "${args[@]}" "$@")
}

ROWS=$(containers)
if [ -z "$ROWS" ]; then
  echo "deploy: no container on this server runs $IMAGES. Start the apps once by hand first." >&2
  exit 1
fi
PROJECTS=$(printf '%s\n' "$ROWS" | cut -d'|' -f2- | sort -u)
SCRIPT_REF=$(printf '%s\n' "$ROWS" | while IFS='|' read -r image _; do
  name=${image##*/}
  [ "${name%%[:@]*}" = "$SCRIPT_IMAGE" ] && { echo "$image"; break; }
done || true)

each_project() {
  local project dir files
  while IFS='|' read -r project dir files; do
    if [ -z "$project" ] || [ ! -d "$dir" ]; then
      echo "deploy: a container runs one of $IMAGES outside a Compose folder this user can see ($project $dir). Skipping it." >&2
      continue
    fi
    echo "deploy: $1 $project"
    compose "$project" "$dir" "$files" "${@:2}" < /dev/null
  done <<< "$PROJECTS"
}

# Pulled already when an older copy of this script handed over to this one.
if [ -z "${DEPLOY_TMP:-}" ]; then
  each_project pulling pull
fi

# This script keeps itself current: the app's image carries the newest copy. If it differs from this one, run that one
# instead, so a change to the deploy needs nothing done on the server. The copy on disk is replaced too when this user
# may write it.
if [ -z "${DEPLOY_TMP:-}" ] && [ -n "$SCRIPT_REF" ]; then
  NEW=$(mktemp)
  if docker run --rm --entrypoint cat "$SCRIPT_REF" deploy/deploy.sh > "$NEW" 2>/dev/null && head -n 1 "$NEW" | grep -q '^#!' && ! cmp -s "$NEW" "$SELF"; then
    cp "$NEW" "$SELF" 2>/dev/null || true
    echo "deploy: running the newest deploy script"
    DEPLOY_TMP="$NEW" exec bash "$NEW" "$@"
  fi
  rm -f "$NEW"
fi

# Database migrations -------------------------------------------------------------------------------------------------
# New files in supabase/migrations run here, before the apps restart, so new code never meets an old database. Each file
# runs in one transaction together with its row in claritia_ops.migrations: it either ran whole and is recorded, or it
# didn't run. A file that fails stops the deploy, and the apps keep running the version they had.
# The database is the supabase/postgres container of a Compose project with "claritia" in its name, so another
# product's database on this server is never touched. Files up to BASELINE were run by hand before this existed: they
# are recorded as run and never run here.
BASELINE=226

# The id of Claritia's database container, when exactly one is running.
db_container() {
  local ids found
  ids=$(docker ps -q)
  [ -n "$ids" ] || return 0
  # shellcheck disable=SC2086
  found=$({ docker inspect -f '{{.Id}}|{{.Config.Image}}|{{index .Config.Labels "com.docker.compose.project"}}|{{.State.Running}}' $ids 2>/dev/null || true; } |
    while IFS='|' read -r id image project running; do
      [ "$running" = true ] || continue
      case "${image%%[:@]*}" in */supabase/postgres | supabase/postgres) ;; *) continue ;; esac
      case "$project" in *claritia*) echo "$id" ;; esac
    done | sort -u)
  if [ "$(printf '%s' "$found" | grep -c .)" = 1 ]; then echo "$found"; fi
}

# As supabase_admin, with the password the database container already has: tables made in Supabase Studio's SQL editor
# (most up to 226) belong to supabase_admin, and postgres isn't a superuser there, so it can't alter them. As postgres
# when the container has no password. Nothing is written to disk and the password never leaves the container.
psql_db() {
  # shellcheck disable=SC2016
  docker exec -i -u postgres -e PGOPTIONS=--client-min-messages=warning "$DB" sh -c '
    if [ -n "${POSTGRES_PASSWORD:-}" ]; then
      PGPASSWORD=$POSTGRES_PASSWORD exec psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U supabase_admin -d postgres "$@"
    fi
    exec psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"' sh "$@"
}

migrate() {
  local dir name num applied
  DB=$(db_container)
  if [ -z "$DB" ]; then
    echo "deploy: MIGRATIONS NOT RUN: no single supabase/postgres container in a Compose project named for claritia. Run new files in supabase/migrations by hand." >&2
    return 0
  fi
  dir=$(mktemp -d)
  # shellcheck disable=SC2064
  trap "rm -rf '$dir'; ${DEPLOY_TMP:+rm -f '$DEPLOY_TMP'}" EXIT
  if ! docker run --rm --entrypoint tar "$SCRIPT_REF" -C /app/supabase -cf - migrations 2>/dev/null | tar -xf - -C "$dir" 2>/dev/null || [ ! -d "$dir/migrations" ]; then
    echo "deploy: MIGRATIONS NOT RUN: $SCRIPT_REF carries no supabase/migrations." >&2
    return 0
  fi
  local baseline=()
  for file in "$dir"/migrations/*.sql; do
    name=${file##*/}
    if ! [[ "$name" =~ ^([0-9]+)_[a-z0-9_]+\.sql$ ]]; then
      echo "deploy: migration file name $name isn't like 227_site_visits.sql. Stopping." >&2
      exit 1
    fi
    num=$((10#${BASH_REMATCH[1]}))
    [ "$num" -le "$BASELINE" ] && baseline+=("('$name')")
  done
  applied=$(
    {
      echo "create schema if not exists claritia_ops;"
      echo "revoke all on schema claritia_ops from public;"
      echo "create table if not exists claritia_ops.migrations (name text primary key, applied_at timestamptz not null default now());"
      if [ "${#baseline[@]}" -gt 0 ]; then
        printf 'insert into claritia_ops.migrations (name) values %s on conflict do nothing;\n' "$(IFS=,; echo "${baseline[*]}")"
      fi
      echo "select name from claritia_ops.migrations;"
    } | psql_db -At
  ) || { echo "deploy: couldn't read which migrations ran. Stopping before the apps restart." >&2; exit 1; }
  local ran=0
  for file in $(printf '%s\n' "$dir"/migrations/*.sql | sort -V); do
    name=${file##*/}
    [ "$((10#${name%%_*}))" -le "$BASELINE" ] && continue
    grep -qxF "$name" <<< "$applied" && continue
    echo "deploy: migration $name"
    if ! { cat "$file"; printf '\ninsert into claritia_ops.migrations (name) values (%s);\n' "'$name'"; } | psql_db -1; then
      echo "deploy: migration $name failed and was rolled back. Stopping before the apps restart." >&2
      exit 1
    fi
    ran=$((ran + 1))
  done
  echo "deploy: migrations up to date ($ran new)"
}

if [ -n "$SCRIPT_REF" ]; then
  migrate
fi

each_project "restarting what changed in" up -d

# Old images pile up with every build. Remove the ones nothing uses.
docker image prune -f >/dev/null || true
echo "deploy: done"
