/** Backend entry: tell agents the `svg` fence is available and what it admits. */

import type { PluginBackendContext, PluginCleanup } from "learnharness-plugin-api";

export const INSTRUCTIONS =
	"An `svg` fenced code block renders as the picture it contains, in place, wherever you write it — including inside questions and options. Put one complete `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 W H\">` document in the block, sized to read at message width. Everything inside must be static markup: shapes, paths, text, groups and transforms. Embedded CSS, `class` attributes, scripts, animation, filters, `<foreignObject>` and external references are dropped, so give every element its own `fill`, `stroke`, `font-size` and `font-family` attributes. Prefer `svg` for precise spatial pictures that mermaid's auto-layout cannot express — coordinate geometry, number lines, vectors, plots, labelled layouts. Keep mermaid for flows, relations and taxonomies. Write the prose around the block, never inside it.";

export function activate(ctx: PluginBackendContext): PluginCleanup {
	let live = true;
	const unregister = ctx.registerInstructions({ agents: ["prober", "teacher", "practice"], text: INSTRUCTIONS });
	const cleanup: PluginCleanup = () => {
		if (!live) return;
		live = false;
		unregister();
	};
	ctx.cleanup(cleanup);
	return cleanup;
}
