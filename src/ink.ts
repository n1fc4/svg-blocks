/** The neutral-ink rule, kept pure so it can be tested without a DOM.
 *
 * A block that paints its own opaque background keeps every authored paint value.
 * Otherwise neutral ink follows the theme, because black-on-dark is an invisible
 * figure rather than a model failure. Paint inside `mask`, `linearGradient`,
 * `radialGradient` and `pattern` is frozen: mask luminance is picture data, not ink. */

export interface ViewBox {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

export interface InkElement {
	readonly tag: string;
	readonly attributes: Readonly<Record<string, string>>;
	readonly children: readonly InkChild[];
}

export type InkChild = InkElement | string;

/** Theme ink, resolved by the page the figure is mounted in. */
export const FOREGROUND = "var(--foreground)";

const NEUTRAL_INK: ReadonlySet<string> = new Set(["#000", "#000000", "black", "rgb(0,0,0)"]);

/** Containers whose paint is data, never ink. */
const FROZEN_CONTAINERS: ReadonlySet<string> = new Set(["mask", "lineargradient", "radialgradient", "pattern"]);

/** Elements that never paint directly, so they cannot draw the background. */
const INERT_CONTAINERS: ReadonlySet<string> = new Set(["defs", "clippath", "mask", "pattern", "symbol"]);

const EPSILON = 1e-6;

export function normalizeInk(value: string): string {
	return value.trim().toLowerCase().replace(/\s+/g, "");
}

export function isNeutralInk(value: string): boolean {
	return NEUTRAL_INK.has(normalizeInk(value));
}

/** The value to paint with: theme ink for neutral black, otherwise as authored. */
export function remapInk(value: string): string {
	return isNeutralInk(value) ? FOREGROUND : value;
}

export function isFrozenContainer(tag: string): boolean {
	return FROZEN_CONTAINERS.has(tag.toLowerCase());
}

/** True when a block states an opaque paint that covers the whole viewBox. */
export function paintsOpaqueBackground(root: InkElement, viewBox: ViewBox): boolean {
	const visit = (node: InkElement, transformed: boolean): boolean => {
		// A rect in defs, a clip path, a mask, a pattern or a symbol paints nothing.
		if (INERT_CONTAINERS.has(node.tag.toLowerCase())) return false;
		const nested = transformed || node.attributes.transform !== undefined;
		if (node.tag === "rect" && !nested && coversViewBox(node.attributes, viewBox)) return true;
		for (const child of node.children) {
			if (typeof child === "string") continue;
			if (visit(child, nested)) return true;
		}
		return false;
	};
	return visit(root, false);
}

/** The ink decision for one block: keep authored paint, or follow the theme. */
export function shouldRemapInk(root: InkElement, viewBox: ViewBox): boolean {
	return !paintsOpaqueBackground(root, viewBox);
}

function coversViewBox(attributes: Readonly<Record<string, string>>, viewBox: ViewBox): boolean {
	if (!isOpaqueFill(attributes)) return false;
	const x = lengthValue(attributes.x, viewBox.width) ?? 0;
	const y = lengthValue(attributes.y, viewBox.height) ?? 0;
	const width = lengthValue(attributes.width, viewBox.width);
	const height = lengthValue(attributes.height, viewBox.height);
	if (width === null || height === null) return false;
	return x <= viewBox.x + EPSILON
		&& y <= viewBox.y + EPSILON
		&& x + width >= viewBox.x + viewBox.width - EPSILON
		&& y + height >= viewBox.y + viewBox.height - EPSILON;
}

/** An explicitly stated fill that paints a fully opaque colour. */
function isOpaqueFill(attributes: Readonly<Record<string, string>>): boolean {
	const fill = attributes.fill;
	if (fill === undefined) return false;
	const paint = normalizeInk(fill);
	if (paint === "none" || paint === "transparent" || paint === "currentcolor") return false;
	if (paint.startsWith("url(")) return false;
	if (alpha(paint) < 1) return false;
	const fillOpacity = attributes["fill-opacity"];
	if (fillOpacity !== undefined && opacity(fillOpacity) < 1) return false;
	const elementOpacity = attributes.opacity;
	if (elementOpacity !== undefined && opacity(elementOpacity) < 1) return false;
	return true;
}

function alpha(paint: string): number {
	const hex = /^#([0-9a-f]{4}|[0-9a-f]{8})$/.exec(paint)?.[1];
	if (hex !== undefined) return parseInt(hex.slice(-2), 16) / 255;
	const functional = /^(?:rgba|hsla)\(([^)]*)\)$/.exec(paint)?.[1];
	if (functional !== undefined) {
		const parts = functional.split(/[,/]/).map(part => part.trim()).filter(Boolean);
		const last = parts.at(-1);
		const slashed = functional.includes("/");
		if (last !== undefined && (parts.length === 4 || slashed)) {
			const value = last.endsWith("%") ? Number.parseFloat(last) / 100 : Number(last);
			if (Number.isFinite(value)) return value;
		}
	}
	return 1;
}

function opacity(value: string): number {
	const trimmed = value.trim();
	const percent = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+))%$/.exec(trimmed)?.[1];
	if (percent !== undefined) return Number.parseFloat(percent) / 100;
	const plain = Number.parseFloat(trimmed);
	return Number.isFinite(plain) ? plain : 1;
}

/** A user length against one axis of the viewBox, or null for anything else. */
function lengthValue(value: string | undefined, base: number): number | null {
	if (value === undefined) return null;
	const trimmed = value.trim();
	const percent = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+))%$/.exec(trimmed)?.[1];
	if (percent !== undefined) return (Number.parseFloat(percent) / 100) * base;
	const plain = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/.exec(trimmed)?.[1];
	return plain === undefined ? null : Number.parseFloat(plain);
}
