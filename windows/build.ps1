$ErrorActionPreference = "Stop"

Write-Host "AI Gate Windows build" -ForegroundColor Cyan
npm install
npm run tauri:build

Write-Host ""
Write-Host "Build xong. Xem output trong src-tauri\target\release\bundle" -ForegroundColor Green
