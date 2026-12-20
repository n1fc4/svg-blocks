# SVG code blocks

A LearnHarness plugin that renders a `svg` fenced code block as the picture it
contains, in place, in the message where the model wrote it — including inside
questions, options and side threads. The block is parsed, admitted through a fixed
element and attribute policy, and rebuilt inline; the host keeps its own **Copy
source** corner, and a block that cannot be admitted shows its error next to the
readable source instead of a picture.

It exists as an experiment. Today a model that needs a precise diagram has to
dispatch the `visual` background sub-agent, which authors an SVG, renders it to PNG,
looks at the render and iterates. This plugin lets the model write the diagram itself.
Turn the `visual` tool off under **Settings → Agent → tools**, then compare what
models write with the tool and without it: how often a diagram is the right answer,
how good the coordinates are, and what it costs.

## Install

Copy the **contents** of `dist/` into the plugin's own `dist/`:

```
<learning data>/plugins/svg-blocks/dist/
  manifest.json
  main.js
  backend.cjs
  styles.css
  README.md
  LICENSE
```

In the desktop app, the folder button next to **Installed plugins** in
**Settings → Community plugins** opens the plugins directory. The folder name must be
the plugin id, `svg-blocks`, and the built files live in `dist/` inside it — never in
a second nested `svg-blocks/` level.

Then, with Restricted mode off, refresh the plugin list in **Settings → Community plugins** and enable
**SVG code blocks**. A newly discovered plugin starts disabled, and the host still
decides app compatibility. Restart LearnHarness after replacing a build that is
already loaded; refresh discovers packages, it does not hot-reload JavaScript.

To stage a build yourself instead of copying `dist/`:

```sh
npm install
npm run sdk          # needs LH_CHECKOUT; see Development
npm run build
```

## The experiment

1. Install and enable the plugin, then write an `svg` fence in a session and confirm
   it renders.
2. Open **Settings → Agent → tools** and turn `visual` off.
3. Run the same kind of teaching turn — a number line, a free-body diagram, a plot —
   with the tool off, and compare the diagrams and the cost against a session with it
   on.

The plugin's backend also registers a short instruction with the `prober`, `teacher`
and `practice` agents, so they know the fence exists and what it admits. It adds no
tools, no handlers and no storage, and makes no model calls.

## What the renderer admits and what it drops

Kept: `svg g defs symbol use path rect circle ellipse line polyline polygon text
tspan title desc clipPath mask linearGradient radialGradient stop marker pattern`,
with numeric and length geometry, `d` and `points`, `viewBox`, `transform`,
`preserveAspectRatio`, colour paints (`fill`, `stroke`, `color`, `stop-color`),
opacity, line caps and joins, dashes, text metrics and family names, and local
`#fragment` references to ids in the same block.

Dropped, always: `script`, `style` and `filter` elements, `foreignObject`, `<image>`,
all SMIL animation, `class` and every other CSS hook, the `style` attribute, event
handlers, HTML, `data:` and remote URLs, and every attribute not listed above. Text is
kept only inside `text`, `tspan`, `title` and `desc`. Ids are prefixed per mount, so
the same block can appear twice in one message.

The consequence worth knowing before you read a bad diagram: **embedded CSS and
`class` hooks are dropped**, so a model that styles with a `<style>` element or
`class` attributes renders with browser defaults — default black fill, default
font, default sizes — rather than as it intended. A model that gives every element
its own attributes renders as intended. That is a model behaviour this experiment is
meant to expose, not something the renderer repairs.

One rule goes beyond fidelity. If a block paints its own opaque background covering
the viewBox, every authored paint value is kept exactly as written. Otherwise neutral
ink follows the theme — `#000`, `#000000`, `black` and `rgb(0,0,0)` in `fill`,
`stroke` and `stop-color` become the page foreground, and the root sets
`color: var(--foreground)` so `currentColor` follows the theme too — because
black-on-dark is an invisible figure rather than a model failure. Paint inside `mask`,
`linearGradient`, `radialGradient` and `pattern` is never remapped: mask luminance is
picture data, not ink.

## Ceilings

A block is refused, with the reason shown next to its source, when it is:

- larger than **64 KiB** of source (UTF-8),
- more than **5,000** elements,
- expanding through `use` references to more than **2 MiB**,
- carrying a `<!DOCTYPE` or `<!ENTITY`,
- not a valid SVG document, or missing both a `viewBox` and a numeric
  `width`/`height` pair (the viewBox is synthesized from the pair when only that is
  present),
- nested so deeply that the engine's call stack runs out,
- or referring to itself in a cycle.

While the fence is still streaming the plugin shows a quiet placeholder and parses
nothing; the figure appears once the fence is complete.

## Development

The plugin API is type-only, and `.sdk/` is emitted from a LearnHarness checkout:

```sh
LH_CHECKOUT=/path/to/learnharness npm run sdk
npm install
npm run typecheck
npm test              # pure unit tests: policy, ink rule, ceilings, instructions
npm run build         # writes dist/ directly
npm run test:browser  # needs dist/ built and a Chrome; CHROME_PATH overrides the search
```

`npm run test:browser` drives a disposable loopback fixture page with `puppeteer-core`
and mounts real bundles into a mock of the host's renderer boundary. It skips with a
message when it cannot find Chrome.

`package-lock.json` is committed and CI installs with `npm ci`. `learnharness-plugin-api`
is the type-only `file:.sdk` package, so emit `.sdk/` before `npm ci`. Without a
LearnHarness checkout, copy the `types/` folder of the authoring skill (Settings →
Community plugins → Download authoring skill) into `.sdk/` instead of running `npm run sdk`.

This repository is a Community plugin. It is not merged into LearnHarness, and it is
licensed AGPL-3.0-only like the app it plugs into.
