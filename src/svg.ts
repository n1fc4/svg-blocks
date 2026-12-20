/** Parse, admit and rebuild one `svg` block.
 *
 * The parsed document is never inserted: the output is constructed element by
 * element from values `src/policy.ts` admits, with mount-unique ids. A block that
 * cannot be admitted throws one short message and the host shows it with the
 * readable source; this module owns no fallback chrome of its own. */

import { ERRORS, admitElementCount, admitExpandedBytes, admitSourceText } from "./contract.ts";
import { ELEMENTS, admitAttribute, isId, isTextHolder, type PolicyContext } from "./policy.ts";
import {
	FOREGROUND,
	isNeutralInk,
	isFrozenContainer,
	paintsOpaqueBackground,
	type InkChild,
	type InkElement,
	type ViewBox,
} from "./ink.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_LABEL = "SVG figure";
const LABEL_LIMIT = 200;
const FRAGMENT = /#([A-Za-z_][-A-Za-z0-9_.]*)/g;
const PAINT_ATTRIBUTES: ReadonlySet<string> = new Set(["fill", "stroke", "color", "stop-color"]);

let serial = 0;

/** A figure nested past the engine's call stack fails with a message the learner can read. */
export function renderSvg(source: string, containerDocument: Document): SVGSVGElement {
	try {
		return renderAdmitted(source, containerDocument);
	} catch (error) {
		if (error instanceof RangeError) throw new Error(ERRORS.tooDeep);
		throw error;
	}
}

function renderAdmitted(source: string, containerDocument: Document): SVGSVGElement {
	admitSourceText(source);
	const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
	const sourceRoot = parsed.documentElement;
	if (!sourceRoot || sourceRoot.localName !== "svg" || sourceRoot.namespaceURI !== SVG_NS) throw new Error(ERRORS.invalidDocument);
	if (sourceRoot.getElementsByTagName("parsererror").length > 0) throw new Error(ERRORS.invalidDocument);
	admitElementCount(countElements(sourceRoot));

	const context: PolicyContext = { ids: collectIds(sourceRoot) };
	const tree = admitTree(sourceRoot, context);
	const viewBox = readViewBox(tree) ?? synthesizeViewBox(tree);
	measureReferences(tree);

	const prefix = `svg-blocks-${(serial += 1)}-`;
	const neutralInk = !paintsOpaqueBackground(tree, viewBox);
	const root = toElement(tree, containerDocument, prefix, neutralInk, false) as SVGSVGElement;
	if (neutralInk && tree.attributes.color === undefined) root.setAttribute("color", FOREGROUND);
	root.setAttribute("viewBox", `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`);
	root.setAttribute("width", `${viewBox.width}`);
	root.setAttribute("height", `${viewBox.height}`);
	root.setAttribute("preserveAspectRatio", "xMidYMid meet");
	root.setAttribute("role", "img");
	root.setAttribute("aria-label", labelOf(tree));
	return root;
}

function countElements(root: Element): number {
	let count = 1;
	for (const child of Array.from(root.children)) count += countElements(child);
	return count;
}

/** Ids this block declares on elements it may keep. */
function collectIds(root: Element): Set<string> {
	const ids = new Set<string>();
	const walk = (element: Element): void => {
		if (!ELEMENTS.has(element.localName)) return;
		const id = element.getAttribute("id")?.trim();
		if (id !== undefined && isId(id) && !ids.has(id)) ids.add(id);
		for (const child of Array.from(element.children)) walk(child);
	};
	walk(root);
	return ids;
}

/** The admitted shape of the block, as plain data both ink and the DOM can read. */
function admitTree(element: Element, context: PolicyContext): InkElement {
	const attributes: Record<string, string> = {};
	for (const attribute of Array.from(element.attributes)) {
		const admitted = admitAttribute(element.localName, attribute.name, attribute.value, context);
		if (admitted !== null) attributes[admitted.name] = admitted.value;
	}
	const children: InkChild[] = [];
	for (const node of Array.from(element.childNodes)) {
		if (node.nodeType === 1) {
			const child = node as Element;
			if (ELEMENTS.has(child.localName)) children.push(admitTree(child, context));
			continue;
		}
		// CDATA sections are character data too; an `<![CDATA[a<b]]>` label is text.
		if ((node.nodeType === 3 || node.nodeType === 4) && isTextHolder(element.localName)) {
			const text = collapseWhitespace(node.nodeValue ?? "");
			if (text !== "") children.push(text);
		}
	}
	return { tag: element.localName, attributes, children };
}

function collapseWhitespace(text: string): string {
	return text.replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ");
}

function readViewBox(tree: InkElement): ViewBox | null {
	const value = tree.attributes.viewBox;
	if (value === undefined) return null;
	const parts = value.trim().split(/[\s,]+/).map(Number);
	const [x, y, width, height] = parts;
	if (parts.length !== 4 || x === undefined || y === undefined || width === undefined || height === undefined) return null;
	if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
	return { x, y, width, height };
}

/** A numeric `width`/`height` pair stands in for a missing viewBox. */
function synthesizeViewBox(tree: InkElement): ViewBox {
	const width = pixelLength(tree.attributes.width);
	const height = pixelLength(tree.attributes.height);
	if (width === null || height === null || width <= 0 || height <= 0) throw new Error(ERRORS.missingDimensions);
	return { x: 0, y: 0, width, height };
}

function pixelLength(value: string | undefined): number | null {
	if (value === undefined) return null;
	const digits = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/.exec(value.trim())?.[1];
	if (digits === undefined) return null;
	const parsed = Number(digits);
	return Number.isFinite(parsed) ? parsed : null;
}

/** Reject a reference graph that cycles or expands past the ceiling. */
function measureReferences(tree: InkElement): void {
	const byId = new Map<string, InkElement>();
	const index = (node: InkElement): void => {
		const id = node.attributes.id;
		if (id !== undefined && !byId.has(id)) byId.set(id, node);
		for (const child of node.children) if (typeof child !== "string") index(child);
	};
	index(tree);

	const costs = new Map<string, number>();
	const active = new Set<string>();
	const cost = (id: string): number => {
		const cached = costs.get(id);
		if (cached !== undefined) return cached;
		if (active.has(id)) throw new Error(ERRORS.cyclicReference);
		const target = byId.get(id);
		if (target === undefined) return 0;
		active.add(id);
		let total = sizeOf(target);
		for (const nested of referencesIn(target)) total += cost(nested);
		active.delete(id);
		admitExpandedBytes(total);
		costs.set(id, total);
		return total;
	};

	let expanded = 0;
	for (const id of referencesIn(tree)) {
		expanded += cost(id);
		admitExpandedBytes(expanded);
	}
}

function referencesIn(node: InkElement, into: string[] = []): string[] {
	if (node.tag === "use") {
		const target = /^#([A-Za-z_][-A-Za-z0-9_.]*)$/.exec(node.attributes.href?.trim() ?? "")?.[1];
		if (target !== undefined) into.push(target);
	}
	for (const child of node.children) if (typeof child !== "string") referencesIn(child, into);
	return into;
}

function sizeOf(node: InkElement): number {
	let total = node.tag.length + 5;
	for (const [name, value] of Object.entries(node.attributes)) total += name.length + value.length + 4;
	for (const child of node.children) total += typeof child === "string" ? child.length : sizeOf(child);
	return total;
}

function labelOf(tree: InkElement): string {
	for (const child of tree.children) {
		if (typeof child === "string" || child.tag !== "title") continue;
		const text = collapseWhitespace(textOf(child)).trim();
		if (text !== "") return text.slice(0, LABEL_LIMIT);
	}
	return DEFAULT_LABEL;
}

function textOf(node: InkElement): string {
	let text = "";
	for (const child of node.children) text += typeof child === "string" ? child : textOf(child);
	return text;
}

function toElement(node: InkElement, containerDocument: Document, prefix: string, neutralInk: boolean, frozen: boolean): Element {
	const element = containerDocument.createElementNS(SVG_NS, node.tag);
	const inert = frozen || isFrozenContainer(node.tag);
	for (const [name, value] of Object.entries(node.attributes)) {
		if (name === "id") {
			element.setAttribute("id", prefix + value);
			continue;
		}
		element.setAttribute(name, attributeValue(name, value, prefix, neutralInk && !inert));
	}
	for (const child of node.children) {
		if (typeof child === "string") element.append(containerDocument.createTextNode(child));
		else element.append(toElement(child, containerDocument, prefix, neutralInk, inert));
	}
	return element;
}

function attributeValue(name: string, value: string, prefix: string, remap: boolean): string {
	if (PAINT_ATTRIBUTES.has(name)) {
		if (value.trim().toLowerCase().startsWith("url(")) return rewriteFragments(value, prefix);
		return remap && isNeutralInk(value) ? FOREGROUND : value;
	}
	return rewriteFragments(value, prefix);
}

function rewriteFragments(value: string, prefix: string): string {
	return value.replace(FRAGMENT, (_match, id: string) => `#${prefix}${id}`);
}
