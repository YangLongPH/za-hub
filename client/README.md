# za-hub client

Client Zalo tự build (Vite + React + TypeScript), UI/UX theo Zalo Web. Nói chuyện với hub qua `/api/*` và WebSocket `/ws`
(xem `../docs/ARCHITECTURE.md`).

```bash
nix shell nixpkgs#nodejs_22          # hoặc nix develop ở thư mục gốc
npm install
npm run dev                          # proxy /api, /ws → http://127.0.0.1:8787 (đổi bằng ZA_HUB_URL=...)
npm run dev:mock                     # chạy kèm mock hub (mock/server.mjs) để dev không cần hub thật
npm run build                        # tsc + vite build → dist/ (hub phục vụ tĩnh tại /)
```
