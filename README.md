# AI Stack Native v6

A native macOS AI infrastructure control center.

## UI
- Overview
- Cursor Bridge
- Services / Proxies
- Providers
- Models
- Routing
- Diagnostics
- Activity
- Logs
- Settings
- Menu Bar quick control

## Architecture
- 9Router is treated as managed infrastructure/router, not as the only provider.
- Providers are configuration-driven and support OpenAI Compatible, Anthropic, Gemini, Local and Custom types.
- A model may be associated with multiple providers.
- Routing UI supports Priority, Round Robin, Lowest Latency, Lowest Cost, Failover and Smart strategies.
- Provider configuration is stored in `~/Library/Application Support/AI Stack/providers.json`.
- No personal API key is embedded in the app bundle.

## Runtime
- AI Stack manages 9Router on `127.0.0.1:20128`.
- The current local AgentRouter proxy is managed on `127.0.0.1:8318`.
- The Xingchi compatibility proxy is managed on `127.0.0.1:8320` and forwards
  OpenAI-compatible requests to `https://api.xingchiapi.com` without changing
  the request body or injecting a system prompt.
- Cursor Bridge uses Tailscale Funnel to expose 9Router as a stable public HTTPS URL for Cursor (localhost is blocked by Cursor cloud).
- **Cursor Pro (or higher) is required** to use custom/named models via BYOK (e.g. `my-combo`). Cursor Free only allows Auto and shows “Named models unavailable” otherwise.
- Auto-heal Funnel restores the public URL when Tailscale reconnects or Funnel drops, if the user previously Enabled Bridge.
- Auto-healing checks services periodically.
- Closing the main window leaves the menu-bar app alive.
- Quit AI Stack stops managed services (and resets Funnel).

## API Host (DevTunnel)
- `Overview → API Host` is an independent on/off service.
- When enabled, AI Gate runs a local API on `127.0.0.1:8330` and exposes it through
  Microsoft devtunnel (tunnel id `ai-gate-api-host`).
- Requires `devtunnel` and a one-time `devtunnel user login`.
- Microsoft devtunnel allows 10 tunnels per user. If the limit is full, delete an
  unused tunnel before enabling API Host.
- Every request needs `Authorization: Bearer <token>`; copy the token from the
  `API Host` menu. The token is stored in
  `~/Library/Application Support/AI Stack/api-host-token`.

Endpoints:
```text
GET    /v1/providers?q=

POST   /v1/providers/models
       {"provider":"<alias>","model":"<model-id>","name":"optional","type":"llm"}
DELETE /v1/providers/models?provider=<alias>&model=<model-id>

POST   /v1/combos/models
       {"combo":"my-combo","model":"<model-id>"}
DELETE /v1/combos/models?combo=my-combo&model=<model-id>
GET    /v1/combos/models?combo=my-combo
GET    /health
```

Google Apps Script client: `Assets/AIGateApi.gs` — copy into a new Apps Script
project, set `AI_GATE_BASE_URL` + `AI_GATE_API_TOKEN` in Script properties, then
use `findProvider`, `listProviders`, `addProviderModel`, `removeProviderModel`,
`addComboModel`, `removeComboModel`, `listComboModels`.

Update log/replay:
- `createUpdateLogSpreadsheet()` tạo Google Sheet log, hoặc
  `configureUpdateLog('<spreadsheet id hoặc url>')`.
- Các hàm thêm/xoá model tự ghi log vào sheet (kể cả lỗi).
- `listUpdates(limit)` xem log gần nhất.
- `replayUpdates({ onlyFailed, dryRun, startRow })` chạy lại update đã log.

## Build
Run `Install-AI-Stack.command` on macOS. The installer builds a fresh app and copies it to `/Applications`.

## Windows app
Bản Windows dùng Tauri 2 + React, nằm trong `windows/`.

```powershell
cd windows
npm install
npm run tauri:dev
npm run tauri:build
```

Hoặc dùng GitHub Actions: `.github/workflows/build-windows.yml` (Windows installer
được build trên `windows-latest`).


### Window lifecycle
AI Stack is a normal macOS application with a Dock icon and a main WindowGroup. Launching the app opens the main dashboard. Closing the window leaves the app running in the menu bar; use Quit AI Stack to stop managed services and exit completely.
