import { create } from "zustand";
import { api } from "./api";
import type { Conversation, Me, MessageView, ThreadKey, TypingInfo, UserView, GroupView, LabelData } from "./types";
import { sortConversations } from "./util";

export type Page = "chat" | "contacts";
export type ContactsTab = "friends" | "groups" | "requests";

interface ThreadMessages { list: MessageView[]; hasMore: boolean; loading: boolean; loaded: boolean }

export interface Lightbox { url: string; list?: string[]; index?: number }

interface State {
  me: Me | null;
  wsConnected: boolean;
  hubConnected: boolean;
  page: Page;
  contactsTab: ContactsTab;
  conversations: Record<ThreadKey, Conversation>;
  order: ThreadKey[];
  current: ThreadKey | null;
  messages: Record<ThreadKey, ThreadMessages>;
  typing: Record<ThreadKey, TypingInfo[]>;
  friends: UserView[];
  groups: GroupView[];
  labels: LabelData[];
  requests: { received: UserView[]; sent: UserView[] };
  infoOpen: boolean;
  lightbox: Lightbox | null;
  quote: MessageView | null;
  forwardMsg: MessageView[] | null;
  /** chế độ chọn nhiều tin: null = tắt; Set msgId đang chọn */
  selected: Set<string> | null;
  toast: string | null;
  syncStatus: string | null;
  syncing: boolean;
  runSync: () => Promise<void>;

  setMe: (me: Me) => void;
  setWs: (v: boolean) => void;
  setHub: (v: boolean) => void;
  setPage: (p: Page) => void;
  setContactsTab: (t: ContactsTab) => void;
  loadConversations: () => Promise<void>;
  upsertConversation: (c: Conversation) => void;
  select: (key: ThreadKey | null) => void;
  openThread: (type: 0 | 1, id: string, seed?: Partial<Conversation>) => void;
  loadMessages: (key: ThreadKey, older?: boolean) => Promise<void>;
  addMessage: (m: MessageView) => void;
  updateMessage: (m: MessageView) => void;
  setTyping: (key: ThreadKey, t: TypingInfo) => void;
  setSeen: (key: ThreadKey, msgId: string, uids: string[]) => void;
  loadContacts: () => Promise<void>;
  toggleInfo: () => void;
  setLightbox: (l: Lightbox | null) => void;
  setQuote: (m: MessageView | null) => void;
  setForward: (m: MessageView | MessageView[] | null) => void;
  setSelecting: (on: boolean) => void;
  toggleSelected: (msgId: string) => void;
  showToast: (t: string | null) => void;
  setSync: (s: string | null) => void;
  markSeen: (key: ThreadKey) => void;
}

const empty: ThreadMessages = { list: [], hasMore: true, loading: false, loaded: false };

export const useStore = create<State>((set, get) => ({
  me: null,
  wsConnected: false,
  hubConnected: true,
  page: "chat",
  contactsTab: "friends",
  conversations: {},
  order: [],
  current: null,
  messages: {},
  typing: {},
  friends: [],
  groups: [],
  labels: [],
  requests: { received: [], sent: [] },
  infoOpen: false,
  lightbox: null,
  quote: null,
  forwardMsg: null,
  selected: null,
  toast: null,
  syncStatus: null,
  syncing: false,

  setMe: (me) => set({ me, hubConnected: me.hubConnected }),
  setWs: (wsConnected) => set({ wsConnected }),
  setHub: (hubConnected) => set({ hubConnected }),
  setPage: (page) => set({ page }),
  setContactsTab: (contactsTab) => set({ contactsTab }),

  loadConversations: async () => {
    const list = await api.conversations();
    const conversations: Record<ThreadKey, Conversation> = {};
    for (const c of list) conversations[c.key] = c;
    set({ conversations, order: sortConversations(list).map((c) => c.key) });
  },

  upsertConversation: (c) => {
    const conversations = { ...get().conversations, [c.key]: { ...get().conversations[c.key], ...c } };
    set({ conversations, order: sortConversations(Object.values(conversations)).map((x) => x.key) });
  },

  select: (key) => {
    set({ current: key, quote: null, page: "chat", selected: null });
    if (key) {
      const t = get().messages[key];
      if (!t?.loaded) void get().loadMessages(key);
      get().markSeen(key);
    }
  },

  openThread: (type, id, seed) => {
    const key: ThreadKey = `${type}:${id}`;
    if (!get().conversations[key]) {
      get().upsertConversation({
        key, type, id, name: seed?.name ?? id, avatar: seed?.avatar ?? "", lastTs: 0, unread: 0,
        pinned: false, muted: false, hidden: false, labels: [], ...seed,
      } as Conversation);
    }
    get().select(key);
  },

  loadMessages: async (key, older = false) => {
    const cur = get().messages[key] ?? empty;
    if (cur.loading || (older && !cur.hasMore)) return;
    set({ messages: { ...get().messages, [key]: { ...cur, loading: true } } });
    try {
      const before = older && cur.list.length ? cur.list[0].ts : undefined;
      const r = await api.messages(key, before);
      const prev = get().messages[key] ?? empty;
      const seen = new Set(prev.list.map((m) => m.msgId));
      const merged = older
        ? [...r.messages.filter((m) => !seen.has(m.msgId)), ...prev.list]
        : dedupe([...r.messages, ...prev.list.filter((m) => !r.messages.some((x) => x.msgId === m.msgId))]);
      set({ messages: { ...get().messages, [key]: { list: merged, hasMore: r.hasMore, loading: false, loaded: true } } });
    } catch {
      set({ messages: { ...get().messages, [key]: { ...cur, loading: false, loaded: true } } });
    }
  },

  addMessage: (m) => {
    const t = get().messages[m.threadKey] ?? { ...empty };
    const idx = t.list.findIndex((x) => sameMsg(x, m));
    const list = idx >= 0 ? t.list.map((x, i) => (i === idx ? { ...x, ...m } : x)) : [...t.list, m];
    set({ messages: { ...get().messages, [m.threadKey]: { ...t, list } } });
    // bỏ typing của người vừa gửi
    const ty = get().typing[m.threadKey];
    if (ty?.length) set({ typing: { ...get().typing, [m.threadKey]: ty.filter((x) => x.uid !== m.from) } });
    if (get().current === m.threadKey && document.hasFocus() && !m.isSelf) get().markSeen(m.threadKey);
  },

  updateMessage: (m) => {
    const t = get().messages[m.threadKey];
    if (!t) return;
    const list = t.list.map((x) => (sameMsg(x, m) ? { ...x, ...m } : x));
    set({ messages: { ...get().messages, [m.threadKey]: { ...t, list } } });
  },

  setTyping: (key, t) => {
    const cur = (get().typing[key] ?? []).filter((x) => x.uid !== t.uid);
    set({ typing: { ...get().typing, [key]: [...cur, t] } });
    setTimeout(() => {
      const now = get().typing[key] ?? [];
      set({ typing: { ...get().typing, [key]: now.filter((x) => Date.now() - x.ts < 5000) } });
    }, 5200);
  },

  setSeen: (key, msgId, uids) => {
    const t = get().messages[key];
    if (!t) return;
    let reached = false;
    const list = [...t.list].reverse().map((m) => {
      if (m.msgId === msgId) reached = true;
      if (reached && m.isSelf) return { ...m, status: "seen" as const, seenBy: Array.from(new Set([...(m.seenBy ?? []), ...uids])) };
      return m;
    }).reverse();
    set({ messages: { ...get().messages, [key]: { ...t, list } } });
  },

  loadContacts: async () => {
    const [friends, groups, requests, labels] = await Promise.all([
      api.friends().catch(() => []),
      api.groups().catch(() => []),
      api.friendRequests().catch(() => ({ received: [], sent: [] })),
      api.labels().catch(() => []),
    ]);
    set({ friends, groups, requests, labels });
  },

  toggleInfo: () => set({ infoOpen: !get().infoOpen }),
  setLightbox: (lightbox) => set({ lightbox }),
  setQuote: (quote) => set({ quote }),
  setForward: (m) => set({ forwardMsg: m == null ? null : Array.isArray(m) ? m : [m] }),
  setSelecting: (on) => set({ selected: on ? new Set() : null }),
  toggleSelected: (msgId) => { const s = new Set(get().selected ?? []); s.has(msgId) ? s.delete(msgId) : s.add(msgId); set({ selected: s }); },
  showToast: (toast) => { set({ toast }); if (toast) setTimeout(() => get().toast === toast && set({ toast: null }), 2500); },
  setSync: (syncStatus) => set({ syncStatus }),
  // "Đồng bộ tin nhắn" từ điện thoại (như Zalo Web); xong thì nạp lại hội thoại + thread đang mở
  runSync: async () => {
    if (get().syncing) return;
    set({ syncing: true, syncStatus: "Đang gửi yêu cầu đồng bộ tới điện thoại... (xác nhận trên điện thoại nếu được hỏi)" });
    try {
      const r = (await api.sync()) as { imported: number; errors: unknown[] };
      try { localStorage.setItem("zahub_synced", "1"); } catch {}
      get().showToast(`Đã đồng bộ ${r.imported} tin nhắn`);
      await get().loadConversations();
      const cur = get().current;
      if (cur) { set({ messages: { ...get().messages, [cur]: { list: [], hasMore: true, loading: false, loaded: false } } }); void get().loadMessages(cur); }
    } catch (e) {
      get().showToast("Đồng bộ lỗi: " + (e as Error).message);
    } finally { set({ syncing: false, syncStatus: null }); }
  },

  markSeen: (key) => {
    const c = get().conversations[key];
    if (!c || !c.unread) return;
    get().upsertConversation({ ...c, unread: 0 });
    void api.seen(key).catch(() => {});
  },
}));

/** cùng 1 tin: trùng msgId, cliMsgId hoặc localId (tin gửi optimistic được server thay bằng msgId thật) */
function sameMsg(a: MessageView, b: MessageView) {
  return (!!a.msgId && a.msgId === b.msgId)
    || (!!b.cliMsgId && a.cliMsgId === b.cliMsgId)
    || (!!b.localId && (a.localId === b.localId || a.msgId === b.localId));
}

function dedupe(list: MessageView[]) {
  const seen = new Set<string>();
  return list.filter((m) => (seen.has(m.msgId) ? false : (seen.add(m.msgId), true))).sort((a, b) => a.ts - b.ts);
}

export const useCurrent = () => useStore((s) => (s.current ? s.conversations[s.current] ?? null : null));
export const totalUnread = (s: State) => Object.values(s.conversations).reduce((n, c) => n + (c.muted ? 0 : c.unread), 0);
