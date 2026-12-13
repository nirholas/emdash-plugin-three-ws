Put real-time 3D into your EmDash posts with three.ws.

**Three kinds of embed**

- **AI agent**: a three.ws agent with its rigged 3D avatar, chat and voice. Paste the agent's id or link.
- **3D model**: any GLB or glTF file on an https link, in an orbitable viewer with AR on supported phones.
- **Solana token in 3D**: a live scene for any token, with holders as a galaxy, a bonding-curve ring and a tape of real swaps. Paste the mint, or the pool address from a chart page.

**How it works**

Open **three.ws 3D** in the admin, choose what to embed, and press **Make embed**. You get a link to paste into EmDash's Embed (iframe) block, an HTML snippet for templates, and a preview. For agents, the page also checks the agent and shows its name, author, skills and thumbnail first.

**For AI agents working on your site**

The plugin adds two MCP tools to your site:

- `three_ws_embed` returns the iframe link, the HTML and a ready Portable Text iframe block.
- `three_ws_agent` looks up a public three.ws agent.

An assistant can add 3D to a draft without anyone copying links by hand.

**Privacy and access**

The plugin reads only public agent records from `three.ws`, and only when you ask it to. It stores nothing and adds nothing to your public pages until you insert an embed yourself.
