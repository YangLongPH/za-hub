// Lõi hub: giữ phiên Zalo, nhận event từ listener, lưu SQLite, phát event cho client.
import { ThreadType } from "zca-js";
import { EventEmitter } from "node:events";
import { gunzipSync } from "node:zlib";
import { appendFileSync } from "node:fs";
import { decodeEventData } from "../node_modules/zca-js/dist/utils.js";   // exports map của zca-js không mở utils
import { toMessageView, previewText, threadKey, parseKey, userToView, groupToView, stickerToView, syncedToMessage } from "./mapper.mjs";

export class Hub extends EventEmitter {
  constructor({ api, db, log = console }) {
    super();
    this.api = api;
    this.db = db;
    this.log = log;
    this.myId = api.getOwnId();
    this.me = null;
    this.connected = false;
    this.startedAt = Date.now();
    this.typing = new Map(); // threadKey -> Map(uid -> {name, ts})
    this.pending = new Map(); // localId -> { threadKey, resolved }
    this.cloudId = db.kvGet("cloudId"); // id thread "My Documents"
    this.localSeq = 0;
  }

  // ---------- khởi động ----------
  async bootstrap() {
    const { api, db } = this;
    try {
      const { profile } = await api.fetchAccountInfo();
      this.me = { ...userToView(profile, true), id: this.myId };
      db.putUser({ ...this.me, isFriend: false });
    } catch (e) { this.log.warn("fetchAccountInfo:", e.message); this.me = db.getUser(this.myId) ?? { id: this.myId, name: "Tôi", avatar: "" }; }

    db.raw.exec(`DELETE FROM messages WHERE kind = 'undo'`); // thông báo thu hồi không phải tin
    await this.refreshFriends().catch((e) => this.log.warn("friends:", e.message));
    await this.refreshGroups().catch((e) => this.log.warn("groups:", e.message));
    await this.refreshFlags().catch((e) => this.log.warn("flags:", e.message));
    this.attachListener();
  }

  async refreshFriends() {
    const friends = await this.api.getAllFriends();
    this.db.tx(() => {
      for (const f of friends) this.db.putUser(userToView(f, true));
    });
    this.friendIds = new Set(friends.map((f) => String(f.userId)));
  }

  async refreshGroups() {
    const { gridVerMap } = await this.api.getAllGroups();
    const ids = Object.keys(gridVerMap);
    const known = new Set(this.db.listGroups().map((g) => g.id));
    for (const id of known) if (!gridVerMap[id]) { this.db.deleteGroup(id); this.db.deleteConversation(threadKey(1, id)); }
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids.slice(i, i + 20);
      const info = await this.api.getGroupInfo(batch);
      const views = Object.values(info.gridInfoMap ?? {}).map(groupToView);
      await this.fillMosaic(views);
      this.db.tx(() => {
        for (const gv of views) {
          const gid = gv.id;
          this.db.putGroup(gv);
          for (const m of gv.members) if (!this.db.getUser(m.id)) this.db.putUser({ id: m.id, name: m.name, zaloName: "", avatar: m.avatar, isFriend: false });
          this.ensureConversation(threadKey(1, gid), { name: gv.name, avatar: gv.avatar });
        }
      });
    }
  }

  /** Nhóm không đặt ảnh: lấy avatar ≤4 thành viên đầu (Zalo Web ghép 4 ảnh này làm avatar nhóm). */
  async fillMosaic(views) {
    const need = new Map(); // uid -> avatar chưa biết
    for (const gv of views) {
      if (gv.avatar) continue;
      const ids = (gv.members.length ? gv.members.map((m) => m.id) : gv.memberIds).slice(0, 4);
      for (const id of ids) {
        const a = gv.members.find((m) => m.id === id)?.avatar || this.db.getUser(id)?.avatar;
        if (!a) need.set(id, "");
      }
    }
    const ids = [...need.keys()];
    for (let i = 0; i < ids.length; i += 50) {
      try {
        const r = await this.api.getGroupMembersInfo(ids.slice(i, i + 50));
        for (const p of Object.values(r.profiles ?? {})) {
          const id = String(p.id);
          need.set(id, p.avatar || "");
          if (!this.db.getUser(id)) this.db.putUser({ id, name: p.displayName || p.zaloName, zaloName: p.zaloName, avatar: p.avatar, isFriend: false });
        }
      } catch (e) { this.log.warn("mosaic members", e.message); }
    }
    for (const gv of views) {
      if (gv.avatar) { delete gv.avatarMosaic; continue; }
      const mids = (gv.members.length ? gv.members.map((m) => m.id) : gv.memberIds).slice(0, 4);
      gv.avatarMosaic = mids.map((id) => gv.members.find((m) => m.id === id)?.avatar || need.get(id) || this.db.getUser(id)?.avatar || "");
    }
  }

  async refreshFlags() {
    const { api, db } = this;
    const [pin, hidden, labels, unread] = await Promise.all([
      api.getPinConversations().catch(() => ({ conversations: [] })),
      api.getHiddenConversations().catch(() => ({ threads: [] })),
      api.getLabels().catch(() => ({ labelData: [] })),
      api.getUnreadMark().catch(() => ({ data: { convsGroup: [], convsUser: [] } })),
    ]);
    db.kvSet("labels", labels.labelData ?? []);
    const pinned = new Set((pin.conversations ?? []).map((s) => normalizeThreadRef(s)));
    const hiddenSet = new Set((hidden.threads ?? []).map((t) => `${t.is_group ? 1 : 0}:${t.thread_id}`));
    const labelMap = new Map();
    for (const l of labels.labelData ?? []) for (const c of l.conversations ?? []) {
      const k = normalizeThreadRef(c);
      if (!labelMap.has(k)) labelMap.set(k, []);
      labelMap.get(k).push(l.id);
    }
    const unreadMark = new Set([
      ...(unread.data?.convsUser ?? []).map((u) => `0:${u.id}`),
      ...(unread.data?.convsGroup ?? []).map((u) => `1:${u.id}`),
    ]);
    db.tx(() => {
      for (const k of new Set([...pinned, ...hiddenSet, ...labelMap.keys(), ...unreadMark])) this.ensureConversation(k);
      for (const c of db.listConversations()) {
        c.pinned = pinned.has(c.key);
        c.hidden = hiddenSet.has(c.key);
        c.labels = labelMap.get(c.key) ?? [];
        if (unreadMark.has(c.key) && !c.unread) c.unread = 1;
        db.putConversation(c);
      }
    });
  }

  // ---------- hội thoại ----------
  ensureConversation(key, patch = {}) {
    let c = this.db.getConversation(key);
    if (!c) {
      const { type, id } = parseKey(key);
      const base = this.describeThread(type, id);
      c = { key, type, id, name: base.name, avatar: base.avatar, lastTs: 0, unread: 0, pinned: false, muted: false, hidden: false, labels: [] };
    }
    Object.assign(c, patch);
    if (!c.name) c.name = this.describeThread(c.type, c.id).name;
    this.db.putConversation(c);
    return c;
  }

  describeThread(type, id) {
    if (type === 1) { const g = this.db.getGroup(id); return { name: g?.name ?? "Nhóm", avatar: g?.avatar ?? "" }; }
    if (id === this.cloudId) return { name: "My Documents", avatar: "" };
    const u = this.db.getUser(id);
    return { name: u?.name ?? "", avatar: u?.avatar ?? "" };
  }

  /** Conversation đầy đủ cho client (kèm lastMsg, typing, group/user). */
  fullConversation(key) {
    const c = this.db.getConversation(key);
    if (!c) return null;
    const { type, id } = parseKey(key);
    const last = this.db.lastMessage(key);
    if (last) last.reactions = this.db.reactionsOf(last.msgId);
    const typing = [...(this.typing.get(key) ?? [])].filter(([, t]) => Date.now() - t.ts < 6000).map(([uid, t]) => ({ uid, name: t.name, ts: t.ts }));
    const out = { ...c, lastMsg: last ?? undefined, typing: typing.length ? typing : undefined };
    if (type === 1) out.group = this.db.getGroup(id) ?? undefined;
    else out.user = this.db.getUser(id) ?? undefined;
    if (out.group?.avatarMosaic && !out.avatar) out.avatarMosaic = out.group.avatarMosaic;
    if (out.user) delete out.user._updatedAt;
    if (out.group) delete out.group._updatedAt;
    return out;
  }

  listConversations({ hidden = false } = {}) {
    return this.db.listConversations().filter((c) => hidden || !c.hidden).map((c) => this.fullConversation(c.key));
  }

  emitConversation(key) {
    const c = this.fullConversation(key);
    if (c) this.emit("event", { kind: "conversation_update", data: c });
    return c;
  }

  // ---------- user / group lazy ----------
  async getUser(id, { force = false } = {}) {
    const cached = this.db.getUser(id);
    if (cached && !force && Date.now() - (cached._updatedAt ?? 0) < 6 * 3600e3 && cached.zaloName !== undefined && cached.name) { delete cached._updatedAt; return cached; }
    try {
      const r = await this.api.getUserInfo(id);
      const p = r.changed_profiles?.[id];
      if (p) {
        const v = userToView(p, this.friendIds?.has(id) ?? false);
        this.db.putUser(v);
        const key = threadKey(0, id);
        if (this.db.getConversation(key)) this.ensureConversation(key, { name: v.name, avatar: v.avatar });
        return v;
      }
    } catch (e) { this.log.warn("getUserInfo", id, e.message); }
    if (cached) { delete cached._updatedAt; return cached; }
    return { id, name: id === this.cloudId ? "My Documents" : "Người dùng", zaloName: "", avatar: "", isFriend: false };
  }

  async getGroup(id, { force = false } = {}) {
    const cached = this.db.getGroup(id);
    if (cached && !force && cached.members?.length && Date.now() - (cached._updatedAt ?? 0) < 3600e3) { delete cached._updatedAt; return cached; }
    const info = await this.api.getGroupInfo(id);
    const g = info.gridInfoMap?.[id];
    if (!g) return cached ?? null;
    const gv = groupToView(g);
    // hồ sơ thành viên (tên/avatar) — nhóm lớn không có currentMems
    if (!gv.members.length && gv.memberIds.length) {
      const members = [];
      for (let i = 0; i < gv.memberIds.length; i += 50) {
        try {
          const r = await this.api.getGroupMembersInfo(gv.memberIds.slice(i, i + 50));
          for (const p of Object.values(r.profiles ?? {})) {
            members.push({ id: String(p.id), name: p.displayName || p.zaloName, avatar: p.avatar });
            if (!this.db.getUser(String(p.id))) this.db.putUser({ id: String(p.id), name: p.displayName || p.zaloName, zaloName: p.zaloName, avatar: p.avatar, isFriend: false });
          }
        } catch (e) { this.log.warn("members", id, e.message); }
      }
      gv.members = members;
    }
    await this.fillMosaic([gv]);
    this.db.putGroup(gv);
    this.ensureConversation(threadKey(1, id), { name: gv.name, avatar: gv.avatar });
    this.emitConversation(threadKey(1, id));   // client đang mở panel nhóm nhận danh sách thành viên mới
    return gv;
  }

  nameOf(uid) { if (uid === this.myId) return this.me?.name ?? "Tôi"; return this.db.getUser(uid)?.name || ""; }
  avatarOf(uid) { if (uid === this.myId) return this.me?.avatar ?? ""; return this.db.getUser(uid)?.avatar || ""; }

  // ---------- listener ----------
  /**
   * Bắt frame WS Zalo mà zca-js không expose. Hiện dùng cho `clearUnreads` (đọc trên điện thoại / Zalo PC):
   * cmd 504 (1-1) và 524 (nhóm) realtime, cmd 510/511 subCmd 1 (tin offline lúc kết nối) cũng kèm danh sách này.
   * ZA_WS_DUMP=<file> → ghi thêm mọi frame đã giải mã ra file để debug.
   */
  tapWsFrames(l) {
    const ws = l.ws; if (!ws || ws._zaTap) return; ws._zaTap = true;
    // Mạng rớt (đổi NAT/DNS) để lại TCP half-open: không có close nên không reconnect, hub im lặng không nhận tin.
    // Ping WS mỗi 30s, 60s không có pong/khung nào → terminate cho zca-js/closed handler kết nối lại.
    let aliveAt = Date.now();
    ws.on("pong", () => { aliveAt = Date.now(); });
    const watchdog = setInterval(() => {
      if (ws.readyState !== ws.OPEN) return clearInterval(watchdog);
      if (Date.now() - aliveAt > 60_000) { this.log.error("WS Zalo không phản hồi 60s → kết nối lại"); clearInterval(watchdog); return ws.terminate(); }
      try { ws.ping(); } catch {}
    }, 30_000);
    ws.on("close", () => clearInterval(watchdog));
    const orig = ws.onmessage;
    ws.onmessage = async (ev) => {
      aliveAt = Date.now();
      let frame;
      try {
        const d = ev.data;
        if (d instanceof Buffer && d.byteLength > 4) {
          const [version, cmd, subCmd] = [d[0], d.readUInt16LE(1), d[3]];
          const parsed = JSON.parse(new TextDecoder().decode(d.subarray(4)));
          let body = parsed;
          if (typeof parsed.data === "string" && l.cipherKey) { try { body = await decodeEventData(parsed, l.cipherKey); } catch {} }
          frame = { version, cmd, subCmd, body };
          if (process.env.ZA_WS_DUMP) appendFileSync(process.env.ZA_WS_DUMP, JSON.stringify({ t: new Date().toISOString(), ...frame }) + "\n");
        }
      } catch {}
      await orig.call(ws, ev);   // zca-js xử lý trước (lưu tin offline) rồi mới áp clearUnreads
      try {
        const cu = frame?.body?.data?.clearUnreads;
        if (Array.isArray(cu) && cu.length && [504, 524, 510, 511].includes(frame.cmd)) this.onClearUnreads(cu, frame.cmd === 504 || frame.cmd === 524);
      } catch (e) { this.log.warn("clearUnreads", e.message); }
    };
  }

  /** requestOldMessages không trả tin nhóm lỡ lúc WS chết → kéo trang mới nhất từng nhóm, lưu tin sau mốc tin cuối hub có. */
  async backfillGroups() {
    const convs = this.db.listConversations();
    const since = Math.max(0, ...convs.map((c) => c.lastTs ?? 0)) - 10 * 60_000;
    let n = 0;
    for (const c of convs.filter((c) => c.type === 1)) {
      try {
        const r = await this.api.getCloudMessage(c.id);
        const msgs = (r.groupMsgs ?? []).filter((m) => Number(m.data.ts) > since && !this.db.getMessage(String(m.data.msgId)));
        msgs.sort((a, b) => Number(a.data.ts) - Number(b.data.ts));
        for (const m of msgs) await this.onMessage(m, { old: true });
        n += msgs.length;
      } catch (e) { if (!/Stop retry/.test(e.message)) this.log.warn("backfill", c.id, e.message); }
    }
    if (n) this.log.info(`Kéo bù ${n} tin nhóm`);
  }

  /** Mình đã đọc tới lastMsgId ở thiết bị khác → hết unread nếu tin cuối ≤ lastMsgId (msgId Zalo tăng dần). */
  onClearUnreads(list, live) {
    for (const u of list) {
      const key = threadKey(u.isGroup ? 1 : 0, String(u.idTo));
      const conv = this.db.getConversation(key);
      if (!conv) continue;
      const last = this.db.lastMessage(key);
      let readAll = true;
      try { if (last && BigInt(last.msgId) > BigInt(u.lastMsgId)) readAll = false; } catch { readAll = !last || last.msgId === String(u.lastMsgId); }
      const seenMsg = this.db.getMessage(String(u.lastMsgId));
      const seenTs = seenMsg?.ts ?? (live && readAll ? Date.now() : null);
      if (seenTs && seenTs > (this.db.kvGet("lastSeenTs:" + key) ?? 0)) this.db.kvSet("lastSeenTs:" + key, seenTs);
      const unread = readAll ? 0 : seenTs ? this.db.countUnreadAfter(key, this.myId, seenTs) : conv.unread;
      if (unread !== conv.unread) { this.ensureConversation(key, { unread }); this.emitConversation(key); }
    }
  }

  attachListener() {
    const l = this.api.listener;
    l.on("connected", () => { this.connected = true; this.emit("event", { kind: "presence", data: { hubConnected: true } }); this.log.info("WS Zalo connected");
      // kéo tin offline
      try { l.requestOldMessages(ThreadType.User); l.requestOldMessages(ThreadType.Group); } catch (e) { this.log.warn(e.message); }
      this.tapWsFrames(l);
      this.backfillGroups().catch((e) => this.log.warn("backfill", e.message));
    });
    l.on("disconnected", (code, reason) => { this.connected = false; this.emit("event", { kind: "presence", data: { hubConnected: false, reason: `${code} ${reason}` } }); });
    l.on("closed", (code, reason) => {
      this.connected = false;
      this.log.error("WS Zalo closed", code, reason);
      this.emit("event", { kind: "presence", data: { hubConnected: false, reason: `${code} ${reason}` } });
      setTimeout(() => { try { l.start({ retryOnClose: true }); } catch (e) { this.log.error(e.message); } }, 10_000);
    });
    l.on("error", (e) => this.log.error("WS Zalo error", e?.message ?? e));
    l.on("message", (m) => this.onMessage(m).catch((e) => this.log.error("onMessage", e)));
    l.on("old_messages", (msgs) => { for (const m of msgs) this.onMessage(m, { old: true }).catch((e) => this.log.error("old", e)); });
    l.on("undo", (u) => this.onUndo(u));
    l.on("reaction", (r) => this.onReaction(r));
    l.on("old_reactions", (rs) => { for (const r of rs) this.onReaction(r, true); });
    l.on("seen_messages", (arr) => { for (const s of arr) this.onSeen(s); });
    l.on("delivered_messages", (arr) => { for (const s of arr) this.onDelivered(s); });
    l.on("typing", (t) => this.onTyping(t));
    l.on("group_event", (ev) => this.onGroupEvent(ev));
    l.on("friend_event", (ev) => this.onFriendEvent(ev));
    l.on("sync_event", (ev) => this.emit("event", { kind: "sync_progress", data: ev }));
    l.start({ retryOnClose: true });
  }

  async onMessage(m, { old = false } = {}) {
    const { db } = this;
    const d = m.data;
    const key = threadKey(m.type, m.threadId);
    // tin 1-1 tự gửi tới id lạ không phải bạn bè lần đầu = My Documents (cloud)
    if (m.type === 0 && m.isSelf && !this.cloudId && d.idTo === m.threadId && !db.getUser(m.threadId)) {
      this.cloudId = m.threadId; db.kvSet("cloudId", m.threadId);
    }
    if (m.type === 0 && !db.getUser(m.threadId) && m.threadId !== this.cloudId) {
      if (!m.isSelf && d.dName) db.putUser({ id: m.threadId, name: d.dName, zaloName: "", avatar: "", isFriend: false });
      this.getUser(m.threadId).catch(() => {});
    }
    // tin "chat.undo" (từ old_messages) = thông báo thu hồi → đánh dấu tin gốc, không lưu riêng
    if (d.msgType === "chat.undo" && d.content?.globalMsgId) {
      const target = db.getMessage(String(d.content.globalMsgId));
      if (target && !target.undone) { target.undone = true; db.putMessage(target); this.emit("event", { kind: "message_update", data: target }); this.emitConversation(key); }
      return;
    }
    const view = toMessageView(m, { myId: this.myId, resolveName: (u) => this.nameOf(u), resolveAvatar: (u) => this.avatarOf(u) });
    if (m.isSelf) view.fromName = this.me?.name ?? view.fromName;

    // khớp tin optimistic đã gửi từ client
    const existing = db.getMessage(view.msgId);
    const local = existing?.localId ? existing : null;
    if (existing && !local && old) return; // đã có
    view.reactions = db.reactionsOf(view.msgId);
    if (existing) { view.status = existing.status === "sending" ? "sent" : existing.status; view.seenBy = existing.seenBy ?? []; view.undone = existing.undone; }
    if (local) view.localId = local.localId;
    db.putMessage({ ...view, localId: undefined });

    const conv = this.ensureConversation(key);
    const isNewer = view.ts >= (conv.lastTs ?? 0);
    const patch = {};
    if (isNewer) patch.lastTs = view.ts;
    if (!m.isSelf && !old && !existing && !this.isThreadActive(key)) patch.unread = (conv.unread ?? 0) + 1;
    if (old && !m.isSelf && !existing && !this.isThreadActive(key) && view.ts > (db.kvGet("lastSeenTs:" + key) ?? 0)) patch.unread = (conv.unread ?? 0) + 1;
    // mình trả lời (kể cả từ thiết bị khác) = đã đọc hết tin trước đó, như Zalo
    if (m.isSelf && isNewer && conv.unread) { patch.unread = 0; db.kvSet("lastSeenTs:" + key, view.ts); }
    if (m.isSelf && conv.draft) patch.draft = null;
    this.ensureConversation(key, patch);

    this.emit("event", { kind: existing ? "message_update" : "message", data: view });
    this.emitConversation(key);
    if (!m.isSelf && !old && !existing && !conv.muted) {
      this.emit("event", { kind: "notify", data: { threadKey: key, title: conv.name || view.fromName, body: (m.type === 1 ? view.fromName + ": " : "") + previewText(view), icon: conv.avatar || view.fromAvatar || "", msgId: view.msgId } });
    }
    if (m.type === 1 && !m.isSelf) this.clearTyping(key, view.from);
  }

  onUndo(u) {
    const key = threadKey(u.isGroup ? 1 : 0, u.threadId);
    const msgId = String(u.data.content.globalMsgId);
    const m = this.db.getMessage(msgId);
    if (m) { m.undone = true; this.db.putMessage(m); this.emit("event", { kind: "message_update", data: m }); }
    this.emitConversation(key);
  }

  onReaction(r, old = false) {
    const uid = String(r.data.uidFrom);
    const icon = r.data.content?.rType === -1 || !r.data.content?.rIcon ? "" : r.data.content.rIcon;
    for (const rm of r.data.content?.rMsg ?? []) {
      const msgId = String(rm.gMsgID);
      this.db.setReaction(msgId, uid, icon);
      const m = this.db.getMessage(msgId);
      if (m) { m.reactions = this.db.reactionsOf(msgId); this.db.putMessage(m); if (!old) this.emit("event", { kind: "message_update", data: m }); }
    }
  }

  onSeen(s) {
    const key = threadKey(s.type, s.threadId);
    if (s.type === 0) {
      // người kia đã xem tới msgId → mọi tin mình gửi trước đó = seen
      for (const m of this.db.messagesFromSenderUpTo(key, this.myId, String(s.data.msgId))) {
        if (m.status !== "seen") { m.status = "seen"; this.db.putMessage(m); this.emit("event", { kind: "message_update", data: m }); }
      }
      this.emit("event", { kind: "seen", data: { threadKey: key, msgId: String(s.data.msgId), uids: [s.threadId] } });
    } else {
      const m = this.db.getMessage(String(s.data.msgId));
      const uids = (s.data.seenUids ?? []).map(String);
      if (m) { m.seenBy = [...new Set([...(m.seenBy ?? []), ...uids])]; if (m.isSelf) m.status = "seen"; this.db.putMessage(m); this.emit("event", { kind: "message_update", data: m }); }
      this.emit("event", { kind: "seen", data: { threadKey: key, msgId: String(s.data.msgId), uids } });
    }
  }

  onDelivered(s) {
    const m = this.db.getMessage(String(s.data.msgId));
    if (m && m.isSelf && m.status === "sent") { m.status = "delivered"; this.db.putMessage(m); this.emit("event", { kind: "message_update", data: m }); }
  }

  onTyping(t) {
    const key = threadKey(t.type, t.threadId);
    const uid = String(t.data.uid);
    if (!this.typing.has(key)) this.typing.set(key, new Map());
    this.typing.get(key).set(uid, { name: this.nameOf(uid), ts: Date.now() });
    this.emit("event", { kind: "typing", data: { threadKey: key, uid, name: this.nameOf(uid) } });
    setTimeout(() => this.clearTyping(key, uid, true), 6000);
  }
  clearTyping(key, uid, onlyIfStale = false) {
    const t = this.typing.get(key);
    if (!t?.has(uid)) return;
    if (onlyIfStale && Date.now() - t.get(uid).ts < 5500) return;
    t.delete(uid);
    this.emitConversation(key);
  }

  async onGroupEvent(ev) {
    const gid = String(ev.data?.groupId ?? "");
    this.emit("event", { kind: "group_event", data: { ...ev, threadKey: gid ? threadKey(1, gid) : null } });
    if (!gid) return;
    try {
      if (["leave", "remove_member"].includes(ev.type) && ev.isSelf) { this.db.deleteGroup(gid); this.db.deleteConversation(threadKey(1, gid)); this.emit("event", { kind: "conversations_reset", data: null }); return; }
      await this.getGroup(gid, { force: true });
      this.emitConversation(threadKey(1, gid));
    } catch (e) { this.log.warn("group_event", e.message); }
  }

  async onFriendEvent(ev) {
    this.emit("event", { kind: "friend_event", data: ev });
    this.refreshFriends().catch(() => {});
  }

  // ---------- trạng thái client ----------
  setActive(clientId, { threadKey: key, focused }) {
    this.actives ??= new Map();
    this.actives.set(clientId, { threadKey: key, focused: !!focused });
  }
  removeClient(clientId) { this.actives?.delete(clientId); }
  isThreadActive(key) { for (const a of this.actives?.values() ?? []) if (a.focused && a.threadKey === key) return true; return false; }
  activeClients() { return [...(this.actives?.entries() ?? [])]; }

  // ---------- hành động ----------
  threadType(key) { return parseKey(key).type === 1 ? ThreadType.Group : ThreadType.User; }

  async sendText(key, { text, styles, mentions, quote, urgency }) {
    const { id } = parseKey(key);
    const localId = `local-${Date.now()}-${++this.localSeq}`;
    const now = Date.now();
    const view = {
      msgId: localId, cliMsgId: localId, localId, threadKey: key, from: this.myId, fromName: this.me?.name ?? "", fromAvatar: this.me?.avatar,
      isSelf: true, ts: now, kind: "text", text, styles, mentions, reactions: [], status: "sending", seenBy: [], undone: false, deleted: false,
    };
    let q;
    if (quote?.msgId) {
      const qm = this.db.getMessage(String(quote.msgId));
      if (qm?.raw) { q = qm.raw; view.quote = { msgId: qm.msgId, cliMsgId: qm.cliMsgId, from: qm.from, fromName: qm.fromName, text: previewText(qm), kind: qm.kind, thumb: qm.media?.thumb }; }
    }
    this.db.putMessage(view);
    this.ensureConversation(key, { lastTs: now, draft: null });
    this.emit("event", { kind: "message", data: view });
    this.emitConversation(key);
    try {
      // tin chỉ là 1 URL (không quote/style) → gửi dạng link có preview như Zalo Web (parselink + message/link); lỗi thì gửi text thường
      const lone = !q && !styles?.length && /^https?:\/\/\S+$/i.test(text.trim()) ? text.trim() : null;
      if (lone) {
        try { const r = await this.api.sendLink({ link: lone, msg: "" }, id, this.threadType(key)); return this.resolveLocal(localId, String(r.msgId ?? ""), view); }
        catch (e) { this.log.warn("sendLink", e.message); }
      }
      const r = await this.api.sendMessage({ msg: text, styles, mentions, quote: q, urgency }, id, this.threadType(key));
      const msgId = String(r.message?.msgId ?? r.attachment?.[0]?.msgId ?? "");
      return this.resolveLocal(localId, msgId, view);
    } catch (e) { return this.failLocal(localId, view, e); }
  }

  /** Gửi danh thiếp Zalo của 1 người (zca-js tự lấy QR + số điện thoại nếu có). */
  async sendCard(key, userId) {
    const { id } = parseKey(key);
    const u = this.db.getUser(String(userId));
    const r = await this.api.sendCard({ userId: String(userId), phoneNumber: u?.phone || undefined }, id, this.threadType(key));
    return { msgId: String(r.msgId) };
  }

  /** Sau khi Zalo trả msgId thật: gộp với tin echo (nếu đã về) hoặc đổi id. */
  resolveLocal(localId, msgId, view) {
    const echo = msgId ? this.db.getMessage(msgId) : null;
    this.db.deleteMessage(localId);
    let out;
    if (echo) out = { ...echo, localId, status: echo.status === "sending" ? "sent" : echo.status };
    else out = { ...view, msgId: msgId || localId, status: "sent" };
    this.db.putMessage({ ...out, localId: undefined });
    this.emit("event", { kind: "message_update", data: out });
    return out;
  }
  failLocal(localId, view, e) {
    this.log.error("send fail", e.message);
    const out = { ...view, status: "failed" };
    this.db.putMessage(out);
    this.emit("event", { kind: "message_update", data: out });
    return out;
  }

  async sendFiles(key, files, caption = "", mentions = undefined) {
    const mentionsOk = this.threadType(key) === ThreadType.Group && Array.isArray(mentions) && mentions.length ? mentions : undefined;   // chỉ nhóm mới có @
    const { id } = parseKey(key);
    const type = this.threadType(key);
    const results = [];
    const isImage = (f) => /^image\/(jpeg|png|webp|gif)$/.test(f.mimeType) || /\.(jpe?g|png|webp|gif)$/i.test(f.filename);
    const isVideo = (f) => /^video\//.test(f.mimeType) || /\.(mp4|mov|webm|mkv)$/i.test(f.filename);
    const images = files.filter(isImage), others = files.filter((f) => !isImage(f));
    const localViews = [];
    for (const f of files) {
      const localId = `local-${Date.now()}-${++this.localSeq}`;
      const v = { msgId: localId, cliMsgId: localId, localId, threadKey: key, from: this.myId, fromName: this.me?.name ?? "", fromAvatar: this.me?.avatar, isSelf: true, ts: Date.now(),
        kind: isImage(f) ? "photo" : isVideo(f) ? "video" : "file", text: isImage(f) ? caption : f.filename, mentions: isImage(f) && caption ? mentionsOk : undefined, media: { url: "", fileName: f.filename, fileSize: f.data.length, ext: f.filename.split(".").pop() },
        reactions: [], status: "sending", seenBy: [], undone: false, deleted: false };
      this.db.putMessage(v); this.emit("event", { kind: "message", data: v }); localViews.push(v);
    }
    this.ensureConversation(key, { lastTs: Date.now() }); this.emitConversation(key);
    const toSource = (f) => ({ data: f.data, filename: f.filename, metadata: { totalSize: f.data.length, width: f.width, height: f.height } });
    try {
      if (images.length) {
        // 1 ảnh: caption + mentionInfo đi cùng ảnh; nhiều ảnh: zca-js tự tách text (kèm mentions) rồi gửi ảnh
        const r = await this.api.sendMessage({ msg: caption, mentions: mentionsOk, attachments: images.map(toSource) }, id, type);
        r.attachment.forEach((a, i) => { const v = localViews[files.indexOf(images[i])]; results.push(this.resolveLocal(v.localId, String(a.msgId), v)); });
      }
      for (const f of others) {
        const v = localViews[files.indexOf(f)];
        try {
          const r = await this.api.sendMessage({ msg: "", attachments: toSource(f) }, id, type);
          results.push(this.resolveLocal(v.localId, String(r.attachment?.[0]?.msgId ?? r.message?.msgId ?? ""), v));
        } catch (e) { results.push(this.failLocal(v.localId, v, e)); }
      }
    } catch (e) { for (const v of localViews) if (!results.find((r) => r.localId === v.localId)) results.push(this.failLocal(v.localId, v, e)); }
    return results;
  }

  async sendSticker(key, { id: stickerId, cateId, type }) {
    const { id } = parseKey(key);
    const r = await this.api.sendSticker({ id: Number(stickerId), cateId: Number(cateId), type: Number(type ?? 0) }, id, this.threadType(key));
    return { msgId: String(r.msgId) };
  }

  async markSeen(key, msgIds) {
    const { id, type } = parseKey(key);
    const msgs = (msgIds?.length ? msgIds.map((m) => this.db.getMessage(String(m))) : [this.db.lastMessage(key)]).filter((m) => m?.raw && !m.isSelf);
    if (msgs.length) {
      const params = msgs.map((m) => ({ msgId: m.raw.msgId, cliMsgId: m.raw.cliMsgId, uidFrom: m.raw.uidFrom, idTo: m.raw.idTo, msgType: m.raw.msgType, st: m.raw.st, at: m.raw.at, cmd: m.raw.cmd, ts: m.raw.ts }));
      await this.api.sendSeenEvent(params, this.threadType(key)).catch((e) => this.log.warn("seen", e.message));
    }
    const last = this.db.lastMessage(key);
    this.db.kvSet("lastSeenTs:" + key, last?.ts ?? Date.now());
    const conv = this.db.getConversation(key);
    if (conv?.unread) { await this.api.removeUnreadMark(id, type === 1 ? ThreadType.Group : ThreadType.User).catch(() => {}); }
    this.ensureConversation(key, { unread: 0 });
    return this.emitConversation(key);
  }

  async setDraft(key, text) { this.ensureConversation(key, { draft: text || null }); return this.emitConversation(key); }
  async typingTo(key) { const { id } = parseKey(key); await this.api.sendTypingEvent(id, this.threadType(key)); }

  async setPinned(key, pinned) { const { id } = parseKey(key); await this.api.setPinnedConversations(!!pinned, id, this.threadType(key)); this.ensureConversation(key, { pinned: !!pinned }); return this.emitConversation(key); }
  async setMuted(key, muted, duration = -1) {
    const { id } = parseKey(key);
    await this.api.setMute({ duration, action: muted ? 1 : 3 }, id, this.threadType(key));
    this.ensureConversation(key, { muted: !!muted }); return this.emitConversation(key);
  }
  async setHidden(key, hidden) { const { id } = parseKey(key); await this.api.setHiddenConversations(!!hidden, id, this.threadType(key)); this.ensureConversation(key, { hidden: !!hidden }); return this.emitConversation(key); }
  async setUnread(key, unread) {
    const { id } = parseKey(key); const t = this.threadType(key);
    if (unread) await this.api.addUnreadMark(id, t); else await this.api.removeUnreadMark(id, t);
    this.ensureConversation(key, { unread: unread ? Math.max(1, this.db.getConversation(key)?.unread ?? 0) : 0 }); return this.emitConversation(key);
  }
  async setLabels(key, labels) {
    const all = this.db.kvGet("labels") ?? [];
    const ref = parseKey(key).type === 1 ? `g${parseKey(key).id}` : `u${parseKey(key).id}`;
    for (const l of all) { l.conversations = (l.conversations ?? []).filter((c) => normalizeThreadRef(c) !== key); if (labels.includes(l.id)) l.conversations.push(ref); }
    const r = await this.api.updateLabels({ labelData: all, version: this.db.kvGet("labelsVersion") ?? 0 });
    this.db.kvSet("labels", r.labelData ?? all); this.db.kvSet("labelsVersion", r.version);
    this.ensureConversation(key, { labels }); return this.emitConversation(key);
  }
  async deleteChat(key) {
    const { id } = parseKey(key);
    const last = this.db.lastMessage(key);
    if (last?.raw) await this.api.deleteChat({ ownerId: last.raw.uidFrom, cliMsgId: last.raw.cliMsgId, globalMsgId: last.raw.msgId }, id, this.threadType(key));
    this.db.raw.prepare(`DELETE FROM messages WHERE threadKey = ?`).run(key);
    this.ensureConversation(key, { lastTs: 0, unread: 0 }); return this.emitConversation(key);
  }

  async react(msgId, icon) {
    const m = this.db.getMessage(String(msgId));
    if (!m) throw new Error("Không có tin " + msgId);
    const { id, type } = parseKey(m.threadKey);
    const dest = { data: { msgId: m.msgId, cliMsgId: m.cliMsgId }, threadId: id, type: type === 1 ? ThreadType.Group : ThreadType.User };
    await this.api.addReaction(icon ? icon : { rType: -1, source: 6, icon: "" }, dest);
    this.db.setReaction(m.msgId, this.myId, icon);
    m.reactions = this.db.reactionsOf(m.msgId); this.db.putMessage(m);
    this.emit("event", { kind: "message_update", data: m });
    return m;
  }
  async undo(msgId) {
    const m = this.db.getMessage(String(msgId));
    if (!m) throw new Error("Không có tin " + msgId);
    const { id } = parseKey(m.threadKey);
    await this.api.undo({ msgId: m.msgId, cliMsgId: m.cliMsgId }, id, this.threadType(m.threadKey));
    m.undone = true; this.db.putMessage(m);
    this.emit("event", { kind: "message_update", data: m }); this.emitConversation(m.threadKey);
    return m;
  }
  async deleteMessage(msgId, onlyMe = true) {
    const m = this.db.getMessage(String(msgId));
    if (!m) throw new Error("Không có tin " + msgId);
    const { id } = parseKey(m.threadKey);
    await this.api.deleteMessage({ data: { cliMsgId: m.cliMsgId, msgId: m.msgId, uidFrom: m.from }, threadId: id, type: this.threadType(m.threadKey) }, onlyMe);
    m.deleted = true; this.db.putMessage(m);
    this.emit("event", { kind: "message_update", data: m }); this.emitConversation(m.threadKey);
    return m;
  }
  async forward(msgId, toKeys) {
    const m = this.db.getMessage(String(msgId));
    if (!m) throw new Error("Không có tin " + msgId);
    const out = [];
    for (const key of toKeys) {
      if (m.kind === "text") out.push(await this.sendText(key, { text: m.text ?? "" }));
      else if (m.kind === "sticker" && m.sticker) out.push(await this.sendSticker(key, m.sticker));
      else {
        const { id } = parseKey(key);
        const r = await this.api.forwardMessage({ message: m.text ?? "", reference: { id: m.msgId, ts: m.ts, logSrcType: 1, fwLvl: 1 } }, [id], this.threadType(key));
        out.push(r);
      }
    }
    return out;
  }

  // ---------- sticker ----------
  async stickerCategories() {
    const cached = this.db.kvGet("stickerCategories");
    if (cached?.list?.length && Date.now() - cached.at < 24 * 3600e3) return cached.list;
    // getStickerCategories chỉ trả dataUrl → tải về (gzip) để có danh sách bộ sticker
    const cats = await this.api.getStickerCategories();
    let all = cats.data ?? [];
    if (!all.length && cats.dataUrl) {
      const r = await fetch(cats.dataUrl.replace(/^http:/, "https:"));
      const buf = Buffer.from(await r.arrayBuffer());
      try { all = JSON.parse(gunzipSync(buf).toString("utf8")); } catch { all = JSON.parse(buf.toString("utf8")); }
    }
    const ex = new Set(cats.exCateIds ?? []);
    const list = all
      .filter((c) => c && !ex.has(c.id) && c.status === 0 && c.is_hidden !== 1)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((c) => ({ id: c.id, name: c.name, thumbUrl: c.thumbImg || c.thumbUrl || c.iconPreview || "", iconUrl: c.iconUrl || c.iconPreview || "", total: c.totalImage }));
    this.db.kvSet("stickerCategories", { at: Date.now(), list });
    return list;
  }
  async stickersOfCategory(cateId) {
    const list = await this.api.getStickerCategoryDetail(Number(cateId));
    const out = list.map(stickerToView);
    this.db.tx(() => { for (const s of out) this.db.putSticker(s); });
    return out;
  }
  async searchStickers(q) {
    const basics = await this.api.searchSticker(q, 30);
    return this.stickerDetails(basics.map((b) => b.sticker_id));
  }
  async stickerDetails(ids) {
    const out = [], missing = [];
    for (const id of ids) { const s = this.db.getSticker(id); s ? out.push(s) : missing.push(id); }
    if (missing.length) {
      const list = await this.api.getStickersDetail(missing);
      this.db.tx(() => { for (const s of list) { const v = stickerToView(s); this.db.putSticker(v); out.push(v); } });
    }
    return out;
  }

  // ---------- lịch sử ----------
  async messages(key, { before = Number.MAX_SAFE_INTEGER, limit = 50 } = {}) {
    let list = this.db.listMessages(key, before, limit);
    const { type, id } = parseKey(key);
    if (type === 1 && list.length < limit) {
      // nhóm: thử kéo thêm từ Zalo (getGroupChatHistory đã 404; getCloudMessage chỉ có với nhóm bật lưu trữ)
      const oldest = list[0];
      const tried = "histTried:" + key + ":" + (oldest?.msgId ?? "");
      if (!this.db.kvGet(tried)) {
        this.db.kvSet(tried, Date.now());
        try {
          const r = await this.api.getCloudMessage(id, oldest?.msgId, { isOld: true });
          const msgs = r.groupMsgs ?? [];
          this.db.tx(() => { for (const gm of msgs) {
            const view = toMessageView(gm, { myId: this.myId, resolveName: (u) => this.nameOf(u), resolveAvatar: (u) => this.avatarOf(u) });
            if (!this.db.getMessage(view.msgId)) this.db.putMessage(view);
          } });
          if (msgs.length) list = this.db.listMessages(key, before, limit);
        } catch (e) { this.log.warn("history", id, e.message); }
      }
    }
    for (const m of list) m.reactions = this.db.reactionsOf(m.msgId);
    await this.fillStickers(list);
    return { messages: list, hasMore: list.length >= limit };
  }
  async fillStickers(list) {
    const need = list.filter((m) => m.sticker && !m.sticker.url).map((m) => m.sticker.id);
    if (!need.length) return;
    try {
      const det = await this.stickerDetails([...new Set(need)]);
      const by = new Map(det.map((s) => [s.id, s]));
      for (const m of list) if (m.sticker && by.has(m.sticker.id)) { const s = by.get(m.sticker.id); m.sticker = { ...m.sticker, url: s.url, webp: s.webp }; this.db.putMessage(m); }
    } catch (e) { this.log.warn("stickers", e.message); }
  }

  async syncFromPhone(opts = {}) {
    const r = await this.api.syncMessages({ ...opts, onProgress: (p) => this.emit("event", { kind: "sync_progress", data: p }) });
    const convs = (r.conversations ?? []).filter((c) => c.threadId);
    // hồ sơ người gửi chưa biết (người lạ, thành viên nhóm) → tên/avatar đúng ngay khi lưu
    const unknown = new Set();
    for (const c of convs) {
      if (c.type === 0 && !this.db.getUser(String(c.threadId))?.name) unknown.add(String(c.threadId));
      for (const sm of c.messages ?? []) { const u = String(sm.uidFrom ?? this.myId); if (u !== this.myId && !this.db.getUser(u)?.name) unknown.add(u); }
    }
    await this.fetchUsers([...unknown]);
    let n = 0; const stickers = [];
    this.db.tx(() => {
      for (const c of convs) {
        const key = threadKey(c.type, c.threadId);
        for (const sm of c.messages ?? []) {
          const ex = this.db.getMessage(String(sm.msgId));
          if (ex && !ex.raw?._sync && typeof ex.raw?.msgType !== "number") continue; // tin đã nhận live giữ nguyên
          const m = syncedToMessage(c, sm, this.myId);
          const view = toMessageView(m, { myId: this.myId, resolveName: (u) => this.nameOf(u), resolveAvatar: (u) => this.avatarOf(u) });
          if (m.isSelf) { view.fromName = this.me?.name ?? view.fromName; view.status = sm.status === 5 ? "seen" : sm.status === 4 ? "delivered" : "sent"; }
          if (m._recalled) { view.undone = true; view.text = ""; }
          if (ex) { view.reactions = ex.reactions ?? []; view.seenBy = ex.seenBy ?? []; }
          if (view.sticker) stickers.push(view);
          this.db.putMessage(view); n++;
        }
        this.ensureConversation(key, { lastTs: Math.max(c.lastTs ?? 0, this.db.getConversation(key)?.lastTs ?? 0) });
      }
    });
    this.fillStickers(stickers).then(() => { this.db.tx(() => { for (const v of stickers) this.db.putMessage(v); }); }).catch((e) => this.log.warn("sync stickers", e.message));
    this.emit("event", { kind: "conversations_reset", data: null });
    return { imported: n, errors: r.errors ?? [] };
  }

  /** getUserInfo theo lô cho danh sách uid chưa có hồ sơ. */
  async fetchUsers(ids) {
    for (let i = 0; i < ids.length; i += 50) {
      try {
        const r = await this.api.getUserInfo(ids.slice(i, i + 50));
        for (const [id, p] of Object.entries(r.changed_profiles ?? {})) {
          const v = userToView(p, this.friendIds?.has(id) ?? false);
          this.db.putUser(v);
          const key = threadKey(0, id);
          if (this.db.getConversation(key)) this.ensureConversation(key, { name: v.name, avatar: v.avatar });
        }
      } catch (e) { this.log.warn("fetchUsers", e.message); }
    }
  }

  search(q) {
    const ql = q.toLowerCase();
    const conversations = this.listConversations({ hidden: true }).filter((c) => c.name.toLowerCase().includes(ql)).slice(0, 20);
    const users = this.db.listUsers().filter((u) => u.isFriend && (u.name?.toLowerCase().includes(ql) || u.zaloName?.toLowerCase().includes(ql) || u.phone?.includes(q))).slice(0, 20);
    const messages = this.db.searchMessages(q, 30);
    return { conversations, users, messages };
  }
}

/** Zalo ghi hội thoại dạng "u<uid>"/"g<gid>" ở pin/label. */
function normalizeThreadRef(s) {
  s = String(s);
  if (s.startsWith("g")) return `1:${s.slice(1)}`;
  if (s.startsWith("u")) return `0:${s.slice(1)}`;
  return s.includes(":") ? s : `0:${s}`;
}
