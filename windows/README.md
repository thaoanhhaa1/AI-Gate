# AI Gate for Windows

Bản Windows của AI Gate, viết bằng **Tauri 2 + React + TypeScript**.

## Chức năng MVP

- Dashboard trạng thái 9Router / AgentRouter Proxy / Xingchi Proxy.
- Start / Stop / Restart từng service hoặc tất cả.
- API Host local `:8330` + Microsoft devtunnel.
- Copy public endpoint / API token.
- Logs realtime từ file log của từng service.
- Settings cho đường dẫn executable, args, port, devtunnel ID và Python.

## Yêu cầu trên máy Windows

- Windows 10/11.
- [Node.js 20+](https://nodejs.org/) và npm.
- [Rust](https://rustup.rs/) (MSVC toolchain) + Visual Studio Build Tools.
- [Python 3](https://www.python.org/) cho API Host.
- [Microsoft devtunnel](https://learn.microsoft.com/azure/developer/dev-tunnels/get-started)
  và đã chạy:
  ```powershell
  devtunnel user login
  ```
- 9Router:
  ```powershell
  npx -y 9router
  ```
  hoặc cài global:
  ```powershell
  npm i -g 9router
  ```
- `agentrouter-proxy.exe` / `xingchi` proxy: trỏ đường dẫn trong Settings.

## Dev

```powershell
cd windows
npm install
npm run tauri:dev
```

## Build installer

```powershell
cd windows
npm install
npm run tauri:build
```

Output:

```text
src-tauri/target/release/bundle/nsis/*.exe
```

## Build bằng GitHub Actions

Workflow: `.github/workflows/build-windows.yml`

Chạy `workflow_dispatch` hoặc push thay đổi trong `windows/`. Artifact build
Windows sẽ được upload trong tab Actions.

## Cấu hình

File cấu hình:

```text
%APPDATA%\AI Gate\windows-config.json
```

Log:

```text
%LOCALAPPDATA%\AI Gate\logs
```

API Host token:

```text
%APPDATA%\AI Gate\api-host-token
```

## API Host

API Host dùng `api_host.py` đóng gói sẵn trong app. Khi bật:

1. Chạy Python local tại `127.0.0.1:8330`.
2. Tạo / host devtunnel `ai-gate-api-host`.
3. Public URL ổn định cho tới khi tunnel bị xoá hoặc hết hạn.

Devtunnel giới hạn **10 tunnel / user**. Nếu đã đủ, xoá bớt một tunnel rồi bật lại.

## Ghi chú

- Bản Windows không bao gồm Cursor Bridge/Tailscale và apply Cursor/Codex của bản macOS.
- Proxy binary và 9Router cần được cài/đặt đúng đường dẫn trong Settings.
- Xingchi cần proxy `.exe` tương thích Windows; nếu proxy cần biến môi trường,
  tạo file `.bat` wrapper rồi trỏ `program` vào wrapper đó.
- Không hard-code token; token được tạo local trong `%APPDATA%\AI Gate`.
