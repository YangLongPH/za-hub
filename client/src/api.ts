import type {
  Conversation, GroupView, LabelData, Me, MessageView, StickerCategory, StickerDetail, ThreadKey, UserView,
} from "./types";

/** Tin nhắn nhanh (quickmessage của Zalo): gõ /keyword để chèn title */
export interface QuickMessage { id: number; keyword: string; type: number; createdTime: number; message: { title: string; params: string | null }; media: unknown }

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error ?? msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  const ct = res.headers.get("content-type") ?? "";
  return ct.includes("json") ? res.json() : (undefined as T);
}
const get = <T,>(url: string) => req<T>("GET", url);
const post = <T,>(url: string, body?: unknown) => req<T>("POST", url, body);

const ck = (key: ThreadKey) => `/api/conversations/${encodeURIComponent(key)}`;

export const api = {
  me: () => get<Me>("/api/me"),
  conversations: (hidden = false) => get<Conversation[]>(`/api/conversations${hidden ? "?hidden=1" : ""}`),
  conversation: (key: ThreadKey) => get<Conversation>(ck(key)),
  messages: (key: ThreadKey, before?: number, limit = 50) =>
    get<{ messages: MessageView[]; hasMore: boolean }>(`${ck(key)}/messages?limit=${limit}${before ? `&before=${before}` : ""}`),
  media: (key: ThreadKey, kind: "photo" | "file" | "link", before?: number, limit = 60) =>
    get<MessageView[]>(`${ck(key)}/media?kind=${kind}&limit=${limit}${before ? `&before=${before}` : ""}`),
  search: (q: string) =>
    get<{ conversations: Conversation[]; users: UserView[]; messages: MessageView[] }>(`/api/search?q=${encodeURIComponent(q)}`),
  friends: () => get<UserView[]>("/api/friends"),
  friendRequests: () => get<{ received: UserView[]; sent: UserView[] }>("/api/friends/requests"),
  groups: () => get<GroupView[]>("/api/groups"),
  group: (id: string) => get<GroupView>(`/api/groups/${id}`),
  user: (id: string) => get<UserView>(`/api/users/${id}`),
  stickerCategories: () => get<StickerCategory[]>("/api/stickers/categories"),
  stickerCategory: (id: number) => get<StickerDetail[]>(`/api/stickers/category/${id}`),
  stickerSearch: (q: string) => get<StickerDetail[]>(`/api/stickers/search?q=${encodeURIComponent(q)}`),
  labels: () => get<LabelData[]>("/api/labels"),

  send: (key: ThreadKey, body: { text: string; styles?: unknown[]; mentions?: unknown[]; quote?: { msgId: string }; urgency?: number }) =>
    post<MessageView>(`${ck(key)}/send`, body),
  upload: (key: ThreadKey, files: File[], caption?: string, mentions?: unknown[]) => {
    const fd = new FormData();
    for (const f of files) fd.append("files", f, f.name);
    if (caption) fd.append("caption", caption);
    if (mentions?.length) fd.append("mentions", JSON.stringify(mentions));
    return post<MessageView[]>(`${ck(key)}/upload`, fd);
  },
  sticker: (key: ThreadKey, s: { id: number; cateId: number; type: number }) => post<MessageView>(`${ck(key)}/sticker`, s),
  sendCard: (key: ThreadKey, userId: string) => post<{ msgId: string }>(`${ck(key)}/card`, { userId }),
  quickList: () => get<QuickMessage[]>("/api/quick"),
  quickAdd: (keyword: string, title: string) => post<QuickMessage>("/api/quick", { keyword, title }),
  quickRemove: (id: number) => post(`/api/quick/${id}/delete`),
  seen: (key: ThreadKey, msgIds?: string[]) => post(`${ck(key)}/seen`, { msgIds }),
  typing: (key: ThreadKey) => post(`${ck(key)}/typing`),
  draft: (key: ThreadKey, text: string) => post(`${ck(key)}/draft`, { text }),
  pin: (key: ThreadKey, pinned: boolean) => post(`${ck(key)}/pin`, { pinned }),
  mute: (key: ThreadKey, muted: boolean, until?: number) => post(`${ck(key)}/mute`, { muted, until }),
  hide: (key: ThreadKey, hidden: boolean) => post(`${ck(key)}/hide`, { hidden }),
  setLabels: (key: ThreadKey, labels: number[]) => post(`${ck(key)}/labels`, { labels }),
  deleteChat: (key: ThreadKey) => post(`${ck(key)}/delete`),
  markUnread: (key: ThreadKey, unread: boolean) => post(`${ck(key)}/unread`, { unread }),

  reaction: (msgId: string, icon: string) => post(`/api/messages/${msgId}/reaction`, { icon }),
  undo: (msgId: string) => post(`/api/messages/${msgId}/undo`),
  deleteMessage: (msgId: string) => post(`/api/messages/${msgId}/delete`, { onlyMe: true }),
  forward: (msgId: string, to: ThreadKey[]) => post(`/api/messages/${msgId}/forward`, { to }),

  friendRequest: (userId: string, msg: string) => post("/api/friends/request", { userId, msg }),
  acceptFriend: (userId: string) => post("/api/friends/accept", { userId }),
  rejectFriend: (userId: string) => post("/api/friends/reject", { userId }),
  removeFriend: (userId: string) => post("/api/friends/remove", { userId }),
  findUser: (phone: string) => post<UserView>("/api/users/find", { phone }),

  createGroup: (name: string, memberIds: string[]) => post<GroupView>("/api/groups", { name, memberIds }),
  groupMembers: (id: string, body: { add?: string[]; remove?: string[] }) => post(`/api/groups/${id}/members`, body),
  groupName: (id: string, name: string) => post(`/api/groups/${id}/name`, { name }),
  leaveGroup: (id: string) => post(`/api/groups/${id}/leave`),
  groupAdmins: (id: string, body: { add?: string[]; remove?: string[] }) => post(`/api/groups/${id}/admins`, body),
  groupOwner: (id: string, userId: string) => post(`/api/groups/${id}/owner`, { userId }),
  groupLink: (id: string) => get<{ link?: string; enabled: number }>(`/api/groups/${id}/link`),
  setGroupLink: (id: string, enabled: boolean) => post<{ link?: string; enabled: number }>(`/api/groups/${id}/link`, { enabled }),
  groupAvatar: (id: string, file: File) => { const fd = new FormData(); fd.append("file", file, file.name); return post(`/api/groups/${id}/avatar`, fd); },
  sync: (from?: number) => post("/api/sync", { from }),
};

/** Ảnh/file Zalo CDN cần cookie → đi qua hub. URL blob/data/local giữ nguyên. */
export function mediaUrl(url?: string | null): string {
  if (!url) return "";
  if (/^(blob:|data:|\/)/.test(url)) return url;
  return `/api/media?url=${encodeURIComponent(url)}`;
}
