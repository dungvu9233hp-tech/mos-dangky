import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

export default function setup() {
  const root = process.cwd();
  execFileSync(path.join(root, "scripts/db-local.sh"), ["reset"], { env: { ...process.env, DB_NAME: "mos" }, stdio: "inherit" });
  rmSync(path.join(root, ".data/outbox.jsonl"), { force: true });
}
