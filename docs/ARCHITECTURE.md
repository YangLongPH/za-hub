# Kiến trúc za-hub

Mục tiêu: client Zalo tự build, UI/UX và tính năng như Zalo Web, chạy đồng thời trên nhiều máy
như 1 máy. Không dùng lại frontend của Zalo, không extension.

```
Zalo server <──HTTPS (zca-js)──┐
Zalo server ──WS 1 kết nối────> server/ (hub, Node 22, SQLite)
                                  ├─ REST /api/*        ──> client/ (React SPA)  máy 1
                                  └─ WS   /ws (events)  ──> client/ (React SPA)  máy 2 ...
```

- `server/`: giữ phiên Zalo (zca-js), 1 WebSocket nhận tin duy nhất, lưu mọi tin/hội thoại/danh bạ vào
  SQLite (`node:sqlite`), phục vụ REST + WS cho client. Chạy trên máy luôn bật, bind IP Tailscale.
- `client/`: Vite + React + TypeScript, build tĩnh, server phục vụ tại `/`. Mỗi máy mở 1 tab.
  Trạng thái (đã đọc, nháp...) đồng bộ qua hub nên 2 máy như 1.

## Model dùng chung (`shared/types.ts`)

```ts
type ThreadType = 0 | 1;                     // 0 = user (1-1), 1 = group  (zca-js ThreadType)
type ThreadKey = `${ThreadType}:${string}`;  // "0:<uid>" | "1:<groupId>"

interface Conversation {
  key: ThreadKey; type: ThreadType; id: string;
  name: string; avatar: string;
  lastMsg?: MessageView;        // tin cuối để hiện preview
  lastTs: number;               // ms
  unread: number;               // số tin chưa đọc (hub tính, 0 khi máy nào đó đã đọc)
  pinned: boolean; muted: boolean; hidden: boolean;
  labels: number[];
  draft?: string;               // nháp đồng bộ giữa các máy
  typing?: { uid: string; name: string; ts: number }[];
  group?: GroupView;            // chỉ với type=1
  user?: UserView;              // chỉ với type=0
}

interface UserView { id: string; name: string; zaloName: string; avatar: string; phone?: string;
  isFriend: boolean; gender?: number; dob?: string; status?: string; lastOnline?: number; isActive?: number }

interface GroupView { id: string; name: string; avatar: string; desc: string; creatorId: string;
  adminIds: string[]; memberIds: string[]; totalMember: number; e2ee: boolean;
  members: { id: string; name: string; avatar: string }[]; setting: Record<string, number> }

type MsgKind = "text" | "photo" | "sticker" | "file" | "video" | "voice" | "gif" | "link"
             | "card" | "location" | "undo" | "system" | "unknown";

interface MessageView {
  msgId: string; cliMsgId: string; threadKey: ThreadKey;
  from: string; fromName: string; isSelf: boolean;
  ts: number;                   // ms
  kind: MsgKind;                // suy từ data.msgType (webchat→text, chat.photo→photo, chat.sticker→sticker,
                                // share.file→file, chat.video.msg→video, chat.voice→voice, chat.gif→gif,
                                // chat.recommended→link|card, chat.location.new→location, chat.undo→undo,
                                // chat.list.action / group event → system)
  text?: string;                // text, caption, mô tả link, tên file
  styles?: { start: number; len: number; st: string }[];
  mentions?: { uid: string; pos: number; len: number }[];
  quote?: { msgId: string; cliMsgId: string; from: string; fromName: string; text: string; kind: MsgKind; thumb?: string };
  media?: { url: string; thumb?: string; hdUrl?: string; width?: number; height?: number; duration?: number;
            fileName?: string; fileSize?: number; ext?: string; checksum?: string };
  sticker?: { id: number; cateId: number; type: number; url?: string; webp?: string };
  link?: { href: string; title: string; description: string; thumb: string };
  reactions: { icon: string; uids: string[]; count: number }[];
  status: "sending" | "sent" | "delivered" | "seen" | "failed";
  seenBy: string[];             // group: uid đã xem
  undone: boolean;              // đã thu hồi
  deleted: boolean;             // xoá phía mình
  raw?: unknown;                // TMessage gốc (debug)
}
```

## REST (`/api`, JSON, server bind `ZA_HUB_HOST:ZA_HUB_PORT`, mặc định 127.0.0.1:8787)

Đọc:
- `GET  /api/me` → `{ id, name, avatar, phone, hubConnected: boolean, hubUptime }`
- `GET  /api/conversations` → `Conversation[]` (sắp theo pinned rồi lastTs desc, không gồm hidden trừ `?hidden=1`)
- `GET  /api/conversations/:key` → `Conversation`
- `GET  /api/conversations/:key/messages?before=<ts>&limit=50` → `{ messages: MessageView[], hasMore }`
  (mới nhất ở cuối; thiếu lịch sử → group: hub gọi `getGroupChatHistory`/`getCloudMessage` rồi lưu; user: chỉ có
  trong SQLite + sync từ điện thoại)
- `GET  /api/conversations/:key/media?kind=photo|file|link&before=&limit=` → `MessageView[]`
- `GET  /api/search?q=` → `{ conversations: Conversation[], users: UserView[], messages: MessageView[] }`
- `GET  /api/friends` → `UserView[]`;  `GET /api/friends/requests` → `{ received: UserView[], sent: UserView[] }`
- `GET  /api/groups` → `GroupView[]`;  `GET /api/groups/:id` → `GroupView` (gọi getGroupInfo nếu chưa có)
- `GET  /api/users/:id` → `UserView` (getUserInfo, cache)
- `GET  /api/stickers/categories` → `{ id, name, thumbUrl, iconUrl }[]` (getStickerCategories + getStickerCategoryInfo)
- `GET  /api/stickers/category/:id` → `StickerDetail[]`;  `GET /api/stickers/search?q=` → `StickerDetail[]`
- `GET  /api/labels` → `LabelData[]`
- `GET  /api/media?url=` → proxy tải ảnh/file từ Zalo CDN kèm cookie (nhiều URL cần phiên)

Ghi (POST, body JSON, trả `MessageView`/`{ok}`):
- `POST /api/conversations/:key/send` `{ text, styles?, mentions?, quote?: {msgId}, urgency? }` →
  hub tạo tin `status:"sending"` broadcast ngay (optimistic), gửi zca-js, cập nhật msgId → broadcast `message_update`
- `POST /api/conversations/:key/upload` multipart `files[]` (+ `caption?`) → uploadAttachment / sendMessage attachments
  (ảnh → chat.photo, video → sendVideo, khác → share.file)
- `POST /api/conversations/:key/sticker` `{ id, cateId, type }`
- `POST /api/conversations/:key/seen` `{ msgIds?: string[] }` → sendSeenEvent + unread=0 + broadcast `conversation_update`
- `POST /api/conversations/:key/typing`
- `POST /api/conversations/:key/draft` `{ text }` → lưu + broadcast
- `POST /api/conversations/:key/pin` `{ pinned }`, `/mute` `{ muted, until? }`, `/hide` `{ hidden }`, `/labels` `{ labels }`
- `POST /api/conversations/:key/delete` (deleteChat) ; `POST /api/conversations/:key/unread` `{ unread: boolean }` (addUnreadMark)
- `POST /api/messages/:msgId/reaction` `{ icon }` (icon = Reactions string, "" để bỏ)
- `POST /api/messages/:msgId/undo` ; `POST /api/messages/:msgId/delete` `{ onlyMe: true }`
- `POST /api/messages/:msgId/forward` `{ to: ThreadKey[] }`
- `POST /api/friends/request` `{ userId, msg }`, `/accept` `{ userId }`, `/reject`, `/remove`, `/alias` `{ userId, alias }`, `/block`
- `POST /api/users/find` `{ phone }`
- `POST /api/groups` `{ name, memberIds }`; `POST /api/groups/:id/members` `{ add?: string[], remove?: string[] }`;
  `/name` `{ name }`, `/avatar` multipart, `/leave`, `/disperse`, `/admins` `{ add?, remove? }`, `/settings` `{...}`
- `POST /api/sync` `{ from? }` → syncMessages từ điện thoại (cần xác nhận trên điện thoại), stream tiến độ qua WS `sync_progress`

## WebSocket `/ws`

Server → client, mỗi frame JSON `{ kind, data }`:
- `hello` `{ me, hubConnected }` ngay khi kết nối
- `message` `MessageView` (tin mới, kể cả tin mình gửi từ máy khác hoặc điện thoại)
- `message_update` `MessageView` (status/reactions/undone/deleted đổi)
- `conversation_update` `Conversation` (unread, lastMsg, draft, typing, pin...)
- `conversations_reset` (sau sync lớn → client gọi lại GET /api/conversations)
- `typing` `{ threadKey, uid, name }`
- `seen` `{ threadKey, msgId, uids }`
- `presence` `{ hubConnected: boolean, reason? }` (hub mất/được WS Zalo)
- `sync_progress` `SyncProgress`
- `friend_event` / `group_event` (raw zca-js + `threadKey`)
- `notify` `{ threadKey, title, body, icon, msgId }` — client đang **active** (focus) mới hiện Notification;
  client gửi `{kind:"active", data:{threadKey|null, focused}}` lên để hub biết máy nào đang xem gì.

Client → server: `active`, `ping`.

## SQLite (`data/hub.db`)

- `messages(msgId PK, cliMsgId, threadKey, from, ts, kind, json)` index (threadKey, ts)
- `conversations(key PK, type, id, name, avatar, lastTs, unread, pinned, muted, hidden, labels, draft, json)`
- `users(id PK, json, updatedAt)`, `groups(id PK, json, updatedAt)`, `reactions(msgId, uid, icon, PK(msgId,uid))`
- `kv(key, value)`: version danh bạ, lastSync...

Khởi động: login từ `data/credentials.json` (hoặc QR) → getAllFriends, getAllGroups → getGroupInfo (batch) →
getPinConversations, getHiddenConversations, getLabels, getUnreadMark → listener.start({retryOnClose}) →
requestOldMessages(User) + requestOldMessages(Group) (tin offline). Hội thoại = union(messages, friends có tin, groups).

## Client (`client/`)

Vite + React 18 + TypeScript, không UI framework nặng; CSS modules/plain CSS theo màu Zalo (`#0068ff`, nền `#f4f5f7`,
bubble mình `#e5efff`). Bố cục như Zalo Web:
- Rail trái 64px: avatar, Tin nhắn, Danh bạ, (Cloud, Cài đặt) dưới cùng.
- Cột hội thoại 350px: ô tìm kiếm, tab Tất cả/Chưa đọc, Phân loại (label), danh sách (avatar, tên, preview, giờ, badge unread, ghim).
- Khung chat: header (avatar, tên, số thành viên/online, nút tìm, nút mở panel), tin nhắn nhóm theo người gửi, ngăn ngày,
  bubble, ảnh/sticker/file/link/card/quote/mention, reaction (hover hiện 👍, click chọn), trạng thái Đã gửi/Đã nhận/Đã xem,
  "Tin nhắn đã được thu hồi", context menu (Trả lời, Chuyển tiếp, Thu hồi, Xoá, Copy).
  Composer: toolbar (sticker/emoji, ảnh, file, card, format), textarea Enter gửi / Shift+Enter xuống dòng,
  @mention trong nhóm, quote bar, dán ảnh từ clipboard, kéo thả file, lưu nháp.
- Panel phải (ẩn/hiện): thông tin, thành viên, ảnh/video, file, link, ghim/mute/ẩn, rời nhóm.
- Danh bạ: Bạn bè (theo chữ cái, tìm), Nhóm, Lời mời kết bạn.
- Notification API khi tab active (hub chọn), title tab hiện số unread, favicon badge.
- Trạng thái kết nối: banner khi mất WS hub hoặc hub mất Zalo.
