/** Regenerate .sdk/ from a LearnHarness checkout, named by LH_CHECKOUT.
 *
 * The plugin API is type-only and is emitted from the app's own public contracts,
 * so the declarations always match the app version being targeted. */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const checkout = process.env.LH_CHECKOUT;
if (!checkout) {
  throw new Error("Set LH_CHECKOUT to a LearnHarness checkout (for example LH_CHECKOUT=../learnharness npm run sdk).");
}
const checkoutRoot = path.resolve(checkout);
const builder = path.join(checkoutRoot, "scripts", "build-plugin-types.mjs");
if (!fs.existsSync(builder)) {
  throw new Error(`No ${builder}: check that LH_CHECKOUT names a LearnHarness checkout.`);
}

const result = spawnSync(process.execPath, [builder, path.join(root, ".sdk")], {
  cwd: checkoutRoot,
  stdio: "inherit",
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Plugin API declaration emission failed (exit ${result.status}).`);
console.log(`Plugin API types refreshed in ${path.join(root, ".sdk")}`);
