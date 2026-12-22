// Mock hub để dev/test client khi server thật chưa sẵn. Chạy: node mock/server.mjs (port 8787)
import http from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT ?? 8787);
const ME = { id: "me", name: "Yanglong", avatar: "", phone: "0901234567", hubConnected: true };

const users = {
  u1: { id: "u1", name: "Nguyễn Văn An", zaloName: "an.nguyen", avatar: "", phone: "0912345678", isFriend: true, isActive: 1 },
  u2: { id: "u2", name: "Trần Thị Bình", zaloName: "binhtran", avatar: "", isFriend: true, lastOnline: Date.now() - 3600e3 },
  u3: { id: "u3", name: "Lê Minh Cường", zaloName: "cuongle", avatar: "", isFriend: true },
  u4: { id: "u4", name: "Phạm Thu Dung", zaloName: "dungpham", avatar: "", isFriend: false },
  u5: { id: "u5", name: "Hoàng Văn Em", zaloName: "emhoang", avatar: "", isFriend: true },
};
const groups = {
  g1: { id: "g1", name: "GOLINE (DEV)", avatar: "", desc: "", creatorId: "u1", adminIds: ["u1"], memberIds: ["me", "u1", "u2", "u3"], totalMember: 4, e2ee: false,
    members: [{ id: "me", name: ME.name, avatar: "" }, ...["u1", "u2", "u3"].map((i) => ({ id: i, name: users[i].name, avatar: "" }))], setting: {} },
  g2: { id: "g2", name: "Gia đình", avatar: "", desc: "", creatorId: "me", adminIds: [], memberIds: ["me", "u2", "u5"], totalMember: 3, e2ee: false,
    members: [{ id: "me", name: ME.name, avatar: "" }, { id: "u2", name: users.u2.name, avatar: "" }, { id: "u5", name: users.u5.name, avatar: "" }], setting: {} },
};

const PIC = (w, h, seed) => `https://picsum.photos/seed/${seed}/${w}/${h}`;
let seq = 1000;
const now = Date.now();
const mk = (threadKey, from, ts, extra) => ({
  msgId: String(seq++), cliMsgId: String(seq), threadKey, from, fromName: from === "me" ? ME.name : users[from]?.name ?? from,
  isSelf: from === "me", ts, kind: "text", reactions: [], status: "seen", seenBy: [], undone: false, deleted: false, ...extra,
});

const messages = {
  "1:g1": [
    mk("1:g1", "u1", now - 86400e3 * 2, { text: "Chào cả nhà, hôm nay deploy bản mới nhé" }),
    mk("1:g1", "u2", now - 86400e3 * 2 + 60e3, { text: "Ok anh, em check log xong rồi", reactions: [{ icon: "/-strong", uids: ["me", "u1"], count: 2 }] }),
    mk("1:g1", "me", now - 86400e3 + 100e3, { text: "@Nguyễn Văn An build Jenkins lỗi rồi anh ơi", mentions: [{ uid: "u1", pos: 0, len: 14 }] }),
    mk("1:g1", "u1", now - 86400e3 + 200e3, { kind: "photo", media: { url: PIC(1200, 800, 11), thumb: PIC(600, 400, 11), width: 1200, height: 800 }, text: "Log đây" }),
    mk("1:g1", "u3", now - 86400e3 + 300e3, { kind: "file", media: { url: "https://example.com/report.xlsx", fileName: "Bao_cao_thang_12.xlsx", fileSize: 234567 } }),
    mk("1:g1", "me", now - 3600e3, { kind: "sticker", sticker: { id: 1, cateId: 1, type: 1, url: "https://picsum.photos/seed/st/130/130" } }),
    mk("1:g1", "u2", now - 3500e3, { kind: "link", text: "https://github.com/YangLongPH/za-hub", link: { href: "https://github.com/YangLongPH/za-hub", title: "YangLongPH/za-hub: Zalo hub", description: "Giữ 1 phiên Zalo Web, fan-out realtime cho nhiều máy", thumb: PIC(200, 200, 5) } }),
    mk("1:g1", "u1", now - 3000e3, { kind: "video", media: { url: "https://example.com/v.mp4", thumb: PIC(560, 360, 7), duration: 83 } }),
    mk("1:g1", "u3", now - 2900e3, { kind: "voice", media: { url: "https://example.com/v.m4a", duration: 12 } }),
    mk("1:g1", "u2", now - 2800e3, { kind: "card", card: { userId: "u5", name: "Hoàng Văn Em", phone: "0988xxx" } }),
    mk("1:g1", "u1", now - 2700e3, { kind: "location", location: { lat: 21.0285, lng: 105.8542, title: "Văn phòng - Hoàn Kiếm, Hà Nội" } }),
    mk("1:g1", "u3", now - 2600e3, { kind: "undo", undone: true }),
    mk("1:g1", "u1", now - 2500e3, { kind: "system", text: "Nguyễn Văn An đã thêm Hoàng Văn Em vào nhóm" }),
    mk("1:g1", "me", now - 1200e3, { text: "Tin nhắn đậm, nghiêng, gạch chân và màu đỏ", styles: [{ start: 10, len: 3, st: "b" }, { start: 15, len: 6, st: "i" }, { start: 23, len: 9, st: "u" }, { start: 36, len: 6, st: "c_db342e" }] }),
    mk("1:g1", "u2", now - 600e3, { text: "Trả lời tin của anh", quote: { msgId: "1002", cliMsgId: "1002", from: "me", fromName: ME.name, text: "@Nguyễn Văn An build Jenkins lỗi rồi anh ơi", kind: "text" } }),
    mk("1:g1", "me", now - 60e3, { text: "Ok để mình xem\nDòng 2 của tin", status: "delivered" }),
  ],
  "0:u1": [
    mk("0:u1", "u1", now - 7200e3, { text: "Anh gửi file rồi nhé" }),
    mk("0:u1", "me", now - 7100e3, { text: "Cảm ơn anh", status: "seen" }),
    mk("0:u1", "u1", now - 300e3, { kind: "photo", media: { url: PIC(800, 1000, 21), thumb: PIC(400, 500, 21), width: 800, height: 1000 } }),
  ],
  "0:u2": [mk("0:u2", "u2", now - 86400e3 * 3, { text: "Mai họp 9h nhé" }), mk("0:u2", "me", now - 86400e3 * 3 + 1000, { text: "Ok", status: "seen" })],
  "0:me": [mk("0:me", "me", now - 86400e3 * 5, { text: "Ghi chú: mật khẩu wifi 12345678" })],
  "1:g2": [mk("1:g2", "u5", now - 86400e3 * 10, { text: "Cuối tuần về quê không?" })],
};
// nhiều tin để test scroll
for (let i = 0; i < 80; i++) messages["0:u3"] = [...(messages["0:u3"] ?? []), mk("0:u3", i % 3 ? "u3" : "me", now - 86400e3 * 4 - (80 - i) * 120e3, { text: `Tin số ${i + 1}` })];

const convs = {};
const upsertConv = (key) => {
  const [type, id] = [Number(key[0]), key.slice(2)];
  const list = messages[key] ?? [];
  const last = list[list.length - 1];
  const prev = convs[key] ?? { unread: 0, pinned: key === "1:g1", muted: key === "0:u2", hidden: false, labels: key === "1:g1" ? [1] : [] };
  convs[key] = {
    ...prev, key, type, id,
    name: type ? groups[id].name : id === "me" ? "Cloud của tôi" : users[id].name,
    avatar: "", lastMsg: last, lastTs: last?.ts ?? 0,
    group: type ? groups[id] : undefined, user: type ? undefined : users[id],
  };
  return convs[key];
};
for (const k of Object.keys(messages)) upsertConv(k);
convs["0:u1"].unread = 2; convs["1:g1"].unread = 1; convs["0:u3"].draft = "nháp chưa gửi";

const clients = new Set();
const broadcast = (kind, data) => { const f = JSON.stringify({ kind, data }); for (const c of clients) c.readyState === 1 && c.send(f); };
const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = async (req) => { let s = ""; for await (const c of req) s += c; try { return s ? JSON.parse(s) : {}; } catch { return { raw: s }; } };

const stickers = Array.from({ length: 24 }, (_, i) => ({ id: 100 + i, cateId: 1, type: 1, text: `sticker ${i}`, url: PIC(130, 130, 500 + i) }));

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const p = u.pathname;
  const body = req.method === "POST" ? await readBody(req) : {};
  const m = (re) => p.match(re);
  let x;
  if (p === "/api/me") return json(res, 200, ME);
  if (p === "/api/conversations") return json(res, 200, Object.values(convs).filter((c) => u.searchParams.get("hidden") || !c.hidden));
  if ((x = m(/^\/api\/conversations\/([^/]+)\/messages$/))) {
    const key = decodeURIComponent(x[1]); const before = Number(u.searchParams.get("before") || 0); const limit = Number(u.searchParams.get("limit") || 50);
    let list = (messages[key] ?? []).filter((mm) => !before || mm.ts < before);
    const hasMore = list.length > limit; list = list.slice(-limit);
    return json(res, 200, { messages: list, hasMore });
  }
  if ((x = m(/^\/api\/conversations\/([^/]+)\/media$/))) {
    const key = decodeURIComponent(x[1]); const kind = u.searchParams.get("kind");
    return json(res, 200, (messages[key] ?? []).filter((mm) => (kind === "photo" ? ["photo", "video"].includes(mm.kind) : mm.kind === kind)));
  }
  if ((x = m(/^\/api\/conversations\/([^/]+)\/send$/))) {
    const key = decodeURIComponent(x[1]);
    const q = body.quote ? (messages[key] ?? []).find((mm) => mm.msgId === body.quote.msgId) : null;
    const msg = mk(key, "me", Date.now(), { text: body.text, mentions: body.mentions, status: "sending", quote: q ? { msgId: q.msgId, cliMsgId: q.cliMsgId, from: q.from, fromName: q.fromName, text: q.text ?? "", kind: q.kind } : undefined });
    (messages[key] ??= []).push(msg); broadcast("message", msg); broadcast("conversation_update", upsertConv(key));
    setTimeout(() => { msg.status = "sent"; broadcast("message_update", msg); }, 400);
    setTimeout(() => { msg.status = "seen"; broadcast("message_update", msg); }, 2500);
    // giả lập người kia trả lời
    if (!key.endsWith(":me")) setTimeout(() => {
      const from = key.startsWith("1:") ? groups[key.slice(2)].memberIds.find((i) => i !== "me") : key.slice(2);
      broadcast("typing", { threadKey: key, uid: from, name: users[from]?.name });
      setTimeout(() => { const r = mk(key, from, Date.now(), { text: `Đã nhận: "${body.text}"` }); messages[key].push(r); broadcast("message", r); broadcast("conversation_update", upsertConv(key)); }, 1500);
    }, 1000);
    return json(res, 200, msg);
  }
  if ((x = m(/^\/api\/conversations\/([^/]+)\/upload$/))) {
    const key = decodeURIComponent(x[1]);
    const msg = mk(key, "me", Date.now(), { kind: "photo", media: { url: PIC(800, 600, Date.now() % 1000), width: 800, height: 600 }, status: "sent" });
    (messages[key] ??= []).push(msg); broadcast("message", msg); broadcast("conversation_update", upsertConv(key));
    return json(res, 200, [msg]);
  }
  if ((x = m(/^\/api\/conversations\/([^/]+)\/sticker$/))) {
    const key = decodeURIComponent(x[1]);
    const msg = mk(key, "me", Date.now(), { kind: "sticker", sticker: { ...body, url: PIC(130, 130, 500 + (body.id % 24)) }, status: "sent" });
    (messages[key] ??= []).push(msg); broadcast("message", msg); broadcast("conversation_update", upsertConv(key));
    return json(res, 200, msg);
  }
  if ((x = m(/^\/api\/conversations\/([^/]+)\/(seen|typing|draft|pin|mute|hide|labels|delete|unread)$/))) {
    const key = decodeURIComponent(x[1]); const c = convs[key]; if (!c) return json(res, 404, { error: "no conv" });
    const act = x[2];
    if (act === "seen") c.unread = 0;
    if (act === "draft") c.draft = body.text || undefined;
    if (act === "pin") c.pinned = !!body.pinned;
    if (act === "mute") c.muted = !!body.muted;
    if (act === "hide") c.hidden = !!body.hidden;
    if (act === "labels") c.labels = body.labels ?? [];
    if (act === "unread") c.unread = body.unread ? 1 : 0;
    if (act === "delete") { messages[key] = []; c.lastMsg = undefined; broadcast("conversations_reset"); }
    if (act !== "typing") broadcast("conversation_update", c);
    return json(res, 200, { ok: true });
  }
  if ((x = m(/^\/api\/messages\/([^/]+)\/(reaction|undo|delete|forward)$/))) {
    const id = x[1]; const act = x[2];
    for (const key of Object.keys(messages)) {
      const msg = messages[key].find((mm) => mm.msgId === id); if (!msg) continue;
      if (act === "reaction") {
        msg.reactions = msg.reactions.map((r) => ({ ...r, uids: r.uids.filter((uu) => uu !== "me") })).map((r) => ({ ...r, count: r.uids.length })).filter((r) => r.count);
        if (body.icon) { const r = msg.reactions.find((rr) => rr.icon === body.icon); r ? (r.uids.push("me"), r.count++) : msg.reactions.push({ icon: body.icon, uids: ["me"], count: 1 }); }
      }
      if (act === "undo") { msg.undone = true; }
      if (act === "delete") { messages[key] = messages[key].filter((mm) => mm.msgId !== id); broadcast("conversations_reset"); return json(res, 200, { ok: true }); }
      if (act === "forward") { for (const k of body.to) { const f = mk(k, "me", Date.now(), { ...msg, msgId: undefined, cliMsgId: undefined, threadKey: k, from: "me", fromName: ME.name, isSelf: true, reactions: [], status: "sent" }); f.msgId = String(seq++); (messages[k] ??= []).push(f); broadcast("message", f); broadcast("conversation_update", upsertConv(k)); } }
      broadcast("message_update", msg); return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "no msg" });
  }
  if (p === "/api/friends") return json(res, 200, Object.values(users).filter((uu) => uu.isFriend));
  if (p === "/api/friends/requests") return json(res, 200, { received: [users.u4], sent: [] });
  if (p === "/api/groups") return json(res, 200, Object.values(groups));
  if ((x = m(/^\/api\/groups\/([^/]+)$/))) return json(res, 200, groups[x[1]]);
  if ((x = m(/^\/api\/users\/([^/]+)$/))) return json(res, 200, users[x[1]]);
  if (p === "/api/stickers/categories") return json(res, 200, [{ id: 1, name: "Mèo", thumbUrl: PIC(32, 32, 501), iconUrl: PIC(32, 32, 501) }, { id: 2, name: "Gấu", thumbUrl: PIC(32, 32, 502), iconUrl: PIC(32, 32, 502) }]);
  if (p.startsWith("/api/stickers/")) return json(res, 200, stickers);
  if (p === "/api/labels") return json(res, 200, [{ id: 1, text: "Công việc", color: "#e74c3c" }, { id: 2, text: "Gia đình", color: "#15a85f" }]);
  if (p === "/api/media") { res.writeHead(302, { location: u.searchParams.get("url") }); return res.end(); }
  if (p.startsWith("/api/")) return json(res, 200, { ok: true });
  json(res, 404, { error: "not found" });
});

const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ kind: "hello", data: { me: ME, hubConnected: true } }));
  ws.on("message", (d) => { try { const ev = JSON.parse(d); if (ev.kind === "active") console.log("active", ev.data); } catch { /* ignore */ } });
  ws.on("close", () => clients.delete(ws));
});
// tin đến ngẫu nhiên để test realtime + notify
setInterval(() => {
  const key = "0:u1"; const r = mk(key, "u1", Date.now(), { text: `Tin tự động lúc ${new Date().toLocaleTimeString()}` });
  messages[key].push(r); convs[key].unread++; broadcast("message", r); broadcast("conversation_update", upsertConv(key));
  broadcast("notify", { threadKey: key, title: users.u1.name, body: r.text, icon: "", msgId: r.msgId });
}, 45000);

server.listen(PORT, "127.0.0.1", () => console.log(`mock hub http://127.0.0.1:${PORT}`));
