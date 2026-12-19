# Launch Desk

Launch Desk is a founder-authenticated campaign and launch-planning workspace inside Founder Control Room. It turns a bounded brief into a campaign concept, three copy directions, launch tasks, a risk register, owner checklist, follow-up questions and an optional generated visual.

## Architecture

- **Browser:** serves the static page at `/control-room/launch-desk.html`, collects the brief, and consumes server-sent events from `POST /launch-desk/generate`.
- **Server:** authenticates with the existing FCR founder session, validates bounded inputs, calls OpenAI from the server process, validates the structured output, and optionally calls the Images API. The browser never receives `OPENAI_API_KEY`.
- **OpenAI text:** Responses API with strict JSON Schema output and streaming. Default model: `gpt-6.2-sol`.
- **OpenAI image:** Images API. Default image model: `gpt-image-2.6-flare`.
- **Safety boundary:** outputs are drafts. This route cannot publish, schedule, send messages, spend money, or contact an audience. Existing FCR publication approvals remain separate.

The current FCR campaign planner remains the existing review-only source package; Launch Desk is a separate founder-facing generation surface and does not change the planner's contract.

## Local setup

1. Use Node.js 20 or newer.
2. Install the repository dependencies: `npm ci`.
3. Create a local environment file for the Node server (do not commit it):
   ```dotenv
   OPENAI_API_KEY=your_server_side_key
   LAUNCH_DESK_MODEL=gpt-6.2-sol
   LAUNCH_DESK_IMAGE_MODEL=gpt-image-2.6-flare
   ```
4. Start the FCR server: `npm run dev`.
5. Sign in to the founder workspace, then open `/control-room/launch-desk.html`.

The OpenAI key must stay in the server environment. Never add it to a `VITE_*` variable, browser JavaScript, HTML, a public config file, or a committed `.env`.

## Cloudflare deployment

FCR's canonical backend is the Cloudflare Worker. `OPENAI_API_KEY` is passed from the provider-held Worker secret binding into the server route through the typed `ControlRoomWorkerEnv` and `CreateServerOptions` boundary; it is never serialized to the browser. The existing required-secret registry already names this binding. Do not put its value in Wrangler vars, GitHub source, screenshots, logs, or chat. The Node-only local environment file is not a substitute for Cloudflare secret readback.

`LAUNCH_DESK_MODEL` and `LAUNCH_DESK_IMAGE_MODEL` are optional runtime overrides. Defaults are deliberately conservative: `gpt-6.2-sol` for the campaign and `gpt-image-2.6-flare` for quick creative iteration. Organization verification or model access may be required for image generation. If image generation fails, the text package remains available.

## Configuration points

- Change the text model in `LAUNCH_DESK_MODEL`; keep the Responses API request shape.
- Change the image model in `LAUNCH_DESK_IMAGE_MODEL`; current defaults are documented in OpenAI's model and image guides.
- Change the strategy and truth constraints in `systemPrompt()` in `src/http/routes/launchDesk.ts`.
- Change required output fields in `OUTPUT_SCHEMA`; update `assertOutput()` and the UI renderer together.
- Change visual styling in `public/control-room/launch-desk.css`.

## Validation plan

Run the real browser/provider proof after starting the local FCR server with a server-side key and a signed-in founder Playwright storage state:

```bash
BASE_URL=http://127.0.0.1:8787 FCR_PLAYWRIGHT_STORAGE_STATE=/absolute/path/to/founder-storage-state.json npm run verify:launch-desk
```

The proof expects a real Responses API stream (including a local tool-progress event and model text deltas) and a real image-generation result. It writes desktop/mobile screenshots under `test-results/launch-desk`. Do not commit the storage-state file or API key.

- Unit/integration: malformed briefs return 400; missing server key returns 503 without contacting OpenAI; non-founder requests are rejected by the existing auth middleware.
- Provider: a real streamed POST must emit a `tool` event, one or more model `delta` events, a `package` event, and `done`. Verify the exact response is valid against the schema.
- Image: with image generation enabled, confirm an `image` event and rendered image; separately test image-model permission or provider failure and confirm the text package remains intact.
- Browser: Playwright desktop and mobile checks cover sign-in, empty state, validation, loading, streamed progress, copy variants, risks, owner checklist, image success/failure, and no publication controls.
- Security: verify the browser bundle and network responses never contain the standard API key; test rate limiting, same-origin mutation checks and founder authentication.
- Deployment: verify the exact deployed Worker SHA, server-side secret-name readback, one authenticated real model call, and one generated image before calling the feature live.

## Current limitations

This first slice does not persist campaign history, connect to social accounts, publish, schedule, or perform external outreach. It uses the repository's existing Responses API and server-side fetch conventions; it does not introduce a second agent runtime or change the existing Chief/PromptOS peer contracts. The requested Realtime voice workspace is a separate product surface and is not included in this campaign studio slice.

## OpenAI documentation

- [Model catalog](https://developers.openai.com/api/docs/models)
- [Image generation](https://developers.openai.com/api/docs/guides/image-generation)
- [Image prompting](https://developers.openai.com/api/docs/guides/image-prompting?model=gpt-image-2.6)
- [Responses API reference](https://developers.openai.com/api/reference/resources/responses/methods/create)

The repository's installed skill catalog did not expose a dedicated OpenAI Docs or Frontend skill in this execution environment. API choices were checked against the official OpenAI documentation above; UI styling follows the existing FCR static frontend conventions.
