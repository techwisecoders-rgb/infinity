import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const eslintBin = join(projectRoot, "node_modules", "eslint", "bin", "eslint.js");

if (!existsSync(eslintBin)) {
  console.error("[lint] ESLint is not installed. Run `npm install` first.");
  process.exit(1);
}

// Errors fail the gate; warnings (documented legacy `any` debt in Supabase
// payload plumbing + marketing-page <img> usage) are printed but do not fail
// the build — see eslint.config.mjs for why those are warn-level.
const result = spawnSync(process.execPath, [eslintBin, "app", "components", "lib"], {
  cwd: projectRoot,
  stdio: "inherit",
});

process.exit(result.status ?? 1);
