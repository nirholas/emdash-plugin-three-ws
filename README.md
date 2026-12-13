# three.ws 3D Embeds for EmDash

An [EmDash](https://emdashcms.com) plugin for embedding [three.ws](https://three.ws) 3D AI agents, GLB/glTF models and live Solana token scenes in your content.

- **Admin page** (`three.ws 3D`): choose an agent, a model or a token and get the embed link, an HTML snippet and a preview. Agent ids are checked against three.ws before you embed them.
- **MCP tools** for assistants connected to your site:
  - `three_ws_embed` returns the iframe link, the HTML and a ready Portable Text `iframe` block.
  - `three_ws_agent` looks up a public agent.

| Kind  | Input                                  | Frame source                                     |
| ----- | -------------------------------------- | ------------------------------------------------ |
| agent | agent UUID or three.ws agent link      | `https://three.ws/agent/<id>/embed`              |
| model | https link to a `.glb` / `.gltf`       | `https://three.ws/viewer?src=<url>`              |
| token | Solana mint, or pool address with `pair` | `https://three.ws/coin3d?mint=<mint>&embed=1`  |

All three sources allow cross-origin framing.

## Permissions

`network:request` to `three.ws` only. The plugin uses it to read public agent records and agent thumbnails. It stores nothing and adds nothing to public pages.

## Development

```bash
npm install
npm test           # validate, build, then run the tests in the sandbox host
npm run typecheck
npm run build
```

## Publishing

Publishing needs an Atmosphere (Bluesky) account. Use the account for your domain handle so the listing reads `@three.ws/three-ws`.

```bash
npx emdash-plugin login three.ws
npx emdash-plugin whoami          # copy the DID into "publisher" in emdash-plugin.jsonc
npm run publish
```

## License

Apache-2.0
