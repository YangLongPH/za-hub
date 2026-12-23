// SQLite (node:sqlite, Node 22) — lưu tin, hội thoại, danh bạ, sticker.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, "hub.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS messages (
      msgId TEXT PRIMARY KEY, cliMsgId TEXT, threadKey TEXT NOT NULL, sender TEXT, ts INTEGER NOT NULL,
      kind TEXT, json TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(threadKey, ts);
    CREATE INDEX IF NOT EXISTS idx_messages_cli ON messages(cliMsgId);
    CREATE TABLE IF NOT EXISTS conversations (
      key TEXT PRIMARY KEY, type INTEGER, id TEXT, name TEXT, avatar TEXT, lastTs INTEGER DEFAULT 0,
      unread INTEGER DEFAULT 0, pinned INTEGER DEFAULT 0, muted INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0,
      labels TEXT DEFAULT '[]', draft TEXT, json TEXT DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, json TEXT NOT NULL, updatedAt INTEGER);
    CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, json TEXT NOT NULL, updatedAt INTEGER);
    CREATE TABLE IF NOT EXISTS reactions (msgId TEXT, uid TEXT, icon TEXT, PRIMARY KEY (msgId, uid));
    CREATE TABLE IF NOT EXISTS stickers (id INTEGER PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
  `);

  const st = {
    insMsg: db.prepare(`INSERT INTO messages (msgId, cliMsgId, threadKey, sender, ts, kind, json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(msgId) DO UPDATE SET cliMsgId=excluded.cliMsgId, json=excluded.json, kind=excluded.kind, ts=excluded.ts`),
    getMsg: db.prepare(`SELECT json FROM messages WHERE msgId = ?`),
    getMsgByCli: db.prepare(`SELECT json FROM messages WHERE cliMsgId = ? AND threadKey = ? ORDER BY ts DESC LIMIT 1`),
    delMsg: db.prepare(`DELETE FROM messages WHERE msgId = ?`),
    listMsgs: db.prepare(`SELECT json FROM messages WHERE threadKey = ? AND ts < ? ORDER BY ts DESC LIMIT ?`),
    listMsgsKind: db.prepare(`SELECT json FROM messages WHERE threadKey = ? AND kind IN (SELECT value FROM json_each(?)) AND ts < ? ORDER BY ts DESC LIMIT ?`),
    lastMsg: db.prepare(`SELECT json FROM messages WHERE threadKey = ? ORDER BY ts DESC LIMIT 1`),
    searchMsgs: db.prepare(`SELECT json FROM messages WHERE kind = 'text' AND json LIKE ? ESCAPE '\\' ORDER BY ts DESC LIMIT ?`),
    msgsAfter: db.prepare(`SELECT json FROM messages WHERE threadKey = ? AND sender = ? AND ts <= ? AND ts > ?`),
    selfMsgsBefore: db.prepare(`SELECT json FROM messages WHERE threadKey = ? AND sender = ? AND msgId <= ? ORDER BY ts DESC LIMIT 50`),
    unreadAfter: db.prepare(`SELECT COUNT(*) AS n FROM messages WHERE threadKey = ? AND sender != ? AND ts > ?`),

    upConv: db.prepare(`INSERT INTO conversations (key, type, id, name, avatar, lastTs, unread, pinned, muted, hidden, labels, draft, json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET name=excluded.name, avatar=excluded.avatar, lastTs=excluded.lastTs, unread=excluded.unread,
        pinned=excluded.pinned, muted=excluded.muted, hidden=excluded.hidden, labels=excluded.labels, draft=excluded.draft, json=excluded.json`),
    getConv: db.prepare(`SELECT * FROM conversations WHERE key = ?`),
    listConvs: db.prepare(`SELECT * FROM conversations ORDER BY pinned DESC, lastTs DESC`),
    delConv: db.prepare(`DELETE FROM conversations WHERE key = ?`),

    upUser: db.prepare(`INSERT INTO users (id, json, updatedAt) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, updatedAt=excluded.updatedAt`),
    getUser: db.prepare(`SELECT json, updatedAt FROM users WHERE id = ?`),
    listUsers: db.prepare(`SELECT json FROM users`),
    upGroup: db.prepare(`INSERT INTO groups (id, json, updatedAt) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, updatedAt=excluded.updatedAt`),
    getGroup: db.prepare(`SELECT json, updatedAt FROM groups WHERE id = ?`),
    listGroups: db.prepare(`SELECT json FROM groups`),
    delGroup: db.prepare(`DELETE FROM groups WHERE id = ?`),

    setReaction: db.prepare(`INSERT INTO reactions (msgId, uid, icon) VALUES (?, ?, ?) ON CONFLICT(msgId, uid) DO UPDATE SET icon=excluded.icon`),
    delReaction: db.prepare(`DELETE FROM reactions WHERE msgId = ? AND uid = ?`),
    listReactions: db.prepare(`SELECT uid, icon FROM reactions WHERE msgId = ?`),

    upSticker: db.prepare(`INSERT INTO stickers (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json=excluded.json`),
    getSticker: db.prepare(`SELECT json FROM stickers WHERE id = ?`),
    getKv: db.prepare(`SELECT value FROM kv WHERE key = ?`),
    setKv: db.prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`),
  };

  const J = (row) => (row ? JSON.parse(row.json) : null);

  return {
    raw: db,
    tx(fn) { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } },

    putMessage(m) { st.insMsg.run(m.msgId, m.cliMsgId ?? null, m.threadKey, m.from, m.ts, m.kind, JSON.stringify(m)); },
    getMessage(msgId) { return J(st.getMsg.get(msgId)); },
    getMessageByCli(cliMsgId, threadKey) { return J(st.getMsgByCli.get(String(cliMsgId), threadKey)); },
    deleteMessage(msgId) { st.delMsg.run(msgId); },
    listMessages(threadKey, before = Number.MAX_SAFE_INTEGER, limit = 50) {
      return st.listMsgs.all(threadKey, before, limit).map(J).reverse();
    },
    listMessagesByKind(threadKey, kinds, before = Number.MAX_SAFE_INTEGER, limit = 50) {
      return st.listMsgsKind.all(threadKey, JSON.stringify(kinds), before, limit).map(J);
    },
    lastMessage(threadKey) { return J(st.lastMsg.get(threadKey)); },
    searchMessages(q, limit = 30) {
      const esc = q.replace(/[\\%_]/g, (c) => "\\" + c);
      return st.searchMsgs.all(`%"text":"%${esc}%`, limit).map(J).filter((m) => m.text?.toLowerCase().includes(q.toLowerCase()));
    },
    messagesFromSenderUpTo(threadKey, sender, msgId) { return st.selfMsgsBefore.all(threadKey, sender, msgId).map(J); },
    /** số tin người khác gửi sau mốc ts (tính lại unread khi biết đã đọc tới đâu ở thiết bị khác) */
    countUnreadAfter(threadKey, myId, ts) { return st.unreadAfter.get(threadKey, myId, ts)?.n ?? 0; },

    putConversation(c) {
      const { lastMsg, typing, group, user, ...rest } = c;
      st.upConv.run(c.key, c.type, c.id, c.name, c.avatar ?? "", c.lastTs ?? 0, c.unread ?? 0, c.pinned ? 1 : 0, c.muted ? 1 : 0,
        c.hidden ? 1 : 0, JSON.stringify(c.labels ?? []), c.draft ?? null, JSON.stringify(rest));
    },
    getConversation(key) { return rowToConv(st.getConv.get(key)); },
    listConversations() { return st.listConvs.all().map(rowToConv); },
    deleteConversation(key) { st.delConv.run(key); },

    putUser(u) { st.upUser.run(u.id, JSON.stringify(u), Date.now()); },
    getUser(id) { const r = st.getUser.get(id); return r ? { ...JSON.parse(r.json), _updatedAt: r.updatedAt } : null; },
    listUsers() { return st.listUsers.all().map(J); },
    putGroup(g) { st.upGroup.run(g.id, JSON.stringify(g), Date.now()); },
    getGroup(id) { const r = st.getGroup.get(id); return r ? { ...JSON.parse(r.json), _updatedAt: r.updatedAt } : null; },
    listGroups() { return st.listGroups.all().map(J); },
    deleteGroup(id) { st.delGroup.run(id); },

    setReaction(msgId, uid, icon) { icon ? st.setReaction.run(msgId, uid, icon) : st.delReaction.run(msgId, uid); },
    reactionsOf(msgId) {
      const by = new Map();
      for (const r of st.listReactions.all(msgId)) {
        if (!by.has(r.icon)) by.set(r.icon, []);
        by.get(r.icon).push(r.uid);
      }
      return [...by].map(([icon, uids]) => ({ icon, uids, count: uids.length }));
    },

    putSticker(s) { st.upSticker.run(s.id, JSON.stringify(s)); },
    getSticker(id) { return J(st.getSticker.get(id)); },
    kvGet(key) { const r = st.getKv.get(key); return r ? JSON.parse(r.value) : null; },
    kvSet(key, value) { st.setKv.run(key, JSON.stringify(value)); },
  };
}

function rowToConv(r) {
  if (!r) return null;
  return {
    ...JSON.parse(r.json),
    key: r.key, type: r.type, id: r.id, name: r.name, avatar: r.avatar, lastTs: r.lastTs, unread: r.unread,
    pinned: !!r.pinned, muted: !!r.muted, hidden: !!r.hidden, labels: JSON.parse(r.labels), draft: r.draft ?? null,
  };
}
