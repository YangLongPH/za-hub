// Model dùng chung giữa server/ và client/. Xem docs/ARCHITECTURE.md.

export type ThreadType = 0 | 1; // 0 = user (1-1), 1 = group
export type ThreadKey = `${ThreadType}:${string}`;

export type MsgKind =
  | "text" | "photo" | "sticker" | "file" | "video" | "voice" | "gif" | "link"
  | "card" | "location" | "undo" | "system" | "unknown";

export type MsgStatus = "sending" | "sent" | "delivered" | "seen" | "failed";

export interface UserView {
  id: string;
  name: string;
  zaloName: string;
  avatar: string;
  phone?: string;
  isFriend: boolean;
  gender?: number;
  dob?: string;
  status?: string;
  lastOnline?: number;
  isActive?: number;
}

export interface GroupMember { id: string; name: string; avatar: string }

export interface GroupView {
  id: string;
  name: string;
  avatar: string;
  desc: string;
  creatorId: string;
  adminIds: string[];
  memberIds: string[];
  totalMember: number;
  e2ee: boolean;
  members: GroupMember[];
  setting: Record<string, number>;
  /** nhóm không đặt ảnh: avatar ≤4 thành viên để client ghép (như Zalo Web) */
  avatarMosaic?: string[];
}

export interface Quote {
  msgId: string;
  cliMsgId: string;
  from: string;
  fromName: string;
  text: string;
  kind: MsgKind;
  thumb?: string;
}

export interface Media {
  url: string;
  thumb?: string;
  hdUrl?: string;
  width?: number;
  height?: number;
  duration?: number;
  fileName?: string;
  fileSize?: number;
  ext?: string;
  checksum?: string;
}

export interface Reaction { icon: string; uids: string[]; count: number }

export interface MessageView {
  msgId: string;
  cliMsgId: string;
  /** id tạm của tin gửi optimistic; message_update mang localId để client thay thế */
  localId?: string;
  threadKey: ThreadKey;
  from: string;
  fromName: string;
  fromAvatar?: string;
  isSelf: boolean;
  ts: number;
  kind: MsgKind;
  text?: string;
  styles?: { start: number; len: number; st: string }[];
  mentions?: { uid: string; pos: number; len: number }[];
  quote?: Quote;
  media?: Media;
  sticker?: { id: number; cateId: number; type: number; url?: string; webp?: string };
  link?: { href: string; title: string; description: string; thumb: string };
  card?: { userId: string; name: string; avatar: string; phone?: string };
  location?: { lat: number; lng: number; title?: string };
  reactions: Reaction[];
  status: MsgStatus;
  seenBy: string[];
  undone: boolean;
  deleted: boolean;
  raw?: unknown;
}

export interface TypingInfo { uid: string; name: string; ts: number }

export interface Conversation {
  key: ThreadKey;
  type: ThreadType;
  id: string;
  name: string;
  avatar: string;
  avatarMosaic?: string[];
  lastMsg?: MessageView;
  lastTs: number;
  unread: number;
  pinned: boolean;
  muted: boolean;
  hidden: boolean;
  labels: number[];
  draft?: string | null;   // null = hub đã xoá nháp (JSON bỏ undefined nên client sẽ giữ nháp cũ)
  typing?: TypingInfo[];
  group?: GroupView;
  user?: UserView;
}

export interface Me {
  id: string;
  name: string;
  avatar: string;
  phone?: string;
  hubConnected: boolean;
  hubUptime: number;
}

export interface StickerCategory { id: number; name: string; thumbUrl: string; iconUrl: string; total: number }

export interface StickerView {
  id: number;
  cateId: number;
  type: number;
  url: string;
  webp?: string;
  sprite?: string;
  text?: string;
}

export interface LabelView { id: number; text: string; color: string; emoji: string; conversations: string[] }

// WebSocket /ws: server → client
export type ServerEvent =
  | { kind: "hello"; data: { me: Me; hubConnected: boolean } }
  | { kind: "message"; data: MessageView }
  | { kind: "message_update"; data: MessageView }
  | { kind: "conversation_update"; data: Conversation }
  | { kind: "conversations_reset"; data: null }
  | { kind: "typing"; data: { threadKey: ThreadKey; uid: string; name: string } }
  | { kind: "seen"; data: { threadKey: ThreadKey; msgId: string; uids: string[] } }
  | { kind: "presence"; data: { hubConnected: boolean; reason?: string } }
  | { kind: "sync_progress"; data: unknown }
  | { kind: "friend_event"; data: unknown }
  | { kind: "group_event"; data: unknown }
  | { kind: "notify"; data: { threadKey: ThreadKey; title: string; body: string; icon: string; msgId: string } };

// client → server
export type ClientEvent =
  | { kind: "active"; data: { threadKey: ThreadKey | null; focused: boolean } }
  | { kind: "ping"; data?: null };
