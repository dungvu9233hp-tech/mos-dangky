import { execFileSync } from "node:child_process";
import path from "node:path";

export default function setup() {
  if (process.env.SKIP_DB_RESET) return;
  execFileSync(path.resolve(import.meta.dirname, "../../scripts/db-local.sh"), ["reset"], {
    env: { ...process.env, DB_NAME: "mos_test", SEED: "0" },
    stdio: "inherit",
  });
}
