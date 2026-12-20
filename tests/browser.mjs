/** Browser checks for the built plugin, against a disposable loopback fixture page
 * that mocks the host's renderer boundary the way LearnHarness's own plugin
 * fixtures do: a renderer registry, a per-mount AbortController, and the host's
 * "Plugin code block (svg): <message>" fallback with the readable source. */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("../", import.meta.url));
const built = path.join(root, "dist");
for (const file of ["main.js", "backend.cjs", "styles.css", "manifest.json"]) {
	if (!fs.existsSync(path.join(built, file))) throw new Error(`dist/${file} is missing; run npm run build first.`);
}

const chrome = process.env.CHROME_PATH ?? [
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/google-chrome-stable",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
	"/snap/bin/chromium",
].find(file => fs.existsSync(file));
if (!chrome) {
	console.warn("Skipping browser tests: set CHROME_PATH to a Chrome or Chromium executable.");
	process.exit(0);
}

const helper = await build({
	absWorkingDir: root,
	stdin: { contents: 'export {ERRORS, LIMITS} from "./src/contract.ts";', resolveDir: root },
	bundle: true, format: "esm", platform: "browser", write: false,
});

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>svg-blocks fixture</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/styles.css">
<style>
:root { --foreground: #d8dee9; color-scheme: dark; }
body { background: #141414; color: var(--foreground); font: 16px system-ui; margin: 24px; }
#cards { display: grid; gap: 16px; max-width: 560px; }
</style></head>
<body><h1>svg-blocks fixture</h1><div id="cards"></div>
<script type="module">
import { activate } from "/main.js";
import { ERRORS, LIMITS } from "/test-utils.js";

const renderers = new Map();
const mounts = new Map();
let ownedCleanup = null;
window.ERRORS = ERRORS;
window.LIMITS = LIMITS;
window.svgParses = window.svgParses || 0;

window.host = {
  renders: renderers,
  async render(id, source, incomplete) {
    this.abort(id);
    const previous = document.getElementById(id);
    if (previous) previous.remove();
    const card = document.createElement("article");
    card.id = id;
    const body = document.createElement("div");
    card.append(body);
    document.getElementById("cards").append(card);
    const renderer = renderers.get("svg");
    if (!renderer) { body.textContent = source; return { raw: true }; }
    const controller = new AbortController();
    const mount = { controller };
    mounts.set(id, mount);
    try {
      const dispose = await renderer.mount(body, Object.freeze({
        language: "svg", source, meta: "", incomplete: incomplete === true, signal: controller.signal,
      }));
      mount.dispose = dispose;
      const svg = body.querySelector("svg");
      const container = body.querySelector(".svg-blocks");
      return {
        svg: Boolean(svg),
        raw: false,
        label: svg ? svg.getAttribute("aria-label") : null,
        role: svg ? svg.getAttribute("role") : null,
        viewBox: svg ? svg.getAttribute("viewBox") : null,
        width: svg ? svg.getAttribute("width") : null,
        height: svg ? svg.getAttribute("height") : null,
        rendered: svg ? { width: svg.getBoundingClientRect().width, height: svg.getBoundingClientRect().height } : null,
        ids: svg ? Array.from(svg.querySelectorAll("[id]")).map(node => node.id) : [],
        hrefs: svg ? Array.from(svg.querySelectorAll("[href]")).map(node => node.getAttribute("href")) : [],
        textFills: svg ? Array.from(svg.querySelectorAll("text")).map(node => getComputedStyle(node).fill) : [],
        rectFills: svg ? Array.from(svg.querySelectorAll("rect")).map(node => getComputedStyle(node).fill) : [],
        status: container ? container.getAttribute("role") : null,
        statusLabel: container ? container.getAttribute("aria-label") : null,
        spinner: body.querySelectorAll(".svg-blocks__spinner").length,
        svgHtml: svg ? svg.outerHTML : "",
        containerStyle: container ? {
          display: getComputedStyle(container).display,
          background: getComputedStyle(container).backgroundColor,
          borderTopWidth: getComputedStyle(container).borderTopWidth,
          maxWidth: getComputedStyle(container).maxWidth,
        } : null,
        html: body.innerHTML,
      };
    } catch (error) {
      const message = document.createElement("p");
      message.setAttribute("role", "alert");
      message.textContent = "Plugin code block (svg): " + error.message;
      const readable = document.createElement("pre");
      readable.textContent = source;
      body.replaceChildren(message, readable);
      return { error: error.message, shown: message.textContent, source: readable.textContent };
    }
  },
  abort(id) {
    const mount = mounts.get(id);
    if (!mount) return;
    mount.controller.abort();
    if (mount.dispose) mount.dispose();
    mounts.delete(id);
  },
  dispose() { if (ownedCleanup) ownedCleanup(); },
  mounted(id) {
    const card = document.getElementById(id);
    const body = card ? card.querySelector("div") : null;
    return body ? body.children.length : -1;
  },
};

ownedCleanup = await activate({
  manifest: { apiVersion: 1, id: "svg-blocks", name: "SVG code blocks", version: "0.1.0", minAppVersion: "0.9.2" },
  signal: new AbortController().signal,
  cleanup(fn) { ownedCleanup = fn; },
  registerCodeBlock(renderer) {
    if (renderers.has(renderer.language)) throw new Error("duplicate code block claim: " + renderer.language);
    renderers.set(renderer.language, renderer);
    return () => { renderers.delete(renderer.language); };
  },
});
window.ready = true;
</script></body></html>`;

const requests = [];
const server = http.createServer((request, response) => {
	const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
	requests.push(pathname);
	if (pathname === "/") {
		response.setHeader("content-type", "text/html; charset=utf-8");
		response.end(html);
		return;
	}
	if (pathname === "/test-utils.js") {
		response.setHeader("content-type", "text/javascript");
		const output = helper.outputFiles?.[0];
		if (!output) throw new Error("The helper bundle was not produced.");
		response.end(output.text);
		return;
	}
	const file = path.resolve(built, "." + pathname);
	if (!file.startsWith(built + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
		response.writeHead(404);
		response.end();
		return;
	}
	const mime = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
	response.setHeader("content-type", mime[path.extname(file)] ?? "application/octet-stream");
	response.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), "svg-blocks-browser-"));
console.log(`Disposable fixture: ${evidence}`);

let browser;
async function run() {
	browser = await puppeteer.launch({
		executablePath: chrome,
		headless: true,
		userDataDir: path.join(evidence, "profile"),
		args: ["--no-sandbox"],
	});
	const page = await browser.newPage();
	await page.setViewport({ width: 900, height: 900 });
	const pageErrors = [];
	const consoleErrors = [];
	const network = [];
	page.on("pageerror", error => pageErrors.push(String(error)));
	page.on("request", request => network.push(request.url()));
	page.on("console", message => {
		if (message.type() === "error") consoleErrors.push(message.text());
	});
	await page.evaluateOnNewDocument(() => {
		window.svgParses = 0;
		const parse = DOMParser.prototype.parseFromString;
		DOMParser.prototype.parseFromString = function (source, type) {
			if (type === "image/svg+xml") window.svgParses += 1;
			return parse.call(this, source, type);
		};
	});
	await page.goto(base);
	await page.waitForFunction(() => window.ready === true);

	const render = (id, source, incomplete = false) =>
		page.evaluate((name, text, streaming) => window.host.render(name, text, streaming), id, source, incomplete);
	const parses = () => page.evaluate(() => window.svgParses);
	const errors = () => page.evaluate(() => window.ERRORS);
	const limits = () => page.evaluate(() => window.LIMITS);
	const EXPECTED = await errors();
	const CEILINGS = await limits();

	assert.deepEqual(await page.evaluate(() => [...window.host.renders.keys()]), ["svg"], "the plugin claims the svg fence once");

	const namespaced = [
		'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">',
		"<title>Right triangle</title>",
		'<defs><linearGradient id="shade"><stop offset="0" stop-color="black"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>',
		'<path id="edge" d="M10 90 L190 90 L190 10 Z" fill="none" stroke="red" stroke-width="2"/>',
		'<use href="#edge" x="4"/>',
		'<text x="20" y="50" font-size="14" font-family="sans-serif">A</text>',
		"</svg>",
	].join("");
	const mounted = await render("valid", namespaced);
	assert.equal(mounted.svg, true, JSON.stringify(mounted));
	assert.equal(mounted.role, "img");
	assert.equal(mounted.label, "Right triangle");
	assert.equal(mounted.viewBox, "0 0 200 100");
	assert.equal(mounted.width, "200");
	assert.equal(mounted.height, "100");
	assert.ok(mounted.ids.length >= 2, `ids: ${JSON.stringify(mounted.ids)}`);
	for (const id of mounted.ids) assert.match(id, /^svg-blocks-\d+-[A-Za-z_][-A-Za-z0-9_.]*$/, id);
	assert.equal(new Set(mounted.ids).size, mounted.ids.length, "every id is unique in the page");
	assert.ok(mounted.hrefs.includes("#" + mounted.ids.find(id => id.endsWith("-edge"))), `hrefs: ${JSON.stringify(mounted.hrefs)}`);
	assert.ok(mounted.hrefs.every(href => href.startsWith("#svg-blocks-")), `hrefs: ${JSON.stringify(mounted.hrefs)}`);
	assert.equal(mounted.containerStyle.display, "flex", "the plugin is laid out without a card");
	assert.equal(mounted.containerStyle.background, "rgba(0, 0, 0, 0)");
	assert.equal(mounted.containerStyle.borderTopWidth, "0px");
	assert.equal(Math.round(mounted.rendered.width), 200, "a figure renders at its natural size");
	assert.equal(Math.round(mounted.rendered.height), 100);

	const withoutTitle = await render("no-title", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>');
	assert.equal(withoutTitle.label, "SVG figure");

	const dirty = [
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" class="figure" onload="window.pwned=1">',
		"<style>rect{fill:rebeccapurple}</style>",
		"<script>window.pwned=2</script>",
		'<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">html</div></foreignObject>',
		'<image href="https://example.invalid/remote.png" width="10" height="10"/>',
		'<a href="https://example.invalid/link"><text x="1" y="5">link</text></a>',
		'<rect width="10" height="10" fill="#123456" class="figure" style="fill:red" onclick="window.pwned=3"/>',
		'<animate attributeName="x" from="0" to="10" dur="1s"/>',
		'<use href="https://example.invalid/other.svg#shape"/>',
		'<text x="1" y="9" font-family="sans-serif">safe</text>',
		"</svg>",
	].join("");
	const stripped = await render("stripped", dirty);
	assert.equal(stripped.svg, true, JSON.stringify(stripped));
	for (const fragment of ["<script", "<style", "foreignObject", "<image", "<animate", "<a ", "class=", "onload", "onclick", "style=", "https://", "rebeccapurple", "pwned"]) {
		assert.equal(stripped.svgHtml.includes(fragment), false, `kept ${fragment}: ${stripped.svgHtml}`);
	}
	assert.ok(stripped.svgHtml.includes('fill="#123456"'), `authored paint survives: ${stripped.svgHtml}`);
	assert.equal(await page.evaluate(() => window.pwned), undefined);

	const synthesized = await render("synthesized", '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="10" height="10" fill="red"/></svg>');
	assert.equal(synthesized.svg, true);
	assert.equal(synthesized.viewBox, "0 0 120 60", "the viewBox is synthesized from numeric width and height");

	const violation = async (id, source, message) => {
		const result = await render(id, source);
		assert.equal(result.error, message, `${id}: ${JSON.stringify(result)}`);
		assert.equal(result.shown, `Plugin code block (svg): ${message}`);
		assert.equal(result.source, source, "the readable source stays intact");
	};
	await violation("oversize", "x".repeat(CEILINGS.sourceBytes + 1), EXPECTED.sourceTooLarge);
	await violation(
		"crowded",
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${"<rect/>".repeat(CEILINGS.elements)}</svg>`,
		EXPECTED.tooManyElements,
	);
	let chain = '<path id="level0" d="M0 0L1 1" stroke="black"/>';
	for (let level = 1; level <= 20; level += 1) chain += `<g id="level${level}"><use href="#level${level - 1}"/><use href="#level${level - 1}"/></g>`;
	await violation(
		"amplified",
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs>${chain}</defs><use href="#level20"/></svg>`,
		EXPECTED.expandedTooLarge,
	);
	await violation(
		"declared",
		'<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>',
		EXPECTED.declarations,
	);
	await violation("broken", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g></svg>', EXPECTED.invalidDocument);
	await violation("not-svg", "<figure><rect/></figure>", EXPECTED.invalidDocument);
	await violation("undimensioned", '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" fill="red"/></svg>', EXPECTED.missingDimensions);
	await violation(
		"cyclic",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="loop"><use href="#loop"/></g></svg>',
		EXPECTED.cyclicReference,
	);

	await violation(
		"too-deep",
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${"<g>".repeat(4900)}<rect width="1" height="1"/>${"</g>".repeat(4900)}</svg>`,
		EXPECTED.tooDeep,
	);

	const cdata = await render("cdata", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><text x="2" y="12" font-size="10"><![CDATA[a<b & c]]></text></svg>');
	assert.equal(cdata.svg, true, JSON.stringify(cdata));
	assert.ok(cdata.svgHtml.includes("a&lt;b &amp; c"), `CDATA text survives as text: ${cdata.svgHtml}`);

	const beforePending = await parses();
	const pending = await render("pending", "<<<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10", true);
	assert.equal(pending.svg, false, "an incomplete fence parses nothing");
	assert.equal(await parses(), beforePending, "an incomplete fence never calls the parser");
	assert.equal(pending.status, "status");
	assert.equal(pending.statusLabel, "Drawing SVG figure");
	assert.equal(pending.spinner, 1);

	const authored = await render(
		"ink-authored",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50" fill="#ffffff"/><text x="6" y="30" fill="#000000" font-size="12">A</text></svg>',
	);
	assert.deepEqual(authored.textFills, ["rgb(0, 0, 0)"], "a painted background keeps authored ink");

	const themed = await render(
		"ink-themed",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><text x="6" y="30" fill="black" font-size="12">B</text><path d="M0 0L10 10" stroke="rgb(0,0,0)" stroke-width="1"/></svg>',
	);
	assert.deepEqual(themed.textFills, ["rgb(216, 222, 233)"], "neutral ink follows the theme");

	const frozen = await render(
		"ink-frozen",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><defs><mask id="cut"><rect width="100" height="50" fill="#000000"/></mask></defs><rect width="100" height="50" fill="#123456" mask="url(#cut)"/></svg>',
	);
	assert.deepEqual(frozen.rectFills, ["rgb(0, 0, 0)", "rgb(18, 52, 86)"], "paint inside a mask keeps its authored value");

	assert.equal(await page.evaluate(() => window.host.mounted("valid")), 1);
	await page.evaluate(() => window.host.abort("valid"));
	assert.equal(await page.evaluate(() => window.host.mounted("valid")), 0, "cleanup removes the mounted root");

	await page.evaluate(() => document.querySelector("#cards").replaceChildren());
	await render("screenshot", namespaced);
	await page.screenshot({ path: path.join(evidence, "mounted.png") });
	await page.evaluate(() => window.host.dispose());
	assert.equal(await page.evaluate(() => window.host.renders.size), 0, "disable unregisters the fence");

	assert.deepEqual(pageErrors, []);
	assert.deepEqual(consoleErrors, []);
	assert.ok(network.every(url => url.startsWith(base) || url.startsWith("data:")), `unexpected network: ${JSON.stringify(network.filter(url => !url.startsWith(base)))}`);
	assert.ok(requests.includes("/main.js") && requests.includes("/styles.css"));

	console.log(JSON.stringify({ fixture: evidence, ids: mounted.ids.length, requests: requests.length, network: network.length }, null, 2));
}

try {
	await run();
} finally {
	await browser?.close();
	await new Promise(resolve => server.close(resolve));
}
