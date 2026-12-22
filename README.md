# za-hub

Zalo client tự build: 1 máy luôn bật giữ phiên Zalo (hub), nhiều máy mở client dùng chung như 1 máy.
UI/UX theo Zalo Web. Kiến trúc, API, model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
Zalo ──WS 1 kết nối──> server/ (Node 22 + SQLite) ──REST /api + WS /ws──> client/ (React) trên từng máy
```

## Vì sao cần hub

- Zalo chỉ cho 1 kết nối nhận tin (WebSocket) cho slot Zalo Web; mở thêm nơi khác là bị đá.
- Hub giữ kết nối duy nhất, lưu tin vào SQLite, phát lại cho mọi client; client gửi tin/đọc/ghim... qua hub.
- Đọc ở máy nào thì máy kia cũng hết unread; nháp đồng bộ; thông báo chỉ bật ở máy đang dùng.

## Chạy

```bash
nix develop            # node 22
npm install
npm run build          # build client/ → client/dist (server phục vụ tại /)
ZA_HUB_HOST=0.0.0.0 npm run server   # lần đầu: quét data/qr.png bằng app Zalo trên điện thoại
```

- `ZA_HUB_HOST` (mặc định `127.0.0.1`): đặt `0.0.0.0` hoặc IP Tailscale khi firewall chỉ tin cậy `tailscale0`.
- `ZA_HUB_PORT` (8787), `ZA_HUB_DATA` (thư mục `data/`).
- Máy khác mở `http://<IP Tailscale máy hub>:8787`.
- Dev client: `npm run dev` (Vite proxy `/api`, `/ws` về 8787).

## Phiên đăng nhập (`data/credentials.json`, 0600)

- Gồm `imei` (uuid + md5 User-Agent), `userAgent`, cookie zalo.me (`zpw_sek` là phiên chính). Không có mật khẩu.
- Khởi động lại dùng lại file này, không quét QR. Hết hiệu lực khi đăng xuất phiên "Zalo Web" trên điện thoại → xoá file, quét lại.
- Mở `chat.zalo.me` ở trình duyệt khác sẽ đá hub (hub tự kết nối lại sau 10 giây).

## Dữ liệu

- `data/hub.db`: tin nhắn, hội thoại, danh bạ, nhóm, reaction, sticker đã dùng.
- `data/media/`: cache ảnh/file tải qua `/api/media?url=` (CDN Zalo cần cookie phiên).
- Lịch sử 1-1 và nhóm cũ: Zalo không có API tải lại → chỉ có tin từ lúc hub chạy, cộng thêm `POST /api/sync`
  (tính năng "Đồng bộ tin nhắn" từ điện thoại, cần xác nhận trên điện thoại).

## Rủi ro

- API không chính thức (zca-js) → có thể bị khoá tài khoản.
- Chat E2EE không đọc được qua web.
