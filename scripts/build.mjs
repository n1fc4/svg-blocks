import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "dist");

// Clean only the generated dist/, and refuse anything that is not plainly it.
try {
  if (fs.lstatSync(output).isSymbolicLink()) throw new Error("Refusing to build into a symlinked dist directory.");
  try {
    fs.lstatSync(path.join(output, "data"));
    throw new Error("Refusing to build over misplaced dist/data; preserve it outside dist first.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

const common = { absWorkingDir: root, bundle: true, target: "es2022", minify: true, legalComments: "eof" };

await build({
  ...common, entryPoints: ["src/main.ts"], outfile: path.join(output, "main.js"),
  format: "esm", platform: "browser",
});
await build({
  ...common, entryPoints: ["src/backend.ts"], outfile: path.join(output, "backend.cjs"),
  format: "cjs", platform: "node", packages: "external",
});

for (const file of ["manifest.json", "README.md", "LICENSE"]) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}
fs.copyFileSync(path.join(root, "src/styles.css"), path.join(output, "styles.css"));

for (const file of ["manifest.json", "main.js", "backend.cjs", "styles.css", "README.md", "LICENSE"]) {
  const stat = fs.statSync(path.join(output, file));
  if (!stat.isFile() || stat.size === 0) throw new Error(`Build output ${file} is missing or empty.`);
}

console.log(`Built SVG code blocks into ${output}`);
console.log(`Browser bundle: ${fs.statSync(path.join(output, "main.js")).size} bytes; backend: ${fs.statSync(path.join(output, "backend.cjs")).size} bytes.`);
