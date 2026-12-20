import assert from "node:assert/strict";
import test from "node:test";
import {
	ERRORS,
	LIMITS,
	admitElementCount,
	admitExpandedBytes,
	admitSourceText,
	utf8Bytes,
} from "../src/contract.ts";
import { INSTRUCTIONS, activate } from "../src/backend.ts";

test("the ceilings are the approved numbers", () => {
	assert.equal(LIMITS.sourceBytes, 64 * 1024);
	assert.equal(LIMITS.elements, 5_000);
	assert.equal(LIMITS.expandedBytes, 2 * 1024 * 1024);
});

test("source is measured in UTF-8 bytes, inclusive at the ceiling", () => {
	assert.equal(utf8Bytes("abc"), 3);
	assert.equal(utf8Bytes("é"), 2);
	assert.equal(utf8Bytes("⬚"), 3);
	assert.equal(utf8Bytes("a".repeat(LIMITS.sourceBytes)), LIMITS.sourceBytes);
	assert.doesNotThrow(() => admitSourceText("a".repeat(LIMITS.sourceBytes)));
	assert.throws(() => admitSourceText("a".repeat(LIMITS.sourceBytes + 1)), { message: ERRORS.sourceTooLarge });
	assert.throws(() => admitSourceText("é".repeat(LIMITS.sourceBytes / 2 + 1)), { message: ERRORS.sourceTooLarge });
});

test("document types and entity declarations are refused before parsing", () => {
	for (const source of [
		'<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>',
		"<!doctype svg><svg/>",
		'<!ENTITY lol "lol"><svg/>',
		"<!entity lol2 \"&lol;&lol;\"><svg/>",
	]) {
		assert.throws(() => admitSourceText(source), { message: ERRORS.declarations }, source);
	}
	assert.doesNotThrow(() => admitSourceText('<svg xmlns="http://www.w3.org/2000/svg"/>'));
});

test("the element and expansion ceilings are inclusive", () => {
	assert.doesNotThrow(() => admitElementCount(LIMITS.elements));
	assert.throws(() => admitElementCount(LIMITS.elements + 1), { message: ERRORS.tooManyElements });
	assert.doesNotThrow(() => admitExpandedBytes(LIMITS.expandedBytes));
	assert.throws(() => admitExpandedBytes(LIMITS.expandedBytes + 1), { message: ERRORS.expandedTooLarge });
});

const APPROVED =
	"An `svg` fenced code block renders as the picture it contains, in place, wherever you write it — including inside questions and options. Put one complete `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 W H\">` document in the block, sized to read at message width. Everything inside must be static markup: shapes, paths, text, groups and transforms. Embedded CSS, `class` attributes, scripts, animation, filters, `<foreignObject>` and external references are dropped, so give every element its own `fill`, `stroke`, `font-size` and `font-family` attributes. Prefer `svg` for precise spatial pictures that mermaid's auto-layout cannot express — coordinate geometry, number lines, vectors, plots, labelled layouts. Keep mermaid for flows, relations and taxonomies. Write the prose around the block, never inside it.";

test("the instruction text is exactly the approved string", () => {
	assert.equal(INSTRUCTIONS, APPROVED);
	assert.doesNotMatch(INSTRUCTIONS, /^\s|\s$/);
	assert.doesNotMatch(INSTRUCTIONS, /\\/);
	assert.equal((INSTRUCTIONS.match(/—/g) ?? []).length, 2);
	assert.ok(INSTRUCTIONS.includes('xmlns="http://www.w3.org/2000/svg"'));
	assert.ok(INSTRUCTIONS.endsWith("Write the prose around the block, never inside it."));
});

test("the backend registers the instructions for every agent kind, once", () => {
	const contributions: Array<{ agents: readonly string[]; text: string }> = [];
	let unregistered = 0;
	let cleanedUp = 0;
	const ctx = {
		registerInstructions(contribution: { agents: readonly string[]; text: string }) {
			contributions.push(contribution);
			return () => {
				unregistered += 1;
			};
		},
		cleanup() {
			cleanedUp += 1;
		},
	};
	const dispose = activate(ctx as unknown as Parameters<typeof activate>[0]);
	assert.equal(contributions.length, 1);
	assert.deepEqual(contributions[0]?.agents, ["prober", "teacher", "practice"]);
	assert.equal(contributions[0]?.text, APPROVED);
	assert.equal(cleanedUp, 1);
	dispose();
	assert.equal(unregistered, 1);
	dispose();
	assert.equal(unregistered, 1);
});
