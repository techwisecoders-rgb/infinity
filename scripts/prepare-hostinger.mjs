import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Minifies public/legacy.js in place before bundling. The file is a plain
 * script shipped as-is (not through the bundler), so without this step every
 * visitor downloads the full commented source (~845 KB). Terser only removes
 * comments/whitespace (no identifier mangling) to stay safe with the legacy
 * app's global-function/inline-handler contract. Idempotent: a marker
 * comment records when the file was minified, and re-runs skip it.
 *
 * PRODUCTION BUILD ONLY: public/legacy.js is a generated artifact (see
 * .gitignore). This runs from hostinger-build.mjs during the production
 * build — never from postinstall/prebuild — so `npm install` and local
 * typecheck/lint/test runs cannot rewrite the tracked source file.
 */
export async function minifyLegacyScript(projectRoot = dirname(dirname(fileURLToPath(import.meta.url)))) {
  const legacyPath = join(projectRoot, "public", "legacy.js");
  if (!existsSync(legacyPath)) return;

  const source = readFileSync(legacyPath, "utf8");
  if (source.includes("/* infinity-minified-by-build */")) return;

  let minify;
  try {
    ({ minify } = await import("terser"));
  } catch {
    console.warn("[build] terser not installed; skipping legacy.js minification.");
    return;
  }

  const result = await minify(source, {
    compress: false,
    mangle: false,
    format: { comments: false },
  });
  if (result.error || !result.code) {
    console.warn("[build] legacy.js minification failed; shipping original.", result.error?.message ?? "");
    return;
  }

  const before = (source.length / 1024).toFixed(1);
  const after = `${(result.code.length / 1024).toFixed(1)} KB (from ${before} KB)`;
  writeFileSync(legacyPath, `/* infinity-minified-by-build */\n${result.code}\n`);
  console.log(`[build] Minified public/legacy.js: ${after}.`);
}

export function prepareNext16Project(projectRoot = dirname(dirname(fileURLToPath(import.meta.url)))) {
  const sourceRoot = join(projectRoot, "src");
  const appRoot = existsSync(join(projectRoot, "app")) || existsSync(join(projectRoot, "pages"))
    ? projectRoot
    : sourceRoot;
  const directories = [...new Set([projectRoot, sourceRoot])];
  const extensions = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"];
  let removedMiddleware = 0;

  // Next.js 16 must not see middleware.* and proxy.* together.
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = join(directory, `middleware.${extension}`);
      if (existsSync(candidate)) {
        unlinkSync(candidate);
        removedMiddleware += 1;
        console.log(`[Hostinger compatibility] Removed obsolete ${candidate.slice(projectRoot.length + 1)}.`);
      }
    }
  }

  // Keep exactly one proxy convention file in the directory matching the app root.
  const preferredExtensions = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"];
  const proxyCandidates = [];
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = join(directory, `proxy.${extension}`);
      if (existsSync(candidate)) proxyCandidates.push({ candidate, directory, extension });
    }
  }

  const preferred = proxyCandidates
    .filter((item) => item.directory === appRoot)
    .sort((a, b) => preferredExtensions.indexOf(a.extension) - preferredExtensions.indexOf(b.extension))[0]
      ?? proxyCandidates.sort((a, b) => preferredExtensions.indexOf(a.extension) - preferredExtensions.indexOf(b.extension))[0];

  for (const item of proxyCandidates) {
    if (!preferred || item.candidate !== preferred.candidate) {
      unlinkSync(item.candidate);
      console.log(`[Hostinger compatibility] Removed duplicate ${item.candidate.slice(projectRoot.length + 1)}.`);
    }
  }

  if (!preferred) {
    throw new Error("No proxy file was found. Expected proxy.ts (or another supported proxy extension) at the Next.js project root.");
  }

  const remainingMiddleware = directories.flatMap((directory) =>
    extensions.map((extension) => join(directory, `middleware.${extension}`)).filter(existsSync),
  );
  if (remainingMiddleware.length) {
    throw new Error(`Legacy middleware files remain: ${remainingMiddleware.join(", ")}`);
  }

  console.log(`[Hostinger compatibility] Using ${preferred.candidate.slice(projectRoot.length + 1)}; no middleware/proxy conflict remains.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Compatibility prep only. Minification is deliberately NOT run here:
  // postinstall/prebuild must never rewrite public/legacy.js (tracked
  // source). The production build minifies via hostinger-build.mjs.
  prepareNext16Project();
}
