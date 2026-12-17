---
applyTo: '**'
---

# Mockoon clients and libraries

- Run commands from this repo's root; the active terminal may be elsewhere. Keep changes focused, reuse existing utilities and tests, and preserve unrelated work. Do not commit, push, tag, or deploy unless asked.
- Use fictional data and placeholders in fixtures and examples. Never include credentials, license keys, or customer data.
- `packages/app` contains the shared Angular renderer. Check both desktop and web for shared UI changes, and do not assume Electron APIs are available in the browser.
- Keep local and remote environments distinct. A remote sync outage or missing workspace access should not disable local desktop workflows.
- Locate the behavior in the renderer, `commons`, or `commons-server` before editing. Shared model and runtime changes may also affect the CLI, serverless library, and Pro.
- Preserve compatibility with existing cloud and Pro clients. Keep Pro-only authorization details behind the backend contract unless a client change is intentional.
- Follow existing UI patterns. Keep sidebar status messages short and avoid flashing warnings during brief reconnects.