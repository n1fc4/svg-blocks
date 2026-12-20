import assert from "node:assert/strict";
import test from "node:test";
import {
	FOREGROUND,
	type InkElement,
	isFrozenContainer,
	isNeutralInk,
	normalizeInk,
	paintsOpaqueBackground,
	remapInk,
	shouldRemapInk,
	type ViewBox,
} from "../src/ink.ts";

const viewBox: ViewBox = { x: 0, y: 0, width: 100, height: 50 };

function element(tag: string, attributes: Record<string, string> = {}, children: Array<InkElement | string> = []): InkElement {
	return { tag, attributes, children };
}

test("neutral ink is recognised independently of spacing and case", () => {
	assert.equal(normalizeInk(" RGB(0, 0, 0) "), "rgb(0,0,0)");
	for (const value of ["#000", "#000000", "black", "BLACK", " rgb(0,0,0) ", "rgb( 0 , 0 , 0 )"]) {
		assert.equal(isNeutralInk(value), true, value);
	}
	for (const value of ["#0000", "#00000000", "#111", "#010101", "white", "rgb(0,0,1)", "currentColor", "none"]) {
		assert.equal(isNeutralInk(value), false, value);
	}
	assert.equal(remapInk("#000"), FOREGROUND);
	assert.equal(remapInk("red"), "red");
});

test("mask, gradient and pattern paint is frozen", () => {
	for (const tag of ["mask", "linearGradient", "radialGradient", "pattern"]) assert.equal(isFrozenContainer(tag), true, tag);
	for (const tag of ["g", "svg", "text", "defs"]) assert.equal(isFrozenContainer(tag), false, tag);
});

test("an opaque rect covering the viewBox counts as a painted background", () => {
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "#ffffff" })]), viewBox), true);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100%", height: "100%", fill: "white" })]), viewBox), true);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("g", {}, [element("rect", { x: "0", y: "0", width: "100", height: "50", fill: "rgb(255, 255, 255)" })])]), viewBox), true);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { x: "-10", y: "-10", width: "200", height: "100", fill: "#123456" })]), viewBox), true);
});

test("an incomplete, transparent, inherited or transformed paint is not a background", () => {
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "50", height: "50", fill: "#ffffff" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100%", height: "100%", fill: "none" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "transparent" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "#ffffff80" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "rgba(255, 255, 255, 0.4)" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "#fff", "fill-opacity": "0.3" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "#fff", opacity: "0.3" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "url(#shade)" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("rect", { width: "100", height: "50", fill: "#fff", transform: "scale(1)" })]), viewBox), false);
	assert.equal(paintsOpaqueBackground(element("svg", {}, [element("g", { transform: "translate(1 1)" }, [element("rect", { width: "100", height: "50", fill: "#fff" })])]), viewBox), false);
});

test("a background inside defs, clipPath, mask, pattern or symbol paints nothing", () => {
	for (const tag of ["defs", "clipPath", "mask", "pattern", "symbol"]) {
		assert.equal(paintsOpaqueBackground(element("svg", {}, [element(tag, {}, [element("rect", { width: "100", height: "50", fill: "#fff" })])]), viewBox), false, tag);
	}
});

test("the neutral-ink decision follows the painted background", () => {
	const painted = element("svg", {}, [
		element("rect", { width: "100", height: "50", fill: "#ffffff" }),
		element("text", { x: "4", y: "20", fill: "#000" }, ["A"]),
	]);
	const bare = element("svg", {}, [element("text", { x: "4", y: "20", fill: "#000" }, ["A"])]);
	assert.equal(shouldRemapInk(painted, viewBox), false);
	assert.equal(shouldRemapInk(bare, viewBox), true);
});
