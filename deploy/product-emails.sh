#!/usr/bin/env bash
# Sends our own products' emails through Claritia, sign-in codes included: Omniscient, Arrowsterr and Punchy Mango, and
# Claritia's own sign-in emails. For each product it makes a workspace, the sending domain, a key and a webhook in
# Claritia, adds the DNS records when Namecheap runs the domain, sends one email to try, gives the app its key and has
# its sign-in service ask the app to send. A product that can't go on doesn't hold up the others. Whatever a step breaks
# is put back. Safe to stop and run again: what's done is left alone. On the server, in the folder to keep it in:
#   docker run --rm --entrypoint cat ghcr.io/perceptric/claritia-web:latest deploy/product-emails.sh > product-emails.sh && sudo bash product-emails.sh
#   sudo bash product-emails.sh Arrowsterr     only that one
# Settings go in each Compose folder's override file, which Compose and the deploy scripts read by themselves.
set -euo pipefail

PRODUCTS=("Omniscient" "Arrowsterr" "Punchy Mango" "Claritia")
WAITING=3 # the exit code of a product whose DNS records aren't found yet

# name, images or container, address, site, sign-in route, events route
facts() {
  case "$1" in
    Omniscient) images="omniscient-worker" from=hello@tryomniscient.com site=https://app.tryomniscient.com signin=/api/email/signin events=/api/email/events ;;
    Arrowsterr) images="arrowsterr-web arrowsterr-worker" from=hello@arrowsterr.com site=https://app.arrowsterr.com signin=/api/auth/email-hook events=/api/email/events ;;
    "Punchy Mango") images="" box=punchymango from=login@punchymango.com site=https://punchymango.com signin="" events=/claritia ;;
    Claritia) images="claritia-web claritia-runner claritia-intel" from=signin@mail.tryclaritia.com site=https://app.tryclaritia.com signin="" events="" ;;
    *) stop "there's no product named $1. Pick one of: ${PRODUCTS[*]}" ;;
  esac
  domain=$(cut -d@ -f2 <<< "$from")
  local other="SITE_${1// /}" # for a rehearsal
  site=${!other:-$site}
}

main() {
  umask 077
  exec 7< "${EMAILS_ANSWERS:-/dev/tty}"
  local todo=("$@") name code waiting=() started=$SECONDS
  [ $# -gt 0 ] || todo=("${PRODUCTS[@]}")
  for name in "${todo[@]}"; do facts "$name"; done
  claritia=$(containers claritia-intel | head -n 1)
  [ -n "$claritia" ] || stop "Claritia isn't running on this server (no claritia-intel container)."
  docker exec "$claritia" test -f worker-intel/product.ts || stop "Claritia here is too old for this. Update it, then run this again."
  export ACCOUNT
  ACCOUNT=$(ask "Email you sign in to Claritia with")

  declare -A said
  export FIRST=1
  while :; do
    for name in "${todo[@]}"; do
      code=0
      [ -z "$FIRST" ] || say "== $name"
      bash "$SELF" --one "$name" || code=$?
      case $code in 0) said[$name]="on" ;; "$WAITING") said[$name]="waiting for its DNS records" ; waiting+=("$name") ;; *) said[$name]="not on (the lines above say why)" ;; esac
    done
    [ ${#waiting[@]} -gt 0 ] && [ $((SECONDS - started)) -lt "${LIMIT:-3600}" ] || break
    [ -z "$FIRST" ] || say "Looking for the DNS records of ${waiting[*]} every ${EVERY:-20} seconds. Leave this open, or press Ctrl+C and run this again later."
    todo=("${waiting[@]}") waiting=() FIRST=
    sleep "${EVERY:-20}"
  done
  say "Emails through Claritia:"
  for name in "${!said[@]}"; do printf '  %-14s %s\n' "$name" "${said[$name]}"; done | sort
  [ ${#waiting[@]} -eq 0 ] || say "New records can take a day. Run this again later: it goes on from here."
}

# One product, in a process of its own.
one() {
  exec 7< "${EMAILS_ANSWERS:-/dev/tty}"
  facts "$1"
  [ "$1" != Claritia ] || { claritia_signin; return; }
  local rows=() row auth="" key secret hook told sender id
  while read -r row; do rows+=("$row"); done < <(if [ -n "$images" ]; then containers $images; else docker ps -q --no-trunc --filter "name=^$box\$"; fi | rows_of)
  [ ${#rows[@]} -gt 0 ] || stop "$1 isn't running here."
  for row in "${rows[@]}"; do writable "$row"; done
  # An app from before this doesn't have the address yet. It answers a call with no signature with 401.
  [ "$(status "$site$events")" = 401 ] || stop "the $1 that's live is from before this change, or isn't up. Deploy it, then run this again."
  if [ -n "$signin" ]; then
    [ "$(status "$site$signin")" = 401 ] || stop "$1 doesn't answer sign-in at $site$signin."
    auth=$(auth_of "$domain")
    [ -n "$auth" ] || stop "$1's sign-in service wasn't found here (no single GoTrue container for $domain)."
    writable "$auth"
  fi
  key=$(env_of "${rows[0]}" CLARITIA_API_KEY) secret=$(env_of "${rows[0]}" CLARITIA_WEBHOOK_SECRET) hook=$(env_of "${rows[0]}" SEND_EMAIL_HOOK_SECRET)
  if [ -n "$key" ] && { [ -z "$auth" ] || [ "$(env_of "$auth" GOTRUE_HOOK_SEND_EMAIL_URI)" = "$site$signin" ]; }; then echo "On already."; return; fi
  # Claritia only sends from the domain that's set up, so another sender would stop.
  while IFS= read -r sender; do
    [ -z "$sender" ] || [[ "$sender" =~ @([a-zA-Z0-9.-]*\.)?${domain//./\\.}\>?$ ]] || stop "$1 also sends from \"${sender#*=}\", which isn't on $domain. Nothing was changed."
  done < <(docker exec "$(id_of "${rows[0]}")" printenv 2>/dev/null 7<&- | grep -E '^(EMAIL|DIGEST|SECURITY|NURTURE|WHITE_LABEL)_FROM=.*@' || true)
  [ -z "$auth" ] || docker exec "$(id_of "$auth")" wget -q -T 10 -O /dev/null "$site" 7<&- || stop "sign-in can't reach $site from its container."

  told=$(product connect "$1" "$ACCOUNT" "$from") || stop "$(tail -n 1 <<< "$told")"
  # A new domain's records are listed a moment later.
  for _ in $(seq 12); do
    [ "$(line ready)" != yes ] && [ -n "$FIRST" ] && ! grep -q '^record' <<< "$told" || break
    sleep "${PAUSE:-5}"
    told=$(product connect "$1" "$ACCOUNT" "$from") || stop "$(tail -n 1 <<< "$told")"
  done
  if [ "$(line ready)" != yes ]; then
    dns_records "$1"
    return "$WAITING"
  fi
  if [ -z "$key" ] || [ -z "$secret" ]; then
    told=$(product keys "$1" "$ACCOUNT" "$site$events") || stop "$(tail -n 1 <<< "$told")"
    key=$(line key) secret=$(line secret)
    [ -n "$key" ] && [ -n "$secret" ] || stop "Claritia gave no key."
  fi
  hook=${hook:-v1,whsec_$(openssl rand -base64 32)}

  echo "Sending an email to $ACCOUNT"
  try_key "$1"
  # Only a key that works is used.
  echo "Giving $1 its key"
  local settings=("CLARITIA_API_KEY=$key" "CLARITIA_WEBHOOK_SECRET=$secret")
  if [ -n "$auth" ]; then
    settings+=("SEND_EMAIL_HOOK_SECRET=$hook")
    # Sign-in emails keep the sender people know, when Claritia can send from it.
    sender=$(env_of "$auth" GOTRUE_SMTP_ADMIN_EMAIL)
    [ "${sender#*@}" != "$domain" ] || settings+=("SIGNIN_FROM=$(env_of "$auth" GOTRUE_SMTP_SENDER_NAME | grep . || echo "$1") <$sender>")
  fi
  for row in "${rows[@]}"; do change "$row" "${settings[@]}"; done
  for row in "${rows[@]}"; do up "$row"; done
  if ! comes_back "$site$events" || [ "$(env_of "${rows[0]}" CLARITIA_API_KEY)" != "$key" ]; then
    for row in "${rows[@]}"; do back "$row"; done
    for row in "${rows[@]}"; do up "$row"; done
    stop "$1 didn't come back with its new settings, so its old ones are back and nothing was switched."
  fi
  kept "${rows[@]}"
  [ -n "$auth" ] || { echo "On."; return; }

  echo "Switching sign-in emails"
  change "$auth" GOTRUE_HOOK_SEND_EMAIL_ENABLED=true "GOTRUE_HOOK_SEND_EMAIL_URI=$site$signin" "GOTRUE_HOOK_SEND_EMAIL_SECRETS=$hook"
  up "$auth"
  code_test "$1" "$auth" "sign-in emails go the way they did before. $1's other emails do use Claritia."
  kept "$auth"
  echo "On."
}

# Claritia's own sign-in emails can't depend on the app itself, so its sign-in service gives them to Amazon directly.
claritia_signin() {
  local auth web host sender keyid password region
  auth=$(auth_of tryclaritia.com)
  [ -n "$auth" ] || stop "Claritia's sign-in service wasn't found here (no single GoTrue container for tryclaritia.com)."
  writable "$auth"
  [ "$(env_of "$auth" GOTRUE_HOOK_SEND_EMAIL_ENABLED)" != true ] || stop "Claritia's sign-in emails already go through a hook ($(env_of "$auth" GOTRUE_HOOK_SEND_EMAIL_URI)), so this leaves them alone."
  host=$(env_of "$auth" GOTRUE_SMTP_HOST)
  [[ "$host" != email-smtp.*.amazonaws.com ]] || { echo "On already."; return; }
  sender=$(env_of "$auth" GOTRUE_SMTP_ADMIN_EMAIL)
  sender=${sender:-$from}
  for web in $(containers $images); do
    keyid=$(docker exec "$web" printenv AWS_ACCESS_KEY_ID 7<&- || true)
    [ -z "$keyid" ] || break
  done
  [ -n "$keyid" ] || stop "Claritia's Amazon keys weren't found in its containers."
  region=$(docker exec "$web" printenv SES_REGION 7<&- || true)
  region=${region:-us-east-2}
  password=$(docker exec "$web" printenv AWS_SECRET_ACCESS_KEY 7<&- | REGION=$region python3 -c '
# Amazon makes the SMTP password from the secret key (SES docs, "Obtaining SMTP credentials").
import base64, hashlib, hmac, os, sys
sign = lambda key, text: hmac.new(key, text.encode(), hashlib.sha256).digest()
key = ("AWS4" + sys.stdin.read().strip()).encode()
for part in ("11111111", os.environ["REGION"], "ses", "aws4_request", "SendRawEmail"):
    key = sign(key, part)
print(base64.b64encode(b"\x04" + key).decode())')

  echo "Sending an email from $sender to $ACCOUNT"
  SMTP_HOST=${SMTP_HOST:-email-smtp.$region.amazonaws.com} SMTP_USER=$keyid SMTP_PASS=$password SENDER=$sender python3 -c '
import os, smtplib, ssl, sys
from email.message import EmailMessage
e = os.environ
m = EmailMessage()
m["From"], m["To"], m["Subject"] = "Claritia <%s>" % e["SENDER"], e["ACCOUNT"], "Claritia sign-in emails are on"
m.set_content("This is a test. Claritia can send its sign-in emails through Amazon.")
try:
    with smtplib.SMTP_SSL(e["SMTP_HOST"], int(e.get("SMTP_PORT", "465")), timeout=30, context=ssl.create_default_context(cafile=e.get("SMTP_CA"))) as s:
        s.login(e["SMTP_USER"], e["SMTP_PASS"])
        s.send_message(m)
except Exception as x:
    sys.exit("Amazon said: " + str(x)[:300])' || stop "the test didn't go, so nothing was changed."

  echo "Switching sign-in emails"
  change "$auth" "GOTRUE_SMTP_HOST=email-smtp.$region.amazonaws.com" GOTRUE_SMTP_PORT=465 "GOTRUE_SMTP_USER=$keyid" "GOTRUE_SMTP_PASS=$password" "GOTRUE_SMTP_ADMIN_EMAIL=$sender"
  up "$auth"
  code_test Claritia "$auth" "sign-in emails go the way they did before."
  kept "$auth"
  echo "On."
}

# Asks the sign-in service for a real code, which goes the new way. When it can't be sent, the old way is put back.
code_test() {
  local name=$1 auth=$2 port code=""
  port=$(env_of "$auth" GOTRUE_API_PORT)
  port=${port:-$(env_of "$auth" PORT)}
  for _ in $(seq 20); do
    ! docker exec "$(id_of "$auth")" wget -q -T 5 -O /dev/null "http://localhost:${port:-9999}/health" 7<&- 2>/dev/null || { code=up; break; }
    sleep "${PAUSE:-3}"
  done
  if [ -n "$code" ]; then
    code=$(ask_code "$auth" "${port:-9999}")
    # It sends one address an email a minute at most. Only an answer to a real try says whether they arrive.
    if [ "$code" = 429 ]; then
      echo "It just sent one, so this waits a minute and asks again."
      sleep "${MINUTE:-65}"
      code=$(ask_code "$auth" "${port:-9999}")
    fi
  fi
  case "$code" in
    2*) echo "A sign-in email is on its way to $ACCOUNT." ;;
    4*) echo "It can't ask for a sign-in code by itself ($ACCOUNT has no $name account, or there is a bot check). Try one yourself: sign in at $site." ;;
    *)
      docker logs --tail 20 "$(id_of "$auth")" 2>&1 7<&- | sed -n 's/.*"error":"\([^"]*\)".*/  It said: \1/p' | tail -n 1 | cut -c1-300 >&2 || true
      back "$auth"
      up "$auth"
      stop "the sign-in email didn't go (${code:-no answer}), so $3"
      ;;
  esac
}

# The answer's status. create_user false: only an address that has an account gets a code.
ask_code() {
  docker exec "$(id_of "$1")" wget -S -T 30 -O /dev/null --header 'Content-Type: application/json' --post-data "{\"email\":\"$ACCOUNT\",\"create_user\":false}" "http://localhost:$2/otp" 2>&1 7<&- |
    sed -n 's/.*HTTP\/1\.[01] \([0-9]*\).*/\1/p' | tail -n 1 || true
}

# One email with the key itself, before the app gets it.
try_key() {
  local answer
  answer=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS -m 30 -H @- -H 'Content-Type: application/json' -w '\n%{http_code}' \
    -d "{\"email\":\"product\",\"from_name\":\"$1\",\"to\":\"$ACCOUNT\",\"subject\":\"$1 emails are on\",\"html\":\"<p>This is a test. $1 can send through Claritia.</p>\",\"text\":\"This is a test. $1 can send through Claritia.\"}" \
    "${CLARITIA_URL:-https://app.tryclaritia.com}/api/v1/emails/send") || stop "Claritia didn't answer. Run this again."
  case "$(tail -n 1 <<< "$answer")" in 2*) ;; *) stop "the test didn't go: $(head -n 1 <<< "$answer" | cut -c1-300)" ;; esac
  ! grep -q '"status":"suppressed"' <<< "$answer" || stop "Claritia has $ACCOUNT on its blocked list, so nothing was sent."
}

# The records that aren't found yet. The first time round, they're added at Namecheap when it runs the domain.
dns_records() {
  local rest helper
  rest=$(grep '^record' <<< "$told" | grep -v $'^record\tverified' || true)
  [ -n "$FIRST" ] || return 0
  if grep -q registrar-servers.com <<< "$(line nameservers)" && [ -n "$rest" ]; then
    echo "Namecheap runs $domain, so its records can be added from here."
    helper=claritia-dns.py
    docker exec "$(containers claritia-web | head -n 1)" cat deploy/claritia-dns.py > "$helper" 7<&- || stop "the Namecheap helper isn't in this Claritia. Update it, then run this again."
    ACCOUNT=$ACCOUNT python3 "$helper" "$1" "$from" <&7 || echo "The records weren't added."
    return 0
  fi
  [ -z "$(line error)" ] || echo "Claritia says: $(line error)"
  [ -n "$rest" ] || { echo "Claritia hasn't listed the records yet. Run this again in a minute."; return 0; }
  echo "Add these DNS records for $(line zone) (its DNS is run by $(line nameservers)). Keep the ones that are there:"
  while IFS=$'\x1f' read -r _ state type name value priority seen; do
    printf '\n  %-9s %s\n  %-9s %s\n' Type "$type" Name "$name"
    [ -z "$priority" ] || printf '  %-9s %s\n' Priority "$priority"
    printf '  %-9s %s\n' Value "$value"
    [ "$state" != wrong ] || printf '  %-9s %s\n' "Now" "$seen"
  done < <(tr '\t' '\037' <<< "$rest")
}

product() { docker exec "$(containers claritia-intel | head -n 1)" node worker-intel/product.ts "$@" 2>&1 7<&-; }
line() { sed -n "s/^$1\t//p" <<< "$told" | head -n 1; }

# The running containers of some images, by the image's name.
containers() { docker ps -q | xargs -r docker inspect -f '{{.Id}} {{.Config.Image}}' | awk -v want=" $* " '{ n = $2; sub(/^.*\//, "", n); sub(/[:@].*$/, "", n); if (index(want, " " n " ")) print $1 }'; }
# Each container's Compose service, as project|service|folder|files: a restart gives the container a new id, not a new one of these.
rows_of() {
  local id
  while read -r id; do
    docker inspect -f '{{with .Config.Labels}}{{index . "com.docker.compose.project"}}|{{index . "com.docker.compose.service"}}|{{index . "com.docker.compose.project.working_dir"}}|{{index . "com.docker.compose.project.config_files"}}{{end}}' "$id" 7<&-
  done | sort -u
}
id_of() {
  local project service
  IFS='|' read -r project service _ <<< "$1"
  docker ps -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$service" | head -n 1
}
env_of() { docker exec "$(id_of "$1")" printenv "$2" 2>/dev/null 7<&- || true; }
# The one sign-in service whose own address, or whose app's, is on this domain.
auth_of() {
  local id found
  found=$(for id in $(containers gotrue auth); do
    ! docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$id" | grep -qE "^(API_EXTERNAL_URL|GOTRUE_SITE_URL)=https?://([a-z0-9-]+\.)*${1//./\\.}([:/]|\$)" || echo "$id"
  done | rows_of)
  [ -n "$found" ] && [ "$(wc -l <<< "$found")" -eq 1 ] && echo "$found" || true
}
override_of() {
  local stack
  stack=$(cut -d'|' -f4 <<< "$1" | cut -d, -f1)
  echo "${stack%.*}.override.${stack##*.}"
}
writable() {
  local file
  file=$(cut -d'|' -f4 <<< "$1" | cut -d, -f1)
  [ -f "$file" ] && [ -w "$file" ] && [ -w "$(dirname "$file")" ] || stop "this user can't write in ${file%/*}. Run this with sudo."
}
# docker compose with the files the container was started with, our override last.
compose() {
  local row=$1 project service dir files file override args=()
  shift
  IFS='|' read -r project service dir files <<< "$row"
  override=$(override_of "$row")
  while IFS= read -r file; do [ "$file" = "$override" ] || [ ! -f "$file" ] || args+=(-f "$file"); done < <(tr ',' '\n' <<< "$files")
  [ ! -f "$override" ] || args+=(-f "$override")
  (cd "$dir" && docker compose -p "$project" "${args[@]}" "$@" 7<&-)
}
up() { compose "$1" up -d --no-deps "$(cut -d'|' -f2 <<< "$1")" || stop "$(cut -d'|' -f2 <<< "$1") didn't restart. The lines above say why."; }

# Sets some of a service's settings in the override file, and keeps the rest of the file. What was there is kept in
# <file>.last until kept(), so back() can undo it.
change() {
  local row=$1 file
  shift
  file=$(override_of "$row")
  if [ -f "$file" ]; then
    [ -f "$file.last" ] || cp -p "$file" "$file.last"
  else
    printf 'services:\n' > "$file"
    chown --reference="$(cut -d'|' -f4 <<< "$row" | cut -d, -f1)" "$file"
    : > "$file.last"
  fi
  # The settings go in by stdin, so no key is in a list of processes.
  printf '%s\0' "$@" | python3 -c '
import json, re, sys
path, service = sys.argv[1:]
new = [x.split("=", 1) for x in sys.stdin.read().split("\0") if x]
lines = open(path).read().rstrip("\n").split("\n")
def find(pattern, start, end):
    return next((i for i in range(start, end) if re.match(pattern, lines[i])), None)
def end_of(start, indent):
    return find(r" {0,%d}[^\s#]" % indent, start + 1, len(lines)) or len(lines)
services = find(r"services:\s*(#.*)?$", 0, len(lines))
if services is None: sys.exit("no services in it")
head = find(r"""  ["\x27]?%s["\x27]?:\s*(#.*)?$""" % re.escape(service), services, end_of(services, 0))
if head is None:
    lines[services + 1:services + 1] = ["  %s:" % service]
    head = services + 1
env = find(r"    environment:\s*(#.*)?$", head + 1, end_of(head, 2))
if env is None:
    lines[head + 1:head + 1] = ["    environment:"]
    env = head + 1
end = end_of(env, 3)
names = "|".join(re.escape(k) for k, _ in new)
is_list = any(re.match(r"\s+- ", l) for l in lines[env + 1:end])
if not is_list: end = end_of(env, 4)
kept = [l for l in lines[env + 1:end] if not re.match(r"""\s+(- )?["\x27]?(%s)["\x27]?\s*[:=]""" % names, l)]
quote = lambda v: json.dumps(v.replace("$", "$$"))
ours = ["      - " + quote("%s=%s" % (k, v)) if is_list else "      %s: %s" % (k, quote(v)) for k, v in new]
lines[env + 1:end] = ours + kept
open(path, "w").write("\n".join(lines) + "\n")' "$file" "$(cut -d'|' -f2 <<< "$row")" || { back "$row"; stop "couldn't change $file, so it's as it was."; }
  # Compose has to read the file, and every setting has to reach the service.
  compose "$row" config --format json 2>/dev/null | SERVICE=$(cut -d'|' -f2 <<< "$row") python3 -c '
import json, os, sys
env = json.load(sys.stdin)["services"][os.environ["SERVICE"]].get("environment") or {}
sys.exit(any(name not in env for name in sys.argv[1:]))' "${@%%=*}" 2>/dev/null || { back "$row"; stop "docker compose couldn't read the changed $file, so it's as it was."; }
}
back() {
  local file
  file=$(override_of "$1")
  [ -f "$file.last" ] || return 0
  if [ -s "$file.last" ]; then mv "$file.last" "$file"; else rm -f "$file" "$file.last"; fi
}
kept() { local row; for row in "$@"; do rm -f "$(override_of "$row").last"; done; }

status() { curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST -d '{}' "$1" || true; }
comes_back() {
  sleep "${PAUSE:-3}"
  for _ in $(seq 40); do
    [ "$(status "$1")" != 401 ] || return 0
    sleep "${PAUSE:-3}"
  done
  return 1
}
ask() {
  while :; do
    printf '%s: ' "$1" >&2
    read -r answer <&7 || stop "an answer is needed."
    answer=$(tr -d '[:space:]' <<< "$answer")
    # No quotes or backslashes: the address also goes in the test email.
    [[ "$answer" =~ ^[^@\'\"\\]+@[^@\'\"\\]+[.][^@\'\"\\]+$ ]] && { echo "$answer"; return; }
    echo "That isn't an email address." >&2
  done
}
say() { printf '\n%s\n' "$*"; }
stop() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

SELF=$(readlink -f "$0")
if [ "${1:-}" = --one ]; then one "$2"; else main "$@"; fi
