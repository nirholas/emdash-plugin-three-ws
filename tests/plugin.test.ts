import { afterEach, describe, expect, it } from "vitest";

import {
	createPluginRuntimeTestHost,
	createPluginTestHost,
	type PluginRuntimeTestHost,
	type PluginTestHost,
} from "@emdash-cms/plugin-test";

import { buildEmbed, parseAgentId, parseModelUrl, parseSolanaAddress } from "../src/embed";

const AGENT_ID = "27a0f649-3b59-4552-bb0b-faf616ac448b";
const MINT = "FeMbDoX7R1Psc4GEcvJdsbNbZA3bfztcyDCatJVJpump";
const PAIR = "CnK82s8exdsK9nwqQ55kd9wcxoA22NwTchZJCBdu8LDa";

const AGENT_RECORD = {
	agent: {
		id: AGENT_ID,
		name: "AxisXV",
		description: "Evidence-first Signal Cards.",
		author_name: "AxisXV",
		avatar_visibility: "public",
		avatar_model_url: "https://three.ws/cdn/u/x/model.glb",
		avatar_thumbnail_url: "https://three.ws/cdn/thumb/592f3cb6.webp",
		skills: ["greet", "present-model"],
		meta: { brain: { instructions: "PRIVATE SYSTEM PROMPT" } },
		skill_prices: { greet: { amount: "1" } },
	},
};

describe("embed builder", () => {
	it("parses agent ids from bare ids and three.ws links only", () => {
		expect(parseAgentId(AGENT_ID)).toBe(AGENT_ID);
		expect(parseAgentId(` ${AGENT_ID.toUpperCase()} `)).toBe(AGENT_ID);
		expect(parseAgentId(`https://three.ws/agents/${AGENT_ID}`)).toBe(AGENT_ID);
		expect(parseAgentId(`https://three.ws/agent/${AGENT_ID}/embed`)).toBe(AGENT_ID);
		expect(parseAgentId(`https://evil.example/agents/${AGENT_ID}`)).toBeNull();
		expect(parseAgentId(`x${AGENT_ID}`)).toBeNull();
		expect(parseAgentId("not-an-id")).toBeNull();
	});

	it("accepts only https model links", () => {
		expect(parseModelUrl("https://example.com/a.glb")).toBe("https://example.com/a.glb");
		expect(parseModelUrl("http://example.com/a.glb")).toBeNull();
		expect(parseModelUrl("javascript:alert(1)")).toBeNull();
		expect(parseModelUrl("https://user:pw@example.com/a.glb")).toBeNull();
		expect(parseModelUrl("nope")).toBeNull();
	});

	it("validates Solana addresses", () => {
		expect(parseSolanaAddress(MINT)).toBe(MINT);
		expect(parseSolanaAddress("0OIl" + MINT.slice(4))).toBeNull();
		expect(parseSolanaAddress("short")).toBeNull();
	});

	it("builds a framable agent embed", () => {
		const result = buildEmbed({ kind: "agent", value: `https://three.ws/agents/${AGENT_ID}` });
		expect(result).toMatchObject({
			ok: true,
			src: `https://three.ws/agent/${AGENT_ID}/embed`,
			pageUrl: `https://three.ws/agents/${AGENT_ID}`,
			block: { _type: "iframe", width: 400, height: 500, allowFullscreen: true },
		});
	});

	it("encodes model links into the viewer URL", () => {
		const result = buildEmbed({ kind: "model", value: "https://example.com/m.glb?x=1&y=2" });
		expect(result.ok && result.src).toBe("https://three.ws/viewer?src=https%3A%2F%2Fexample.com%2Fm.glb%3Fx%3D1%26y%3D2");
	});

	it("builds token embeds by mint or by pair", () => {
		const byMint = buildEmbed({ kind: "token", value: MINT });
		const byPair = buildEmbed({ kind: "token", value: PAIR, pair: true });
		expect(byMint.ok && byMint.src).toBe(`https://three.ws/coin3d?mint=${MINT}&embed=1`);
		expect(byPair.ok && byPair.src).toBe(`https://three.ws/coin3d?pair=${PAIR}&embed=1`);
	});

	it("clamps height and escapes the HTML title", () => {
		const result = buildEmbed({ kind: "token", value: MINT, height: 99999, title: `"><script>x</script>` });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.block.height).toBe(2000);
		expect(result.html).not.toContain("<script>");
		expect(result.html).toContain("&quot;&gt;&lt;script&gt;");
	});

	it("explains bad input instead of throwing", () => {
		expect(buildEmbed({ kind: "model", value: "ftp://x/y.glb" })).toMatchObject({ ok: false });
		expect(buildEmbed({ kind: "agent", value: "hello" })).toMatchObject({ ok: false });
	});
});

describe("sandboxed routes", () => {
	let host: PluginTestHost | undefined;
	afterEach(async () => {
		await host?.dispose();
		host = undefined;
	});

	it("embed route returns an iframe block through the sandbox", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("embed", { kind: "token", value: MINT });
		expect(result).toMatchObject({ ok: true, block: { _type: "iframe", src: `https://three.ws/coin3d?mint=${MINT}&embed=1` } });
	});

	it("embed route rejects invalid input", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("embed", { kind: "video", value: "x" });
		expect(result).toMatchObject({ ok: false });
	});
});

describe("runtime host", () => {
	let host: PluginRuntimeTestHost | undefined;
	afterEach(async () => {
		await host?.dispose();
		host = undefined;
	});

	it("declares the MCP tools", async () => {
		host = await createPluginRuntimeTestHost();
		const names = (host.manifest.mcp?.tools ?? []).map((t: { name: string }) => t.name).sort();
		expect(names).toEqual(["three_ws_agent", "three_ws_embed"]);
	});

	it("agent route returns public fields only", async () => {
		host = await createPluginRuntimeTestHost();
		await host.http.respond(`https://three.ws/api/agents/${AGENT_ID}`, Response.json(AGENT_RECORD));
		const result = (await host.transport.invokeRoute("agent", { id: AGENT_ID })) as Record<string, unknown>;
		expect(result).toMatchObject({
			ok: true,
			agent: { id: AGENT_ID, name: "AxisXV", hasPublicAvatar: true, skills: ["greet", "present-model"] },
			embed: { ok: true, src: `https://three.ws/agent/${AGENT_ID}/embed` },
		});
		expect(JSON.stringify(result)).not.toContain("PRIVATE SYSTEM PROMPT");
		expect(JSON.stringify(result)).not.toContain("skill_prices");
	});

	it("agent route reports a missing agent", async () => {
		host = await createPluginRuntimeTestHost();
		await host.http.respond(`https://three.ws/api/agents/${AGENT_ID}`, new Response("{}", { status: 404 }));
		const result = await host.transport.invokeRoute("agent", { id: AGENT_ID });
		expect(result).toMatchObject({ ok: false, error: expect.stringContaining("No three.ws agent") });
	});

	it("admin page loads the builder form", async () => {
		host = await createPluginRuntimeTestHost();
		const page = await host.admin.loadPage("/embeds");
		const types = page.blocks.map((b: { type: string }) => b.type);
		expect(types).toEqual(["header", "section", "form"]);
	});

	it("admin submit builds a model embed without network", async () => {
		host = await createPluginRuntimeTestHost();
		const page = await host.admin.submit("/embeds", "build", { kind: "model", model: "https://example.com/m.glb" });
		const code = page.blocks.flatMap((b) => (b.type === "code" ? [b.code] : []));
		expect(code[0]).toBe("https://three.ws/viewer?src=https%3A%2F%2Fexample.com%2Fm.glb");
		expect(host.http.requests()).toHaveLength(0);
	});

	it("admin submit checks the agent and shows its card", async () => {
		host = await createPluginRuntimeTestHost();
		await host.http.respond(`https://three.ws/api/agents/${AGENT_ID}`, Response.json(AGENT_RECORD));
		const page = await host.admin.submit("/embeds", "build", { kind: "agent", agent: `https://three.ws/agents/${AGENT_ID}` });
		const json = JSON.stringify(page.blocks);
		expect(json).toContain("AxisXV");
		expect(json).toContain(`https://three.ws/agent/${AGENT_ID}/embed`);
		expect(page.blocks.some((b: { type: string }) => b.type === "image")).toBe(true);
	});

	it("admin submit shows an error banner for bad input", async () => {
		host = await createPluginRuntimeTestHost();
		const page = await host.admin.submit("/embeds", "build", { kind: "token", token: "not-an-address" });
		expect(page.blocks.some((b: { type: string; variant?: string }) => b.type === "banner" && b.variant === "error")).toBe(true);
	});
});
