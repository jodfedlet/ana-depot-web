import { spawnSync } from "node:child_process";
import { env } from "./env";

/**
 * READ-ONLY database verification of the disposable test database (container E2E_DB_CONTAINER, created by e2e/stack/up.sh): what the API persisted, checked
 * independently of the API's own answers. Only SELECT statements are accepted; parameters are passed as psql variables, never concatenated into the SQL.
 */
export function query(sql: string, params: Record<string, string> = {}): Record<string, string>[] {
  if (!/^\s*select\b/i.test(sql) || /;\s*\S/.test(sql)) throw new Error("db.query accepts a single SELECT statement only");
  const vars = Object.entries(params).flatMap(([k, v]) => ["-v", `${k}=${v}`]);
  const r = spawnSync("docker", ["exec", "-i", env.dbContainer, "psql", "-U", "postgres", "-d", "ana", "-X", "-q", "-A", "-F", "\t", "--pset", "footer=off", "-v", "ON_ERROR_STOP=1", ...vars],
    { input: sql, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`database query failed: ${r.stderr.trim()}`);
  const [header, ...rows] = r.stdout.trim().split("\n").filter(Boolean);
  if (!header) return [];
  const cols = header.split("\t");
  return rows.map((line) => Object.fromEntries(line.split("\t").map((v, i) => [cols[i], v])));
}
