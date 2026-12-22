# za-hub

Mục tiêu: dùng Zalo đồng thời trên 2 PC (NixOS) như 1 máy, không phải login qua lại, trong khi MacBook vẫn giữ Zalo PC.

## Vì sao phải có hub

- Zalo cho mỗi tài khoản 1 slot **Zalo Web** + 1 slot **Zalo PC** (+ điện thoại).
- Slot Web chỉ cho **1 WebSocket nhận tin** sống: mở tab thứ 2 → server gửi cmd 3000 `DuplicateConnection`, tab cũ bị đá.
- Gửi tin / danh bạ / upload là HTTPS stateless theo cookie + `zpw_enk`, gọi từ đâu cũng được.

→ 1 máy luôn bật giữ WS duy nhất (hub), giải mã, lưu, fan-out cho nhiều client trong tailnet; client gửi tin qua hub.

```
Zalo server ──WS (1 kết nối)──> za-hub ──WS/REST (tailscale serve)──> PC 1, PC 2, ...
             <──HTTPS gửi tin──┘
```

## Chạy PoC

```bash
nix develop          # node 22
npm install
npm start            # lần đầu: quét data/qr.png bằng app Zalo trên điện thoại
tailscale serve --bg 8787   # chỉ mở trong tailnet
```

Mở `https://<máy-hub>.<tailnet>.ts.net/` trên 2 máy → cùng thấy tin realtime, gửi được từ cả 2.
Credential lưu `data/credentials.json` (0600, gitignore). Đăng xuất Zalo Web ở trình duyệt khác trước khi chạy, mở `chat.zalo.me` ở đâu cũng sẽ đá hub.

## Cần kiểm chứng

1. Hub (slot Web) chạy song song Zalo PC trên Mac, không bên nào bị đá.
2. Tin tự gửi từ điện thoại/Mac có về hub (`selfListen`) → hiện trên cả 2 PC.
3. Đọc ở 1 máy → `/seen` → máy kia + điện thoại hết unread.
4. Hub chạy vài ngày không bị Zalo logout / khoá.

## Hướng UI

- **A. Matrix**: conduwuit + appservice (zca-js) → Element/Cinny lo sẵn multi-device, unread, notification, history. Phải viết phần map Zalo ↔ Matrix.
- **B. Zalo Web gốc**: extension override `window.WebSocket` của chat.zalo.me trỏ về hub, relay nguyên frame. Giữ UI quen, nhưng giòn.
- **C. Dùng luôn Deplao** (xem dưới): có sẵn mô hình Boss ↔ Employee qua LAN/Internet, sync 2 chiều realtime — thử trước khi tự viết.

## Project tương tự trên GitHub

Thư viện / hub:
- [RFS-ADRENO/zca-js](https://github.com/RFS-ADRENO/zca-js) — API Zalo cá nhân (giả lập Zalo Web), nền của mọi project dưới.
- [babyvibe/deplao-builder](https://github.com/babyvibe/deplao-builder) — app Electron đa kênh trên zca-js; **Boss ↔ Employee workspace qua LAN/Internet, realtime sync**, sync tin cũ từ điện thoại, có AppImage/.deb Linux. PolyForm Shield (dùng cá nhân OK). Gần mục tiêu nhất.
- [darkamenosa/openzca](https://github.com/darkamenosa/openzca) — CLI zca-js: login QR, `listen --keep-alive`, webhook, SQLite.
- [kud3n013/mautrix-zalo](https://github.com/kud3n013/mautrix-zalo) — bridge Matrix, nhưng dùng slot Zalo PC (đá Mac) và chỉ chạy với Beeper hungryserv.
- [ElectroHeavenVN/Zalo-F12](https://github.com/ElectroHeavenVN/Zalo-F12) — script DevTools patch Zalo Web/PC, tham khảo cho hướng B.
- [JustKemForFun/ZaloDataExtractor](https://github.com/JustKemForFun/ZaloDataExtractor) — extension lấy IMEI/cookie/UA từ Zalo Web.

Zalo PC trên Linux (repack app.asar từ bản macOS — dùng slot PC, không phải Web):
- [ducseul/zalo-linux-unofficial](https://github.com/ducseul/zalo-linux-unofficial)
- [thotam/zalo-linux](https://github.com/thotam/zalo-linux) — DMG → .deb, có build harness.
- [hieusats/zalo-linux](https://github.com/hieusats/zalo-linux), [ruskicoder/zalo-linux](https://github.com/ruskicoder/zalo-linux), [dungnd90tn/Zalo-For-Linux](https://github.com/dungnd90tn/Zalo-For-Linux)

## Rủi ro

- API không chính thức → có thể bị khoá tài khoản.
- Hub cần máy luôn bật.
- Chat E2EE không đọc được qua web.
