/**
 * Builds three.ws embed URLs. Pure functions: no network, no plugin context.
 *
 * Each kind maps to a three.ws page that allows cross-origin framing
 * (`Content-Security-Policy: frame-ancestors *`):
 *
 * - agent: https://three.ws/agent/<uuid>/embed       3D agent with chat and voice
 * - model: https://three.ws/viewer?src=<https glb>    model viewer, no agent
 * - token: https://three.ws/coin3d?mint=<mint>&embed=1  live Solana token scene
 *          (or ?pair=<pool address>, resolved to the token by three.ws)
 */

export const THREE_WS_ORIGIN = "https://three.ws";

export type EmbedKind = "agent" | "model" | "token";

export interface EmbedRequest {
	kind: EmbedKind;
	/** Agent id or agent URL, GLB URL, or Solana mint / pair address. */
	value: string;
	/** For kind "token": treat value as a pool (pair) address instead of a mint. */
	pair?: boolean;
	/** Frame height in pixels. Defaults per kind. */
	height?: number;
	/** Accessible frame title. Defaults per kind. */
	title?: string;
}

/** Same shape as EmDash core's Portable Text `iframe` block, minus `_key`. */
export interface IframeBlock {
	_type: "iframe";
	src: string;
	title: string;
	width: number;
	height: number;
	allow?: string;
	allowFullscreen?: boolean;
}

export interface EmbedResult {
	ok: true;
	kind: EmbedKind;
	/** Paste this into an Embed (iframe) block in the EmDash editor. */
	src: string;
	/** Full <iframe> snippet for templates and raw HTML fields. */
	html: string;
	/** Ready-made Portable Text iframe block. */
	block: IframeBlock;
	/** The full page on three.ws for the same subject. */
	pageUrl: string;
}

export interface EmbedError {
	ok: false;
	error: string;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const DEFAULTS: Record<EmbedKind, { width: number; height: number; title: string; allow?: string }> = {
	agent: {
		width: 400,
		height: 500,
		title: "3D AI agent by three.ws",
		allow: "camera; microphone; xr-spatial-tracking; fullscreen",
	},
	model: { width: 800, height: 500, title: "3D model by three.ws", allow: "xr-spatial-tracking; fullscreen" },
	token: { width: 420, height: 560, title: "Token in 3D by three.ws" },
};

const MIN_HEIGHT = 200;
const MAX_HEIGHT = 2000;

/** Pull an agent UUID out of a bare id or any three.ws agent URL. */
export function parseAgentId(value: string): string | null {
	const trimmed = value.trim();
	const match = UUID_RE.exec(trimmed);
	if (!match) return null;
	// A full URL must be on three.ws; a bare id must be only the id.
	if (/^https?:\/\//i.test(trimmed)) {
		let url: URL;
		try {
			url = new URL(trimmed);
		} catch {
			return null;
		}
		if (url.hostname !== "three.ws" && url.hostname !== "www.three.ws") return null;
	} else if (trimmed !== match[0]) {
		return null;
	}
	return match[0].toLowerCase();
}

/** Accept only absolute https URLs for models. */
export function parseModelUrl(value: string): string | null {
	let url: URL;
	try {
		url = new URL(value.trim());
	} catch {
		return null;
	}
	if (url.protocol !== "https:") return null;
	if (url.username || url.password) return null;
	return url.toString();
}

export function parseSolanaAddress(value: string): string | null {
	const trimmed = value.trim();
	return SOLANA_ADDRESS_RE.test(trimmed) ? trimmed : null;
}

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function clampHeight(height: number | undefined, fallback: number): number {
	if (height === undefined || !Number.isFinite(height)) return fallback;
	return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(height)));
}

export function buildEmbed(request: EmbedRequest): EmbedResult | EmbedError {
	const defaults = DEFAULTS[request.kind];
	if (!defaults) return { ok: false, error: `Unknown embed kind "${String(request.kind)}".` };

	let src: string;
	let pageUrl: string;

	switch (request.kind) {
		case "agent": {
			const id = parseAgentId(request.value);
			if (!id) {
				return {
					ok: false,
					error: "That is not a three.ws agent id. Paste the id (a UUID) or the agent's three.ws link.",
				};
			}
			src = `${THREE_WS_ORIGIN}/agent/${id}/embed`;
			pageUrl = `${THREE_WS_ORIGIN}/agents/${id}`;
			break;
		}
		case "model": {
			const model = parseModelUrl(request.value);
			if (!model) return { ok: false, error: "The model must be an https:// link to a .glb or .gltf file." };
			src = `${THREE_WS_ORIGIN}/viewer?src=${encodeURIComponent(model)}`;
			pageUrl = src;
			break;
		}
		case "token": {
			const address = parseSolanaAddress(request.value);
			if (!address) {
				return { ok: false, error: "That is not a Solana address. Paste the token mint or the pool (pair) address." };
			}
			const param = request.pair ? "pair" : "mint";
			src = `${THREE_WS_ORIGIN}/coin3d?${param}=${address}&embed=1`;
			pageUrl = `${THREE_WS_ORIGIN}/coin3d?${param}=${address}`;
			break;
		}
	}

	const height = clampHeight(request.height, defaults.height);
	const title = request.title?.trim().slice(0, 200) || defaults.title;
	const block: IframeBlock = {
		_type: "iframe",
		src,
		title,
		width: defaults.width,
		height,
		...(defaults.allow ? { allow: defaults.allow } : {}),
		allowFullscreen: true,
	};

	const html =
		`<iframe src="${escapeAttr(src)}" width="100%" height="${height}" ` +
		`style="border:0" loading="lazy" ` +
		(defaults.allow ? `allow="${escapeAttr(defaults.allow)}" ` : "") +
		`allowfullscreen title="${escapeAttr(title)}"></iframe>`;

	return { ok: true, kind: request.kind, src, html, block, pageUrl };
}
