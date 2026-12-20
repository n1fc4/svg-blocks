/** One code-block mount: a quiet placeholder while the fence streams, the figure
 * once it is complete, and cleanup that honors the host's per-mount signal. */

import type { PluginCleanup, PluginCodeBlockProps } from "learnharness-plugin-api";
import { renderSvg } from "./svg.ts";

const ROOT_CLASS = "svg-blocks";
const PENDING_CLASS = "svg-blocks--pending";
const SPINNER_CLASS = "svg-blocks__spinner";
const PENDING_LABEL = "Drawing SVG figure";

export function mount(container: HTMLElement, block: PluginCodeBlockProps): PluginCleanup {
	const containerDocument = container.ownerDocument;
	const root = containerDocument.createElement("div");
	root.className = ROOT_CLASS;

	let disposed = false;
	const cleanup: PluginCleanup = () => {
		if (disposed) return;
		disposed = true;
		block.signal.removeEventListener("abort", cleanup);
		root.remove();
	};
	if (block.signal.aborted) return cleanup;

	if (block.incomplete) {
		// Partial markup never parses, and a parse per token would only flash errors.
		root.classList.add(PENDING_CLASS);
		root.setAttribute("role", "status");
		root.setAttribute("aria-label", PENDING_LABEL);
		const spinner = containerDocument.createElement("span");
		spinner.className = SPINNER_CLASS;
		spinner.setAttribute("aria-hidden", "true");
		root.append(spinner);
		container.append(root);
		block.signal.addEventListener("abort", cleanup, { once: true });
		return cleanup;
	}

	const figure = renderSvg(block.source, containerDocument);
	root.append(figure);
	container.append(root);
	block.signal.addEventListener("abort", cleanup, { once: true });
	return cleanup;
}
