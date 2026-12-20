/** Ceilings and error strings for one `svg` block.
 *
 * Pure by design: the renderer, its unit tests and the browser fixture all read
 * these numbers and messages from here, so a limit or a message changes once. */

export const LIMITS = {
	/** UTF-8 bytes of the fenced source. */
	sourceBytes: 64 * 1024,
	/** Elements in the parsed document, including ones the policy drops. */
	elements: 5_000,
	/** Cumulative bytes one `use` graph may expand to. */
	expandedBytes: 2 * 1024 * 1024,
} as const;

export const ERRORS = {
	sourceTooLarge: "SVG source is larger than 64 KiB.",
	tooManyElements: "SVG has more than 5,000 elements.",
	expandedTooLarge: "SVG references expand to more than 2 MiB.",
	declarations: "SVG may not contain <!DOCTYPE or <!ENTITY.",
	invalidDocument: "SVG is not a valid SVG document.",
	missingDimensions: "SVG needs a viewBox or numeric width and height.",
	cyclicReference: "SVG contains a cyclic reference.",
	tooDeep: "SVG is nested too deeply.",
} as const;

/** UTF-8 byte length, without allocating the whole buffer twice. */
export function utf8Bytes(text: string): number {
	return new TextEncoder().encode(text).byteLength;
}

/** Reject an oversized source, or one carrying a document type or entity list. */
export function admitSourceText(source: string): void {
	if (utf8Bytes(source) > LIMITS.sourceBytes) throw new Error(ERRORS.sourceTooLarge);
	if (/<!(?:DOCTYPE|ENTITY)/i.test(source)) throw new Error(ERRORS.declarations);
}

export function admitElementCount(count: number): void {
	if (count > LIMITS.elements) throw new Error(ERRORS.tooManyElements);
}

export function admitExpandedBytes(bytes: number): void {
	if (bytes > LIMITS.expandedBytes) throw new Error(ERRORS.expandedTooLarge);
}
