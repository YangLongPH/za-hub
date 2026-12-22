// Model dùng chung lấy từ shared/types.ts (server là nguồn chuẩn). Ở đây chỉ thêm alias/kiểu riêng của client.
export type {
  ThreadType, ThreadKey, MsgKind, MsgStatus, UserView, GroupMember, GroupView, Quote, Media, Reaction,
  MessageView, TypingInfo, Conversation, Me, StickerCategory, StickerView, LabelView, ServerEvent, ClientEvent,
} from "../../shared/types";
import type { ServerEvent, StickerView, LabelView } from "../../shared/types";

export interface TextStyle { start: number; len: number; st: string }
export interface Mention { uid: string; pos: number; len: number }

export type StickerDetail = StickerView;
export type LabelData = LabelView;
export type WsEvent = ServerEvent;

export interface SyncProgress {
  type: "device_status" | "conversations" | "messages";
  status?: string;
  total?: number;
  conversations?: number;
  totalConversations?: number;
  messages?: number;
}
