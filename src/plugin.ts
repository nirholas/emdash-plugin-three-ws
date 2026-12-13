import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { z } from "zod";

import { buildEmbed, parseAgentId, THREE_WS_ORIGIN, type EmbedKind, type EmbedResult } from "./embed";

/** Public fields of a three.ws agent. Everything else in the API record is dropped. */
export interface AgentSummary {
	id: string;
	name: string;
	description: string | null;
	author: string | null;
	thumbnailUrl: string | null;
	hasPublicAvatar: boolean;
	skills: string[];
	profileUrl: string;
}

type AgentLookup = { ok: true; agent: AgentSummary } | { ok: false; error: string };

const embedInput = z.object({
	kind: z.enum(["agent", "model", "token"]).describe("agent: a three.ws AI agent; model: any https GLB/glTF; token: a Solana token"),
	value: z
		.string()
		.min(1)
		.max(2048)
		.describe("Agent id or three.ws agent link; https link to a GLB/glTF; or Solana mint / pool address"),
	pair: z.boolean().optional().describe("token only: value is a pool (pair) address rather than a mint"),
	height: z.number().int().min(200).max(2000).optional().describe("Frame height in pixels"),
	title: z.string().max(200).optional().describe("Accessible title for the frame"),
});

const agentInput = z.object({
	id: z.string().min(1).max(512).describe("Agent id (UUID) or the agent's three.ws link"),
});

const adminInput = z.discriminatedUnion("type", [
	z.object({ type: z.literal("page_load"), page: z.string().optional() }),
	z.object({
		type: z.literal("block_action"),
		action_id: z.string(),
		block_id: z.string().optional(),
		value: z.unknown().optional(),
	}),
	z.object({
		type: z.literal("form_submit"),
		action_id: z.string(),
		block_id: z.string().optional(),
		values: z.record(z.string(), z.unknown()),
	}),
]);

function str(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function optionalString(value: unknown, max: number): string | null {
	return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function absoluteThreeWsUrl(value: unknown): string | null {
	if (typeof value !== "string" || !value) return null;
	try {
		const url = new URL(value, THREE_WS_ORIGIN);
		return url.protocol === "https:" && url.hostname === "three.ws" ? url.toString() : null;
	} catch {
		return null;
	}
}

export async function lookupAgent(ctx: PluginContext, idOrUrl: string): Promise<AgentLookup> {
	const id = parseAgentId(idOrUrl);
	if (!id) return { ok: false, error: "That is not a three.ws agent id. Paste the id (a UUID) or the agent's three.ws link." };
	if (!ctx.http) return { ok: false, error: "Network access is not available to this plugin." };

	let response: Response;
	try {
		response = await ctx.http.fetch(`${THREE_WS_ORIGIN}/api/agents/${id}`, {
			headers: { accept: "application/json" },
		});
	} catch (error) {
		ctx.log.warn("three.ws agent lookup failed", { error: error instanceof Error ? error.message : String(error) });
		return { ok: false, error: "Could not reach three.ws. Try again in a moment." };
	}
	if (response.status === 404) return { ok: false, error: "No three.ws agent has that id. The link may be old." };
	if (!response.ok) return { ok: false, error: `three.ws answered ${response.status}. Try again in a moment.` };

	let body: unknown;
	try {
		body = await response.json();
	} catch {
		return { ok: false, error: "three.ws sent a response this plugin could not read." };
	}
	const agent = (body as { agent?: Record<string, unknown> } | null)?.agent;
	if (!agent || typeof agent !== "object") return { ok: false, error: "three.ws sent a response this plugin could not read." };

	return {
		ok: true,
		agent: {
			id,
			name: optionalString(agent.name, 120) ?? "Unnamed agent",
			description: optionalString(agent.description, 500),
			author: optionalString(agent.author_name, 120),
			thumbnailUrl: absoluteThreeWsUrl(agent.avatar_thumbnail_url),
			hasPublicAvatar: typeof agent.avatar_model_url === "string" && agent.avatar_model_url.length > 0,
			skills: Array.isArray(agent.skills)
				? agent.skills.filter((s): s is string => typeof s === "string").slice(0, 50)
				: [],
			profileUrl: `${THREE_WS_ORIGIN}/agents/${id}`,
		},
	};
}

// ── Admin page (Block Kit) ──────────────────────────────────────────────────

const KIND_OPTIONS: Array<{ label: string; value: EmbedKind }> = [
	{ label: "AI agent (3D avatar with chat and voice)", value: "agent" },
	{ label: "3D model (any GLB or glTF link)", value: "model" },
	{ label: "Solana token in 3D (live market scene)", value: "token" },
];

function builderForm(values: Record<string, unknown> = {}) {
	const kind = (["agent", "model", "token"] as const).includes(values.kind as EmbedKind)
		? (values.kind as EmbedKind)
		: "agent";
	const height = typeof values.height === "number" ? values.height : undefined;
	return {
		type: "form",
		block_id: "builder",
		fields: [
			{ type: "select", action_id: "kind", label: "What to embed", options: KIND_OPTIONS, initial_value: kind },
			{
				type: "text_input",
				action_id: "agent",
				label: "Agent id or link",
				placeholder: "https://three.ws/agents/27a0f649-3b59-4552-bb0b-faf616ac448b",
				initial_value: str(values.agent),
				condition: { field: "kind", eq: "agent" },
			},
			{
				type: "text_input",
				action_id: "model",
				label: "Model link (https, .glb or .gltf)",
				placeholder: "https://example.com/models/chair.glb",
				initial_value: str(values.model),
				condition: { field: "kind", eq: "model" },
			},
			{
				type: "text_input",
				action_id: "token",
				label: "Token mint or pool address",
				placeholder: "FeMbDoX7R1Psc4GEcvJdsbNbZA3bfztcyDCatJVJpump",
				initial_value: str(values.token),
				condition: { field: "kind", eq: "token" },
			},
			{
				type: "toggle",
				action_id: "pair",
				label: "This is a pool (pair) address",
				description: "Turn on if you copied the address from a chart page such as DEXTools or DexScreener.",
				initial_value: values.pair === true,
				condition: { field: "kind", eq: "token" },
			},
			{
				type: "number_input",
				action_id: "height",
				label: "Height in pixels (optional)",
				min: 200,
				max: 2000,
				...(height !== undefined ? { initial_value: height } : {}),
			},
		],
		submit: { label: "Make embed", action_id: "build" },
	};
}

function introBlocks() {
	return [
		{ type: "header", text: "three.ws 3D embeds" },
		{
			type: "section",
			text: "Put a 3D AI agent, a 3D model or a live Solana token scene into any post. Make the embed here, then add an Embed (iframe) block in the editor and paste the link.",
		},
	];
}

function resultBlocks(result: EmbedResult, agent?: AgentLookup) {
	const blocks: unknown[] = [{ type: "divider" }];

	if (agent?.ok) {
		const a = agent.agent;
		const facts = [
			{ label: "Agent", value: a.name },
			...(a.author ? [{ label: "By", value: a.author }] : []),
			...(a.skills.length ? [{ label: "Skills", value: a.skills.slice(0, 8).join(", ") }] : []),
		];
		if (a.thumbnailUrl) blocks.push({ type: "image", url: a.thumbnailUrl, alt: `${a.name} avatar`, title: a.name });
		blocks.push({ type: "fields", fields: facts });
		if (a.description) blocks.push({ type: "context", text: a.description });
		if (!a.hasPublicAvatar) {
			blocks.push({
				type: "banner",
				variant: "alert",
				title: "This agent's avatar is private",
				description: "The embed shows the agent, but visitors will not see its 3D body until the owner makes the avatar public.",
			});
		}
	} else if (agent && !agent.ok) {
		blocks.push({ type: "banner", variant: "alert", title: "Could not check the agent", description: agent.error });
	}

	blocks.push(
		{ type: "header", text: "1. Paste this link into an Embed block" },
		{ type: "code", language: "bash", code: result.src },
		{ type: "header", text: "2. Or use the HTML in a template" },
		{ type: "code", language: "tsx", code: result.html },
		{
			type: "actions",
			elements: [
				{ type: "link", label: "Preview on three.ws", target: { kind: "external", url: result.src }, appearance: "primary" },
				{ type: "link", label: "Open full page", target: { kind: "external", url: result.pageUrl }, appearance: "secondary" },
			],
		},
		{
			type: "context",
			text: "The frame stays small on the page: it loads lazily and pauses rendering while it is off screen.",
		},
	);
	return blocks;
}

async function handleAdmin(input: unknown, ctx: PluginContext) {
	const parsed = adminInput.safeParse(input);
	if (!parsed.success || parsed.data.type !== "form_submit" || parsed.data.action_id !== "build") {
		return { blocks: [...introBlocks(), builderForm()] };
	}

	const values = parsed.data.values;
	const kind = (["agent", "model", "token"] as const).includes(values.kind as EmbedKind)
		? (values.kind as EmbedKind)
		: "agent";
	const height = typeof values.height === "number" ? values.height : undefined;
	const result = buildEmbed({ kind, value: str(values[kind]), pair: values.pair === true, height });

	if (!result.ok) {
		return {
			blocks: [
				...introBlocks(),
				{ type: "banner", variant: "error", title: "Check the input", description: result.error },
				builderForm(values),
			],
			toast: { message: result.error, type: "error" },
		};
	}

	const agent = kind === "agent" ? await lookupAgent(ctx, str(values.agent)) : undefined;
	return {
		blocks: [...introBlocks(), builderForm(values), ...resultBlocks(result, agent)],
		toast: { message: "Embed ready", type: "success" },
	};
}

// ── Plugin ──────────────────────────────────────────────────────────────────

const plugin: SandboxedPlugin = {
	routes: {
		admin: {
			handler: async (routeCtx, ctx) => handleAdmin(routeCtx.input, ctx),
		},
		embed: {
			permission: "content:edit_own_drafts",
			methods: ["POST"],
			request: { body: "json" },
			handler: async (routeCtx) => {
				const parsed = embedInput.safeParse(routeCtx.input);
				if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") };
				return buildEmbed(parsed.data);
			},
		},
		agent: {
			permission: "content:edit_own_drafts",
			methods: ["POST"],
			request: { body: "json" },
			handler: async (routeCtx, ctx) => {
				const parsed = agentInput.safeParse(routeCtx.input);
				if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") };
				const lookup = await lookupAgent(ctx, parsed.data.id);
				if (!lookup.ok) return lookup;
				const embed = buildEmbed({ kind: "agent", value: lookup.agent.id });
				return { ok: true, agent: lookup.agent, embed };
			},
		},
	},
	mcp: {
		tools: {
			three_ws_embed: {
				description:
					"Make a three.ws 3D embed for a post: a 3D AI agent, any GLB/glTF model, or a live Solana token scene. Returns the iframe URL, an HTML snippet and a ready Portable Text iframe block to insert into content.",
				route: "embed",
				input: embedInput,
			},
			three_ws_agent: {
				description:
					"Look up a public three.ws AI agent by id or link: its name, author, description, skills and avatar thumbnail, plus a ready embed for it.",
				route: "agent",
				input: agentInput,
			},
		},
	},
};

export default plugin;
