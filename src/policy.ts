/** What one `svg` block may keep, decided on strings alone.
 *
 * No DOM: the renderer walks the parsed document, asks these functions about
 * each element, attribute and text node, and rebuilds only what they admit.
 * Anything not admitted here is dropped, never repaired. */

export interface PolicyContext {
	/** Ids declared by this block; a reference may only name one of them. */
	readonly ids: ReadonlySet<string>;
}

export interface AdmittedAttribute {
	readonly name: string;
	readonly value: string;
}

/** Elements a block may keep. Anything else is dropped with its subtree. */
export const ELEMENTS: ReadonlySet<string> = new Set([
	"svg", "g", "defs", "symbol", "use", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
	"text", "tspan", "title", "desc", "clipPath", "mask", "linearGradient", "radialGradient", "stop", "marker", "pattern",
]);

/** Elements that may hold text. Text anywhere else is dropped. */
const TEXT_HOLDERS: ReadonlySet<string> = new Set(["text", "tspan", "title", "desc"]);

const NUMBER = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)`;
const LENGTH = new RegExp(`^${NUMBER}(?:(?:em|ex|ch|rem|px|pt|pc|cm|mm|in|q|%))?$`);
const LENGTH_LIST = new RegExp(`^(?:${NUMBER}(?:(?:em|ex|ch|rem|px|pt|pc|cm|mm|in|q|%))?)(?:[\\s,]+${NUMBER}(?:(?:em|ex|ch|rem|px|pt|pc|cm|mm|in|q|%))?)*$`);
const NUMBER_LIST = new RegExp(`^${NUMBER}(?:[\\s,]+${NUMBER})+$`);
const PATH_DATA = /^[MmZzLlHhVvCcSsQqTtAa0-9+\-.,\s]+$/;
const VIEW_BOX = new RegExp(`^\\s*${NUMBER}[\\s,]+${NUMBER}[\\s,]+${NUMBER}[\\s,]+${NUMBER}\\s*$`);
const PRESERVE_ASPECT_RATIO = /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max))(?: meet| slice)?$/;
const TRANSFORM_FUNCTION = `(?:matrix|translate|scale|rotate|skewX|skewY)\\(\\s*${NUMBER}(?:[\\s,]+${NUMBER})*\\s*\\)`;
const TRANSFORM = new RegExp(`^(?:none|${TRANSFORM_FUNCTION}(?:[\\s,]+${TRANSFORM_FUNCTION})*)$`);
const ID = /^[A-Za-z_][-A-Za-z0-9_.]{0,63}$/;
const FRAGMENT = /^#([A-Za-z_][-A-Za-z0-9_.]{0,63})$/;
const LOCAL_URL = /^url\(\s*#([A-Za-z_][-A-Za-z0-9_.]{0,63})\s*\)$/;
const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOUR_FUNCTION = /^(?:rgba?|hsla?)\(\s*[-+.0-9%,\/\s]+\)$/i;
// Spaces sit between words only, so no run of spaces can be matched two ways and
// a long run of them cannot make the match quadratic.
const FONT_FAMILY_PART = String.raw`(?:[A-Za-z][A-Za-z0-9_-]*(?: +[A-Za-z0-9_-]+)*|"[A-Za-z0-9 _-]+"|'[A-Za-z0-9 _-]+')`;
const FONT_FAMILY = new RegExp(`^${FONT_FAMILY_PART}(?:\\s*,\\s*${FONT_FAMILY_PART})*$`);
const FONT_WEIGHT = /^(?:[1-9]00|normal|bold|bolder|lighter)$/;
const FONT_STYLE = /^(?:normal|italic|oblique)$/;
const TEXT_ANCHOR = /^(?:start|middle|end)$/;
const BASELINE = /^(?:auto|baseline|middle|central|hanging|ideographic|alphabetic|mathematical|text-(?:before-edge|after-edge|top|bottom))$/;
const BASELINE_SHIFT = /^(?:baseline|sub|super)$/;
const FILL_RULE = /^(?:nonzero|evenodd)$/;
const LINE_CAP = /^(?:butt|round|square)$/;
const LINE_JOIN = /^(?:miter|miter-clip|round|bevel|arcs)$/;
const VECTOR_EFFECT = /^(?:none|non-scaling-stroke)$/;

/** CSS colour keywords, plus the two contextual keywords a block may rely on. */
const NAMED_COLOURS: ReadonlySet<string> = new Set([
	"aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige", "bisque", "black", "blanchedalmond",
	"blue", "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse", "chocolate", "coral", "cornflowerblue",
	"cornsilk", "crimson", "cyan", "darkblue", "darkcyan", "darkgoldenrod", "darkgray", "darkgreen", "darkgrey",
	"darkkhaki", "darkmagenta", "darkolivegreen", "darkorange", "darkorchid", "darkred", "darksalmon",
	"darkseagreen", "darkslateblue", "darkslategray", "darkslategrey", "darkturquoise", "darkviolet", "deeppink",
	"deepskyblue", "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite", "forestgreen", "fuchsia",
	"gainsboro", "ghostwhite", "gold", "goldenrod", "gray", "green", "greenyellow", "grey", "honeydew", "hotpink",
	"indianred", "indigo", "ivory", "khaki", "lavender", "lavenderblush", "lawngreen", "lemonchiffon", "lightblue",
	"lightcoral", "lightcyan", "lightgoldenrodyellow", "lightgray", "lightgreen", "lightgrey", "lightpink",
	"lightsalmon", "lightseagreen", "lightskyblue", "lightslategray", "lightslategrey", "lightsteelblue",
	"lightyellow", "lime", "limegreen", "linen", "magenta", "maroon", "mediumaquamarine", "mediumblue",
	"mediumorchid", "mediumpurple", "mediumseagreen", "mediumslateblue", "mediumspringgreen", "mediumturquoise",
	"mediumvioletred", "midnightblue", "mintcream", "mistyrose", "moccasin", "navajowhite", "navy", "oldlace",
	"olive", "olivedrab", "orange", "orangered", "orchid", "palegoldenrod", "palegreen", "paleturquoise",
	"palevioletred", "papayawhip", "peachpuff", "peru", "pink", "plum", "powderblue", "purple", "rebeccapurple",
	"red", "rosybrown", "royalblue", "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna",
	"silver", "skyblue", "slateblue", "slategray", "slategrey", "snow", "springgreen", "steelblue", "tan", "teal",
	"thistle", "tomato", "transparent", "turquoise", "violet", "wheat", "white", "whitesmoke", "yellow",
	"yellowgreen", "currentcolor",
]);

/** Attributes whose value is a paint: a colour, `none`, or a local gradient. */
const PAINT_ATTRIBUTES: ReadonlySet<string> = new Set(["fill", "stroke", "color", "stop-color"]);

/** Attributes whose value is a length or a plain number. */
const LENGTH_ATTRIBUTES: ReadonlySet<string> = new Set([
	"x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "dx", "dy", "offset",
	"stroke-width", "stroke-dashoffset", "stroke-miterlimit", "font-size", "letter-spacing", "word-spacing",
	"markerWidth", "markerHeight", "refX", "refY",
]);

/** Attributes whose value names one id in this block. */
const REFERENCE_ATTRIBUTES: ReadonlySet<string> = new Set([
	"clip-path", "mask", "marker-start", "marker-mid", "marker-end",
]);

export function isAdmittedElement(name: string): boolean {
	return ELEMENTS.has(name);
}

/** Text nodes are kept only where the SVG specification draws text. */
export function isTextHolder(name: string): boolean {
	return TEXT_HOLDERS.has(name);
}

export function isId(value: string): boolean {
	return ID.test(value);
}

/** The id a `#fragment` names, or null when it is not a local fragment. */
export function fragmentId(value: string): string | null {
	const match = FRAGMENT.exec(value.trim());
	return match?.[1] ?? null;
}

/** The id a `url(#fragment)` names, or null when it is not a local reference. */
export function localUrlId(value: string): string | null {
	const match = LOCAL_URL.exec(value.trim());
	return match?.[1] ?? null;
}

export function isPaintValue(value: string, context: PolicyContext): boolean {
	const paint = value.trim().toLowerCase();
	if (paint === "none") return true;
	if (NAMED_COLOURS.has(paint)) return true;
	if (HEX_COLOUR.test(paint)) return true;
	if (COLOUR_FUNCTION.test(paint)) return true;
	const referenced = localUrlId(paint);
	return referenced !== null && context.ids.has(referenced);
}

/** One admitted attribute, renamed to what the rebuilt tree sets, or null. */
export function admitAttribute(element: string, name: string, rawValue: string, context: PolicyContext): AdmittedAttribute | null {
	const value = rawValue.trim();
	if (!value) return null;
	const keep = (): AdmittedAttribute => ({ name, value });
	if (LENGTH_ATTRIBUTES.has(name)) return LENGTH.test(value) ? keep() : null;
	if (PAINT_ATTRIBUTES.has(name)) return isPaintValue(value, context) ? keep() : null;
	if (REFERENCE_ATTRIBUTES.has(name)) {
		const target = localUrlId(value) ?? fragmentId(value);
		return target !== null && context.ids.has(target) ? keep() : null;
	}
	switch (name) {
		case "id":
			return ID.test(value) ? keep() : null;
		case "href":
		case "xlink:href": {
			const target = fragmentId(value);
			return target !== null && context.ids.has(target) ? { name: "href", value } : null;
		}
		case "d":
			return PATH_DATA.test(value) ? keep() : null;
		case "points":
			return NUMBER_LIST.test(value) ? keep() : null;
		case "viewBox":
			return VIEW_BOX.test(value) ? keep() : null;
		case "preserveAspectRatio":
			return PRESERVE_ASPECT_RATIO.test(value) ? keep() : null;
		case "transform":
			return TRANSFORM.test(value) ? keep() : null;
		case "fill-opacity":
		case "stroke-opacity":
		case "opacity":
		case "stop-opacity":
			return LENGTH.test(value) ? keep() : null;
		case "fill-rule":
		case "clip-rule":
			return FILL_RULE.test(value) ? keep() : null;
		case "stroke-linecap":
			return LINE_CAP.test(value) ? keep() : null;
		case "stroke-linejoin":
			return LINE_JOIN.test(value) ? keep() : null;
		case "stroke-dasharray":
			return value === "none" || LENGTH_LIST.test(value) ? keep() : null;
		case "vector-effect":
			return VECTOR_EFFECT.test(value) ? keep() : null;
		case "font-family":
			return FONT_FAMILY.test(value) ? keep() : null;
		case "font-weight":
			return FONT_WEIGHT.test(value) ? keep() : null;
		case "font-style":
			return FONT_STYLE.test(value) ? keep() : null;
		case "text-anchor":
			return TEXT_ANCHOR.test(value) ? keep() : null;
		case "dominant-baseline":
		case "alignment-baseline":
			return BASELINE.test(value) ? keep() : null;
		case "baseline-shift":
			return BASELINE_SHIFT.test(value) || LENGTH.test(value) ? keep() : null;
		default:
			// Every other name is unknown: `class`, `style`, event handlers, ARIA
			// hints, `data:`/remote URLs, CSS hooks and anything else.
			return null;
	}
}
