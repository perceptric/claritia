import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appliedMigration, newestMigration } from "../src/lib/deployInfo.ts";

// The deploy (.github/workflows/build-images.yml, deploy/deploy.sh, Dockerfile, /api/version) must ship every image
// it builds and prove the new commit is live.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const workflow = read("../.github/workflows/build-images.yml");
const dockerfile = read("../Dockerfile");
const script = new URL("../deploy/deploy.sh", import.meta.url).pathname;
const scriptText = read("../deploy/deploy.sh");

test("/api/version answers the commit the image was built from, and which migration the code and the database are on", async () => {
  const { GET } = await import("../src/app/api/version/route.ts");
  const names = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "EMAIL_SES_DOMAINS", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const keep = Object.fromEntries(names.map((k) => [k, process.env[k]]));
  for (const k of names) delete process.env[k];
  // The newest file in supabase/migrations, which the image carries beside the app; no database key here, so applied is unknown.
  const migrations = { shipped: newestMigration(readdirSync(new URL("../supabase/migrations", import.meta.url))), applied: null };
  assert.match(migrations.shipped ?? "", /^\d+_[a-z0-9_]+\.sql$/);
  try {
    process.env.GIT_COMMIT = "a".repeat(40);
    const res = await GET();
    assert.deepEqual(await res.json(), { commit: "a".repeat(40), ses: { keys: false, own: false }, migrations });
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    delete process.env.GIT_COMMIT;
    assert.deepEqual(await (await GET()).json(), { commit: null, ses: { keys: false, own: false }, migrations });
    // SES as yes or no only: never a key.
    process.env.AWS_ACCESS_KEY_ID = "AKIDSECRETLOOKING";
    process.env.AWS_SECRET_ACCESS_KEY = "s3cr3t";
    const on = await (await GET()).text();
    assert.equal(on, JSON.stringify({ commit: null, ses: { keys: true, own: true }, migrations }));
    process.env.EMAIL_SES_DOMAINS = "off";
    assert.deepEqual((await (await GET()).json()).ses, { keys: true, own: false });
  } finally {
    for (const k of names) {
      if (keep[k] === undefined) delete process.env[k];
      else process.env[k] = keep[k];
    }
  }
});

test("the newest migration goes by its number, and the database's answer counts only when it's a migration name", async () => {
  assert.equal(newestMigration(["9_a.sql", "230_b.sql", "100_c.sql", "README.md", "231_bad name.sql"]), "230_b.sql");
  assert.equal(newestMigration([]), null);
  const answer = (data: unknown, error: unknown = null) => async () => ({ data, error });
  assert.equal(await appliedMigration(answer("229_tia_chats.sql")), "229_tia_chats.sql");
  assert.equal(await appliedMigration(answer(null, { code: "PGRST202" })), null, "before 230 runs");
  assert.equal(await appliedMigration(answer("<script>")), null);
  assert.equal(await appliedMigration(async () => Promise.reject(new Error("down"))), null);
  assert.equal(await appliedMigration(() => new Promise(() => {}), 20), null, "a database that doesn't answer");
  assert.equal(await appliedMigration(null), null);
});

test("every image is built with its commit, and the deploy waits for /api/version to show it", () => {
  assert.match(workflow, /GIT_COMMIT=\$\{\{ github\.sha \}\}/);
  assert.match(dockerfile, /ARG GIT_COMMIT=""\nENV GIT_COMMIT=\$GIT_COMMIT/);
  assert.match(dockerfile, /COPY deploy\/deploy\.sh \.\/deploy\/deploy\.sh/);
  assert.match(workflow, /\/api\/version/);
  assert.match(workflow, /deploy\.sh "\$GITHUB_SHA"/);
  assert.doesNotMatch(workflow, /hostinger/i);
});

test("the deploy fails when the database is behind the code: /api/version's two migrations must match", () => {
  const check = workflow.slice(workflow.indexOf("- name: Check the database has every migration"));
  assert.ok(workflow.indexOf("- name: Wait for the new version to answer") < workflow.indexOf("- name: Check the database has every migration"));
  assert.match(check, /\.migrations\.shipped/);
  assert.match(check, /\.migrations\.applied/);
  assert.match(check, /\[ "\$shipped" = "\$applied" \]/);
  assert.match(check, /exit 1/);
});

test("deploy.sh deploys every image the workflow builds", () => {
  const built = [...workflow.matchAll(/- image: ([a-z0-9-]+)/g)].map((m) => m[1]).sort();
  const deployed = (scriptText.match(/^IMAGES="([^"]*)"/m)?.[1] ?? "").split(" ").sort();
  assert.deepEqual(deployed, built);
  execFileSync("bash", ["-n", script]);
});

/** The database side of a deploy: running containers as id|image|project|running, migration files in the app's image,
 * the names the ledger already holds, and a file whose run fails. */
type Db = { dbs?: string[]; files?: Record<string, string>; applied?: string[]; fail?: string };

/** Runs deploy.sh from a temp folder with a fake docker that logs each call and answers from `containers`. */
function runDeploy(containers: string[], imageScript?: string, db: Db = {}) {
  const dir = mkdtempSync(join(tmpdir(), "deploy-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const p of ["web", "worker"]) {
    mkdirSync(join(dir, p));
    writeFileSync(join(dir, p, "docker-compose.yml"), "services: {}\n");
  }
  copyFileSync(script, join(dir, "deploy.sh"));
  writeFileSync(join(dir, "image-script.sh"), imageScript ?? scriptText);
  writeFileSync(join(dir, "containers"), containers.map((c) => c.replaceAll("$DIR", dir)).join("\n") + (containers.length ? "\n" : ""));
  writeFileSync(join(dir, "dbs"), (db.dbs ?? []).map((d) => d + "\n").join(""));
  writeFileSync(join(dir, "applied"), (db.applied ?? []).map((a) => a + "\n").join(""));
  mkdirSync(join(dir, "image", "migrations"), { recursive: true });
  for (const [name, sql] of Object.entries(db.files ?? {})) writeFileSync(join(dir, "image", "migrations", name), sql);
  writeFileSync(
    join(bin, "docker"),
    `#!/usr/bin/env bash
echo "$PWD: $*" >> "${dir}/calls"
case "$1" in
  ps) [ -s "${dir}/containers" ] && seq 1 "$(wc -l < "${dir}/containers")" ;;
  inspect) case "$*" in *State.Running*) cat "${dir}/dbs" ;; *) cat "${dir}/containers" ;; esac ;;
  run) case "$*" in *"entrypoint tar"*) ${db.files ? `tar -cf - -C "${dir}/image" migrations` : "exit 1"} ;; *) cat "${dir}/image-script.sh" ;; esac ;;
  exec)
    sql=$(cat)
    printf '%s\n' "$sql" >> "${dir}/calls"
    case "$*" in *-At*) cat "${dir}/applied" ;; esac
    ${db.fail ? `case "$sql" in *${JSON.stringify(db.fail)}*) exit 3 ;; esac` : ""}
    ;;
esac
exit 0
`,
  );
  chmodSync(join(bin, "docker"), 0o755);
  const res = spawnSync("bash", [join(dir, "deploy.sh"), "b".repeat(40)], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
  let calls = "";
  try {
    calls = readFileSync(join(dir, "calls"), "utf8").replaceAll(dir, "$DIR");
  } catch {}
  return { ...res, calls };
}

// The runner, relay and intel images run together in one project here; on the server they may be apart.
const RUNNING = [
  "ghcr.io/perceptric/claritia-web:latest|claritia-web|$DIR/web|$DIR/web/docker-compose.yml",
  "ghcr.io/perceptric/claritia-runner:latest|claritia-worker|$DIR/worker|$DIR/worker/docker-compose.yml",
  "ghcr.io/perceptric/claritia-relay:latest|claritia-worker|$DIR/worker|$DIR/worker/docker-compose.yml",
  "ghcr.io/perceptric/claritia-intel@sha256:0123|claritia-worker|$DIR/worker|$DIR/worker/docker-compose.yml",
  "supabase/postgres:17.6.1|sb-claritia|/docker/sb-claritia|/docker/sb-claritia/docker-compose.yml",
];

test("deploy.sh pulls and restarts the projects that run the app's images, and nothing else", () => {
  const { status, stdout, stderr, calls } = runDeploy(RUNNING);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /deploy: done/);
  for (const p of ["web", "worker"]) {
    const f = `-p claritia-${p} -f $DIR/${p}/docker-compose.yml`;
    // Once per project, however many of its containers run the app's images.
    assert.equal(calls.split(`$DIR/${p}: compose ${f} pull\n`).length, 2, calls);
    assert.equal(calls.split(`$DIR/${p}: compose ${f} up -d\n`).length, 2, calls);
  }
  assert.doesNotMatch(calls, /sb-claritia/);
  assert.match(calls, /run --rm --entrypoint cat ghcr\.io\/perceptric\/claritia-web:latest deploy\/deploy\.sh/);
});

test("deploy.sh hands over to a newer copy of itself from the image", () => {
  const { status, stdout, calls } = runDeploy(RUNNING, '#!/usr/bin/env bash\necho "newer script ran with $*"\n');
  assert.equal(status, 0);
  assert.match(stdout, /newer script ran with b{40}/);
  assert.doesNotMatch(calls, /up -d/);
});

test("deploy.sh stops when no container runs the app", () => {
  const { status, stderr } = runDeploy([]);
  assert.equal(status, 1);
  assert.match(stderr, /no container on this server runs/);
});

// Migrations -------------------------------------------------------------------------------------------------------

const CLARITIA_DB = "dbid1|supabase/postgres:17.6.1|sb-claritia|true";
const OTHER_DB = "dbid2|supabase/postgres:17.6.1|sb-omniscient|true";
const FILES = { "226_old.sql": "select 226;", "227_new.sql": "select 227;", "228_newer.sql": "select 228;" };

test("the app's image carries the migrations deploy.sh runs", () => {
  assert.match(dockerfile, /COPY supabase\/migrations \.\/supabase\/migrations/);
});

test("deploy.sh runs new migrations in order, each with its ledger row in one transaction, before the apps restart", () => {
  const { status, stdout, stderr, calls } = runDeploy(RUNNING, undefined, { dbs: [CLARITIA_DB, OTHER_DB], files: FILES });
  assert.equal(status, 0, stderr);
  // Only Claritia's database, in one transaction per file: as supabase_admin with the container's own password (it
  // owns the tables made in Studio), else as postgres.
  assert.doesNotMatch(calls, /dbid2/);
  assert.match(calls, /exec -i -u postgres -e PGOPTIONS=--client-min-messages=warning dbid1 sh -c .* sh -1/s);
  assert.match(scriptText, /PGPASSWORD=\$POSTGRES_PASSWORD exec psql -X -q -v ON_ERROR_STOP=1 -h 127\.0\.0\.1 -U supabase_admin -d postgres "\$@"/);
  assert.match(scriptText, /exec psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "\$@"' sh "\$@"/);
  // Files run by hand before this are recorded, never run.
  assert.match(calls, /insert into claritia_ops\.migrations \(name\) values \('226_old\.sql'\) on conflict do nothing;/);
  assert.doesNotMatch(calls, /select 226;/);
  const at = (x: string) => calls.indexOf(x);
  assert.ok(at("select 227;") > 0 && at("select 227;") < at("select 228;"), calls);
  assert.ok(at("select 227;") < at("values ('227_new.sql');"));
  assert.ok(at("values ('228_newer.sql');") < at(" up -d"), calls);
  assert.match(stdout, /migrations up to date \(2 new\)/);
});

test("deploy.sh skips migrations the ledger already has", () => {
  const { status, stdout, calls } = runDeploy(RUNNING, undefined, { dbs: [CLARITIA_DB], files: FILES, applied: ["226_old.sql", "227_new.sql"] });
  assert.equal(status, 0);
  assert.doesNotMatch(calls, /select 227;/);
  assert.match(calls, /select 228;/);
  assert.match(stdout, /\(1 new\)/);
});

test("a migration that fails stops the deploy before any app restarts", () => {
  const { status, stderr, calls } = runDeploy(RUNNING, undefined, { dbs: [CLARITIA_DB], files: FILES, fail: "select 227;" });
  assert.equal(status, 1);
  assert.match(stderr, /227_new\.sql failed and was rolled back/);
  assert.doesNotMatch(calls, /select 228;/);
  assert.doesNotMatch(calls, / up -d/);
});

test("deploy.sh never guesses the database: none, or more than one, named for Claritia means no migrations, said out loud", () => {
  for (const dbs of [[OTHER_DB], [CLARITIA_DB, "dbid3|supabase/postgres:15|claritia-test|true"], ["dbid1|supabase/postgres:17|sb-claritia|false"]]) {
    const { status, stderr, calls } = runDeploy(RUNNING, undefined, { dbs, files: FILES });
    assert.equal(status, 0);
    assert.match(stderr, /MIGRATIONS NOT RUN/);
    assert.doesNotMatch(calls, / exec /);
    assert.match(calls, / up -d/);
  }
});

test("an image without migrations restarts the apps and says the migrations didn't run", () => {
  const { status, stderr, calls } = runDeploy(RUNNING, undefined, { dbs: [CLARITIA_DB] });
  assert.equal(status, 0);
  assert.match(stderr, /carries no supabase\/migrations/);
  assert.match(calls, / up -d/);
});

test("every migration file is named so deploy.sh will run it", () => {
  const names = execFileSync("ls", [new URL("../supabase/migrations", import.meta.url).pathname], { encoding: "utf8" }).trim().split("\n");
  for (const n of names) assert.match(n, /^[0-9]+_[a-z0-9_]+\.sql$/, n);
  // From 227 on, deploy.sh runs each file inside one transaction: no transaction control or CONCURRENTLY inside.
  for (const n of names.filter((x) => Number(x.split("_")[0]) > 226)) {
    const sql = read(`../supabase/migrations/${n}`);
    assert.doesNotMatch(sql, /^\s*(begin|commit|rollback)\s*;|concurrently|vacuum/im, n);
  }
});

test("the script that sets up our own products' emails ships in the image, with its Namecheap helper", () => {
  assert.match(dockerfile, /COPY deploy\/product-emails\.sh deploy\/claritia-dns\.py \.\/deploy\//);
  const file = new URL("../deploy/product-emails.sh", import.meta.url).pathname;
  assert.equal(spawnSync("bash", ["-n", file]).status, 0);
  const said = spawnSync("bash", [file, "Nope"], { encoding: "utf8", env: { ...process.env, EMAILS_ANSWERS: "/dev/null" } });
  assert.equal(said.status, 1);
  assert.match(said.stderr, /no product named Nope/);
});
