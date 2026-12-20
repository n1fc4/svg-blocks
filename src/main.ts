/** Browser entry: claim the `svg` fence language for this window. */

import type { PluginCleanup, PluginFrontendContext } from "learnharness-plugin-api";
import { mount } from "./mount.ts";

export function activate(ctx: PluginFrontendContext): PluginCleanup {
	let live = true;
	const unregister = ctx.registerCodeBlock({ language: "svg", mount });
	const cleanup: PluginCleanup = () => {
		if (!live) return;
		live = false;
		unregister();
	};
	ctx.cleanup(cleanup);
	return cleanup;
}
