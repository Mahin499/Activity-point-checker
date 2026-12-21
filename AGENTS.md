<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- APPWRITE:START -->
## Appwrite backend

This project uses [Appwrite](https://appwrite.io) for authentication (email/password + optional Google OAuth2), TablesDB storage (`pointup` database), and private file storage (`certificates` bucket).

- **Database & Storage:** `pointup` TablesDB database and private `certificates` bucket
- **MCP:** `https://mcp.appwrite.io`
- **SDKs:** `appwrite` (client) and `node-appwrite` (server)
- **Credentials & Config:** `.env.local` (gitignored) stores `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, and server-only `APPWRITE_API_KEY`; `appwrite.config.json` (gitignored) configures the local CLI. Never hardcode or commit project IDs or keys.
<!-- APPWRITE:END -->
