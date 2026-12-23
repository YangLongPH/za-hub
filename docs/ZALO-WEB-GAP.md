# Đối chiếu tính năng Zalo Web ↔ za-hub

Nguồn: bundle Zalo Web `https://zalo-chat-static.zadn.vn/v1/` (chunk map trong `render.<hash>.js`, chunk chính `2.<hash>.js` ~16 MB,
chuỗi UI `lang-vi.<hash>.js` 6.496 chuỗi) tải ngày 23/12/2026. Trích 454 endpoint `/api/*` và chuỗi menu, đối chiếu với
`server/http.mjs` + zca-js 2.4.0. Nền tảng: zca-js là thư viện mở (RFS-ADRENO/zca-js), hub chỉ vá wasm libzproto qua patch-package.

Ký hiệu: **Có** = đã làm; **zca-js có, hub chưa** = chỉ cần nối API + UI; **Thiếu lib** = phải tự viết request (zca-js chưa có);
**Không** = không khả thi qua slot Web / không đáng làm.

## Tin nhắn (menu chuột phải tin: Trả lời, Chuyển tiếp, Sao chép, Thu hồi, Xoá chỉ ở phía tôi, Ghim, Đánh dấu, Chọn nhiều, Nhắc hẹn, Dịch, Lưu vào Cloud, Xem chi tiết)

- Trả lời (quote), Chuyển tiếp, Sao chép, Thu hồi (`message/undo`), Xoá phía tôi (`message/delete`), Reaction — **Có**.
- Định dạng tin nhắn (đậm/nghiêng/gạch/màu/cỡ chữ) — **Có** (thanh định dạng + markup `*đậm* _nghiêng_ __gạch chân__ ~gạch ngang~ {red:..} {big:..}`, Ctrl+B/I/U; echo `action: rtf` map lại styles).
- Chọn nhiều tin nhắn → chuyển tiếp / xoá phía tôi — **Có** (lặp từng tin). Thu hồi nhiều (`multi_undo`) — **Thiếu lib**.
- Ghim tin nhắn (`board/pin`, `board/pinv2`, `board/unpin`), bảng tin nhóm (ghi chú `board/topic`, nhắc hẹn `board/listReminder`, bình chọn `poll/*`) —
  zca-js có `createNote/editNote`, `createReminder/getListReminder`, `createPoll/votePoll/getPollDetail/lockPoll`, `getListBoard`. **zca-js có, hub chưa**.
- Đánh dấu tin quan trọng / khẩn cấp (`urgency`, `message/fetchImportant`) — gửi với `urgency` server nhận; danh sách tin quan trọng **Thiếu lib**.
- Dịch tin nhắn (`aifeatures/translate`), chuyển giọng nói thành văn bản (`aifeatures/voice2text`) — **Thiếu lib**.
- Lưu vào Cloud (My Documents) — chuyển tiếp tới chính mình **Có** (cloudId); zCloud trả phí **Không**.
- Xem chi tiết (người đã xem/nhận) — `seenBy` nhóm **Có** (InfoPanel chưa hiển thị danh sách đầy đủ).
- Tin nhắn thoại (`message/voice/upload`, `sendVoice`) — **zca-js có, hub chưa** (cần ghi âm + encode mp3/aac trên client).
- Video (`sendVideo`), ảnh gốc (`photo_original`) — `uploadAttachment` xử lý video **Có**; ảnh gốc HD **Thiếu lib**.
- Danh thiếp (`sendCard`) — **Có** (nút Gửi danh thiếp → chọn bạn). Thẻ ngân hàng (`sendBankCard`) — **zca-js có, hub chưa**.
- Link preview (`parseLink`, `sendLink`) — **Có** (tin chỉ là 1 URL → gửi dạng link card như Zalo Web; lỗi thì gửi text).
- GIF Giphy/Tenor (`message/giphy/*`, `message/gif`) — **zca-js có, hub chưa** (picker).
- Sticker: danh mục, tìm kiếm, gửi — **Có**; sticker gợi ý theo từ khoá (`sticker/suggest`) **zca-js có, hub chưa**.
- Tin nhắn nhanh (`quickmessage/*`) — **Có** (nút ⚡ hoặc gõ `/từ-khoá`, thêm/xoá; Zalo giới hạn số lượng với tài khoản thường, lỗi 821).
- Trả lời tự động (`autoreply/*`) — **zca-js có, hub chưa**.
- Tự động xoá tin (`conv/autodelete`) — **zca-js có, hub chưa**.
- Chặn chia sẻ (`conv/blocksharing`) — **Thiếu lib** (zBusiness).
- E2EE (`e2ee/pc/*`, libsignal) — **Không** (hội thoại mã hoá đầu cuối không đọc được qua Web, Zalo Web gốc cũng cần thiết bị tin cậy).

## Hội thoại (menu: Ghim, Phân loại, Đánh dấu chưa đọc, Tắt thông báo, Ẩn trò chuyện, Lưu trữ, Xoá hội thoại, Tạo nhóm với người này)

- Ghim, Nhãn phân loại (`convlabel`), Đánh dấu chưa đọc, Mute, Ẩn, Xoá hội thoại — **Có**.
- Lưu trữ (`archivedchat/*`) — **zca-js có, hub chưa**.
- Tìm kiếm tin nhắn / hội thoại — tìm trong DB hub **Có**; tìm lịch sử trên server Zalo (`cm/*`) **Thiếu lib** (chỉ có qua đồng bộ điện thoại).
- Tin nhắn cũ — `getGroupChatHistory` Zalo đã bỏ (404); chỉ còn Đồng bộ từ điện thoại **Có**.
- Đã đọc ở thiết bị khác (`clearUnreads` cmd 504/524) — **Có** (hub tự bắt frame WS, zca-js không expose).
- Gợi ý hội thoại, tìm kiếm gần đây (`suggestconvers`, `recentsearch`) — **Không** (không cần).

## Nhóm / cộng đồng

- Tạo nhóm, đổi tên, thêm thành viên, mời ra, rời nhóm, giải tán, phó nhóm, cài đặt nhóm — **Có** (UI: nút Thêm thành viên, chuột phải thành viên khi mình là trưởng/phó).
- Đổi ảnh nhóm, đổi trưởng nhóm, link tham gia (bật/tắt/sao chép) — **Có** (panel thông tin nhóm).
- Tham gia bằng link (`joinGroupLink`), duyệt thành viên (`getPendingGroupMembers/reviewPendingMemberRequest`), chặn thành viên (`addGroupBlockedMember`), hộp lời mời (`getGroupInviteBoxList/joinGroupInviteBox`),
  nâng lên cộng đồng (`upgradeGroupToCommunity`) — **zca-js có, hub chưa**.
- Media Box / kho ảnh-file-link của hội thoại (`mediastore/*`, `media/oneone/*`) — hub lấy từ DB (`/media`) **Có một phần**; lấy từ server Zalo **Thiếu lib**.
- Sự kiện nhóm realtime (`group_event`: thêm/xoá thành viên, đổi tên...) — hub reload danh bạ **Có** (chưa hiện tin hệ thống đẹp).

## Danh bạ / bạn bè

- Danh sách bạn, lời mời kết bạn (gửi/nhận/chấp nhận/từ chối/thu hồi), xoá bạn, đặt tên gợi nhớ, chặn, tìm theo SĐT — **Có**.
- Tìm theo username (`findUserByUsername`), gợi ý kết bạn (`getFriendRecommendations`), bạn thân, bạn đang online (`getFriendOnlines`),
  danh sách chặn (`friend/blocklistv2`), trạng thái online (`lastOnline`) — **zca-js có, hub chưa**.
- Danh bạ máy (`phonebook`), Official Account (`social/oa/*`), zBusiness/catalog sản phẩm (`prodcatalog/*`) — **Không** (ngoài phạm vi).

## Tài khoản / cài đặt

- Thông tin tôi (`/api/me`) — **Có**.
- Đổi avatar, cập nhật hồ sơ, bio, cài đặt (`setting/me`, `setting/update`), ngôn ngữ, trạng thái online/bận, mã QR của tôi, danh sách thiết bị (`getListDevice`),
  2FA, đổi mật khẩu — **zca-js có, hub chưa** (chưa có trang Cài đặt).
- Đăng xuất — **zca-js có, hub chưa** (hub là tiến trình nền; thêm nút xoá credentials + dừng listener).

## Gọi điện / video / họp

- `voicecall/*` (WebRTC qua Zalo) — **Không** làm trong giai đoạn này: cần signaling + media stack riêng, Zalo Web cũng chỉ cho gọi khi Zalo PC không mở.

## Thứ tự nên làm tiếp (theo mức dùng hàng ngày)

1. Ghim tin nhắn, ghi chú/nhắc hẹn/bình chọn (bảng tin nhóm) — UI InfoPanel.
2. GIF (Giphy/Tenor), tin nhắn thoại, thẻ ngân hàng.
3. Nhóm: duyệt thành viên, tham gia bằng link, chặn thành viên.
4. Trang Cài đặt (hồ sơ, avatar, trạng thái, thiết bị, đăng xuất), lưu trữ hội thoại, trả lời tự động.
