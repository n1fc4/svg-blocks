import assert from "node:assert/strict";
import test from "node:test";
import {
	ELEMENTS,
	admitAttribute,
	fragmentId,
	isId,
	isPaintValue,
	isTextHolder,
	localUrlId,
	type PolicyContext,
} from "../src/policy.ts";

const context: PolicyContext = { ids: new Set(["a", "g", "c", "shade", "shape"]) };

test("the admitted element set is exactly the approved list", () => {
	assert.deepEqual([...ELEMENTS].sort(), [
		"circle", "clipPath", "defs", "desc", "ellipse", "g", "line", "linearGradient", "marker", "mask", "path",
		"pattern", "polygon", "polyline", "radialGradient", "rect", "stop", "svg", "symbol", "text", "title", "tspan", "use",
	]);
	for (const name of ["script", "style", "foreignObject", "image", "filter", "animate", "animateTransform", "set", "a", "div"]) {
		assert.equal(ELEMENTS.has(name), false, name);
	}
});

test("text is kept only where the format draws text", () => {
	for (const name of ["text", "tspan", "title", "desc"]) assert.equal(isTextHolder(name), true, name);
	for (const name of ["g", "svg", "rect", "defs"]) assert.equal(isTextHolder(name), false, name);
});

test("event, class and style attributes never survive", () => {
	for (const name of ["onload", "onclick", "class", "style", "data-x", "aria-label", "filter", "tabindex"]) {
		assert.equal(admitAttribute("rect", name, "anything", context), null, name);
	}
});

test("unknown attributes are dropped", () => {
	assert.equal(admitAttribute("rect", "gradientUnits", "userSpaceOnUse", context), null);
});

test("references must name an id declared in the same block", () => {
	assert.equal(isId("a"), true);
	assert.equal(isId("1st"), false);
	assert.equal(isId(""), false);
	assert.equal(fragmentId("#a"), "a");
	assert.equal(fragmentId("https://example.invalid/x#a"), null);
	assert.equal(localUrlId("url(#a)"), "a");
	assert.equal(localUrlId("url(https://example.invalid/a#b)"), null);
	assert.deepEqual(admitAttribute("use", "href", "#shape", context), { name: "href", value: "#shape" });
	assert.deepEqual(admitAttribute("use", "xlink:href", "#shape", context), { name: "href", value: "#shape" });
	assert.equal(admitAttribute("use", "href", "#missing", context), null);
	assert.equal(admitAttribute("use", "href", "https://example.invalid/a.svg#shape", context), null);
	assert.equal(admitAttribute("use", "href", "data:image/svg+xml;base64,AAAA", context), null);
	assert.deepEqual(admitAttribute("path", "clip-path", "url(#c)", context), { name: "clip-path", value: "url(#c)" });
	assert.deepEqual(admitAttribute("path", "mask", "#c", context), { name: "mask", value: "#c" });
	assert.equal(admitAttribute("path", "marker-end", "url(#nope)", context), null);
	assert.deepEqual(admitAttribute("path", "marker-mid", "url(#c)", context), { name: "marker-mid", value: "url(#c)" });
	assert.deepEqual(admitAttribute("rect", "id", "a", context), { name: "id", value: "a" });
});

test("paint values admit named colours, hex, rgb()/hsl(), none and local gradients", () => {
	for (const value of ["red", "BLACK", "currentColor", "transparent", "none", "#0f0", "#00ff00", "#00ff0080", "rgb(1, 2, 3)", "rgba(0, 0, 0, 0.25)", "hsl(120, 50%, 50%)", "hsl(120 50% 50% / 0.5)"]) {
		assert.equal(isPaintValue(value, context), true, value);
	}
	for (const value of ["boguscolour", "rgb(calc(1), 0, 0)", "var(--foreground)", "#12345", "expression(1)", "red;", "url(#missing)", "url(https://example.invalid/g)"]) {
		assert.equal(isPaintValue(value, context), false, value);
	}
	assert.equal(isPaintValue("url(#g)", context), true);
	assert.deepEqual(admitAttribute("stop", "stop-color", "#000", context), { name: "stop-color", value: "#000" });
});

test("geometry admits path data, point lists, transforms and a viewBox", () => {
	for (const value of ["M0 0L10 10Z", "M0,0 L10,10 z", "M 1.5 -.5 a 2 2 0 0 1 3 3"]) {
		assert.deepEqual(admitAttribute("path", "d", value, context), { name: "d", value }, value);
	}
	for (const value of ["M0 0 <script>", "M0 0 #", "M0 0 1e3L2 2", ""]) {
		assert.equal(admitAttribute("path", "d", value ? value : "", context), null, value);
	}
	assert.deepEqual(admitAttribute("polyline", "points", "0,0 10,10 20,0", context), { name: "points", value: "0,0 10,10 20,0" });
	assert.equal(admitAttribute("polyline", "points", "0,0 one,two", context), null);
	assert.deepEqual(admitAttribute("svg", "viewBox", "0 0 100 50", context), { name: "viewBox", value: "0 0 100 50" });
	assert.equal(admitAttribute("svg", "viewBox", "0 0 100", context), null);
	assert.deepEqual(admitAttribute("svg", "preserveAspectRatio", "xMidYMid meet", context), { name: "preserveAspectRatio", value: "xMidYMid meet" });
	assert.equal(admitAttribute("svg", "preserveAspectRatio", "stretch", context), null);
	for (const value of ["translate(10, 20)", "rotate(45 10 10)", "matrix(1 0 0 1 0 0)", "skewX(10)", "none", "translate(1 2) scale(2)"]) {
		assert.deepEqual(admitAttribute("g", "transform", value, context), { name: "transform", value }, value);
	}
	for (const value of ["translate(calc(1))", "url(#a)", "translate()", "translate(a b)", "matrix(1 0 0 1) rotate(1) skew"]) {
		assert.equal(admitAttribute("g", "transform", value, context), null, value);
	}
});

test("lengths accept a number with an optional unit and nothing else", () => {
	for (const value of ["100", "0", "-3.5", "2em", "14px", "50%", ".5"]) {
		assert.deepEqual(admitAttribute("rect", "width", value, context), { name: "width", value }, value);
	}
	for (const value of ["calc(1px)", "10px;", "1e3", "auto", "100 px", "red"]) {
		assert.equal(admitAttribute("rect", "width", value, context), null, value);
	}
	assert.deepEqual(admitAttribute("text", "font-size", "12", context), { name: "font-size", value: "12" });
	assert.deepEqual(admitAttribute("stop", "offset", "50%", context), { name: "offset", value: "50%" });
	assert.deepEqual(admitAttribute("marker", "refX", "2", context), { name: "refX", value: "2" });
});

test("opacity, rule, cap, join, dash and vector-effect values are enumerated", () => {
	assert.deepEqual(admitAttribute("rect", "fill-opacity", "0.5", context), { name: "fill-opacity", value: "0.5" });
	assert.equal(admitAttribute("rect", "opacity", "half", context), null);
	assert.deepEqual(admitAttribute("path", "fill-rule", "evenodd", context), { name: "fill-rule", value: "evenodd" });
	assert.equal(admitAttribute("path", "fill-rule", "winding", context), null);
	assert.deepEqual(admitAttribute("path", "stroke-linecap", "round", context), { name: "stroke-linecap", value: "round" });
	assert.deepEqual(admitAttribute("path", "stroke-linejoin", "bevel", context), { name: "stroke-linejoin", value: "bevel" });
	assert.deepEqual(admitAttribute("path", "stroke-dasharray", "4 2", context), { name: "stroke-dasharray", value: "4 2" });
	assert.deepEqual(admitAttribute("path", "stroke-dasharray", "none", context), { name: "stroke-dasharray", value: "none" });
	assert.equal(admitAttribute("path", "stroke-dasharray", "4, 2, x", context), null);
	assert.deepEqual(admitAttribute("path", "vector-effect", "non-scaling-stroke", context), { name: "vector-effect", value: "non-scaling-stroke" });
});

test("font families stay plain: any url() or function drops the whole value", () => {
	for (const value of ["sans-serif", "Georgia", "Fira Sans", "\"Fira Sans\", sans-serif", "'Open Sans', Georgia, serif"]) {
		assert.deepEqual(admitAttribute("text", "font-family", value, context), { name: "font-family", value }, value);
	}
	for (const value of ["url(#f)", "var(--font)", "rgb(1,2,3)", "a;b"]) {
		assert.equal(admitAttribute("text", "font-family", value, context), null, value);
	}
	assert.deepEqual(admitAttribute("text", "font-family", "Fira  Sans , serif", context), { name: "font-family", value: "Fira  Sans , serif" });
	assert.deepEqual(admitAttribute("text", "font-weight", "600", context), { name: "font-weight", value: "600" });
	assert.equal(admitAttribute("text", "font-weight", "heavy", context), null);
	assert.deepEqual(admitAttribute("text", "text-anchor", "middle", context), { name: "text-anchor", value: "middle" });
	assert.deepEqual(admitAttribute("text", "dominant-baseline", "central", context), { name: "dominant-baseline", value: "central" });
	assert.deepEqual(admitAttribute("tspan", "baseline-shift", "super", context), { name: "baseline-shift", value: "super" });
	assert.deepEqual(admitAttribute("tspan", "baseline-shift", "2", context), { name: "baseline-shift", value: "2" });
});

test("a long run of spaces in a font family is refused in linear time", () => {
	// A 64 KiB block can carry one attribute this long; it must not stall the page.
	for (const value of ["a" + " ".repeat(60_000) + "!", "a" + " b".repeat(30_000) + "!", "a".repeat(30_000) + " ".repeat(30_000) + "!"]) {
		const started = performance.now();
		assert.equal(admitAttribute("text", "font-family", value, context), null);
		assert.ok(performance.now() - started < 100, `took ${performance.now() - started} ms`);
	}
});
