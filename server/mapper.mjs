// Map TMessage (zca-js) → MessageView (shared/types.ts).

const KIND_BY_TYPE = {
  webchat: "text",
  "chat.photo": "photo",
  "chat.sticker": "sticker",
  "share.file": "file",
  "chat.video.msg": "video",
  "chat.voice": "voice",
  "chat.gif": "gif",
  "chat.recommended": "link",
  "chat.location.new": "location",
  "chat.undo": "undo",
  "chat.list.action": "system",
  "chat.vanish": "system",
  "chat.todo": "system",
  "chat.ecard": "card",
  "chat.doodle": "photo",
  "chat.webcontent": "link",
};

export const threadKey = (type, id) => `${type}:${id}`;
export const parseKey = (key) => {
  const i = key.indexOf(":");
  return { type: Number(key.slice(0, i)), id: key.slice(i + 1) };
};

function parseJson(s, fallback = {}) {
  if (s == null) return fallback;
  if (typeof s === "object") return s;
  try { return JSON.parse(s); } catch { return fallback; }
}

const num = (v) => (v == null || v === "" ? undefined : Number(v));

/** @param {import("zca-js").Message} m  @param {object} opts { myId, resolveName(uid), resolveAvatar(uid) } */
export function toMessageView(m, opts) {
  const d = m.data;
  const key = threadKey(m.type, m.threadId);
  const content = d.content;
  const isObj = content && typeof content === "object";
  let kind = KIND_BY_TYPE[d.msgType] ?? (isObj ? "unknown" : "text");
  const view = {
    msgId: String(d.msgId),
    cliMsgId: String(d.cliMsgId),
    threadKey: key,
    from: String(d.uidFrom),
    fromName: d.dName || opts.resolveName?.(String(d.uidFrom)) || "",
    fromAvatar: opts.resolveAvatar?.(String(d.uidFrom)),
    isSelf: m.isSelf,
    ts: Number(d.ts),
    kind,
    reactions: [],
    status: "sent",
    seenBy: [],
    undone: false,
    deleted: false,
  };

  // webchat có content object + action "rtf" = text có định dạng (đậm/nghiêng/màu) — echo của chính mình khi gửi kèm styles
  if (isObj && kind === "text" && content.action === "rtf") {
    view.text = String(content.title ?? "");
    const rtf = parseJson(content.params);
    if (rtf?.styles?.length) view.styles = rtf.styles;
  } else if (isObj && kind === "text") kind = view.kind = "unknown";
  if (kind === "text" && !isObj) view.text = String(content ?? "");

  const params = isObj ? parseJson(content.params) : {};
  if (isObj) {
    switch (kind) {
      case "photo":
      case "gif":
        view.media = {
          url: content.href || content.oriUrl || content.normalUrl || "",
          thumb: content.thumb || undefined,
          hdUrl: params.hd || content.hdUrl || undefined,
          width: num(params.width), height: num(params.height),
        };
        if (content.title) view.text = content.title;
        if (content.description) view.text = content.description;
        break;
      case "video":
        view.media = {
          url: content.href || "", thumb: content.thumb || undefined,
          width: num(params.width), height: num(params.height), duration: num(params.duration),
          fileSize: num(params.fileSize), fileName: content.title || undefined,
        };
        if (content.description) view.text = content.description;
        break;
      case "voice":
        view.media = { url: content.href || "", duration: num(params.duration), fileSize: num(params.fileSize) };
        break;
      case "file":
        view.media = {
          url: content.href || "", fileName: content.title || params.fileName || "file",
          fileSize: num(params.fileSize), ext: params.fileExt || content.title?.split(".").pop(), checksum: params.checksum,
        };
        view.text = view.media.fileName;
        break;
      case "sticker":
        view.sticker = { id: Number(content.id), cateId: Number(content.catId ?? content.cateId), type: Number(content.type ?? 0) };
        break;
      case "link":
        if (content.action === "recommened.user" || content.action === "recommend.user") {
          view.kind = "card";
          view.card = { userId: String(params.userId ?? params.uid ?? ""), name: content.title || "", avatar: content.thumb || "", phone: params.phone };
          view.text = content.title;
        } else {
          view.link = { href: content.href || params.url || "", title: content.title || "", description: content.description || "", thumb: content.thumb || "" };
          view.text = content.description || content.title || content.href;
        }
        break;
      case "card":
        view.card = { userId: String(params.userId ?? ""), name: content.title || "", avatar: content.thumb || "", phone: params.phone };
        view.text = content.title;
        break;
      case "location":
        view.location = { lat: Number(params.lat ?? content.lat), lng: Number(params.lng ?? content.lng), title: content.title || content.description };
        view.text = content.title || "Vị trí";
        break;
      case "system":
        view.text = content.title || content.description || systemText(content);
        break;
      default:
        view.text = content.title || content.description || "";
    }
  }

  // kiểu chữ (đậm, nghiêng, màu...) theo propertyExt
  const styles = d.propertyExt?.ext ? parseJson(d.propertyExt.ext) : null;
  if (styles?.styles?.length) view.styles = styles.styles;
  if (Array.isArray(d.mentions) && d.mentions.length) {
    view.mentions = d.mentions.map((x) => ({ uid: String(x.uid), pos: x.pos, len: x.len }));
  }
  if (d.quote) {
    const q = d.quote;
    const attach = parseJson(q.attach, null);
    view.quote = {
      msgId: String(q.globalMsgId), cliMsgId: String(q.cliMsgId), from: String(q.ownerId),
      fromName: q.fromD || opts.resolveName?.(String(q.ownerId)) || "",
      text: q.msg || attach?.title || attach?.description || "",
      kind: quoteKind(q.cliMsgType, attach), thumb: attach?.thumb || attach?.href || undefined,
    };
  }
  view.raw = d;
  return view;
}

function quoteKind(cliMsgType, attach) {
  // cliMsgType theo Zalo: 1 text, 31 voice, 32 photo, 44 video, 46 file, 49 gif, 36 sticker, 38 link
  switch (Number(cliMsgType)) {
    case 1: return "text";
    case 31: return "voice";
    case 32: return "photo";
    case 36: return "sticker";
    case 38: return "link";
    case 44: return "video";
    case 46: return "file";
    case 49: return "gif";
    default: return attach ? "unknown" : "text";
  }
}

function systemText(content) {
  try { return JSON.stringify(content).slice(0, 120); } catch { return ""; }
}

/** Mô tả 1 dòng cho preview hội thoại. */
export function previewText(m) {
  if (!m) return "";
  if (m.undone) return "Tin nhắn đã được thu hồi";
  switch (m.kind) {
    case "text": return m.text ?? "";
    case "photo": return "[Hình ảnh]" + (m.text ? " " + m.text : "");
    case "sticker": return "[Sticker]";
    case "file": return "[File] " + (m.media?.fileName ?? "");
    case "video": return "[Video]";
    case "voice": return "[Tin nhắn thoại]";
    case "gif": return "[GIF]";
    case "link": return m.link?.title || m.text || "[Link]";
    case "card": return "[Danh thiếp] " + (m.card?.name ?? "");
    case "location": return "[Vị trí]";
    case "undo": return "Tin nhắn đã được thu hồi";
    case "system": return m.text ?? "";
    default: return m.text || "[Tin nhắn]";
  }
}

export function userToView(u, isFriend = true) {
  return {
    id: String(u.userId ?? u.uid ?? u.id),
    name: u.displayName ?? u.display_name ?? u.zaloName ?? u.zalo_name ?? "",
    zaloName: u.zaloName ?? u.zalo_name ?? "",
    avatar: u.avatar ?? "",
    phone: u.phoneNumber || undefined,
    isFriend: typeof u.isFr === "number" ? u.isFr === 1 : isFriend,
    gender: u.gender,
    dob: u.sdob || undefined,
    status: u.status || undefined,
    lastOnline: u.lastActionTime || undefined,
    isActive: u.isActive,
  };
}

export function groupToView(g) {
  // nhóm lớn: memberIds rỗng, danh sách nằm ở memVerList "uid_version"
  const memberIds = (g.memberIds?.length ? g.memberIds : (g.memVerList ?? []).map((s) => String(s).split("_")[0])).map(String);
  return {
    memberIds,
    id: String(g.groupId),
    name: g.name ?? "",
    avatar: g.fullAvt || g.avt || "",
    desc: g.desc ?? "",
    creatorId: String(g.creatorId ?? ""),
    adminIds: (g.adminIds ?? []).map(String),
    totalMember: g.totalMember ?? memberIds.length,
    e2ee: g.e2ee === 1,
    members: (g.currentMems ?? []).map((m) => ({ id: String(m.id), name: m.dName, avatar: m.avatar })),
    setting: g.setting ?? {},
  };
}

export function stickerToView(s) {
  return { id: s.id, cateId: s.cateId, type: s.type, url: s.stickerUrl, webp: s.stickerWebpUrl ?? undefined, sprite: s.stickerSpriteUrl ?? undefined, text: s.text ?? undefined };
}

// ---------- tin đồng bộ từ điện thoại (syncMessages) ----------
// msgType số của sync proto → msgType chuỗi của Zalo Web, để đi qua toMessageView như tin live.
const SYNC_TYPE = {
  0: "webchat", 3: "chat.photo", 4: "chat.photo", 10: "chat.sticker", 12: "chat.recommended",
  19: "chat.video.msg", 22: "share.file", 15: "chat.list.action", 20: "chat.list.action",
  24: "chat.list.action", 36: "webchat", 53: "chat.webcontent",
};

/** SyncedMessage (zca-js syncMessages) → đối tượng giống zca-js Message để dùng toMessageView. */
export function syncedToMessage(conv, sm, myId) {
  const attach = sm.meta?.attachs?.[0];
  const msgType = SYNC_TYPE[sm.msgType] ?? (attach?.href || attach?.id ? "chat.recommended" : "webchat");
  const uidFrom = String(sm.uidFrom ?? myId);
  let content = sm.content ?? "";
  if (msgType !== "webchat" && msgType !== "chat.webcontent") {
    content = { ...(attach ?? {}) };
    if (msgType === "chat.list.action") content.title = content.title || sm.content;
    if (msgType === "chat.photo" && !content.title && sm.content) content.title = sm.content;
    if (msgType === "chat.recommended" && !content.description) content.description = sm.content || content.title;
  } else if (typeof content !== "string") content = String(content);
  const q = sm.meta?.quote;
  const data = {
    msgId: String(sm.msgId), cliMsgId: String(sm.cliMsgId), msgType, uidFrom, idTo: conv.threadId, dName: "",
    ts: String(sm.ts), status: sm.status, content, ttl: sm.meta?.ttl ?? 0,
    propertyExt: sm.meta?.property ? { ...sm.meta.property, ext: sm.meta.property.ext ?? "" } : undefined,
    mentions: (sm.meta?.mentions ?? []).map((m) => ({ uid: String(m.uid), pos: m.pos, len: m.len, type: m.type ?? 0 })),
    quote: q ? { ownerId: q.ownerId, cliMsgId: q.cliMsgId, globalMsgId: q.globalMsgId, cliMsgType: q.cliMsgType, ts: q.ts, msg: q.msg, attach: q.attach, fromD: q.fromD, ttl: q.ttl ?? 0 } : undefined,
    _sync: { msgType: sm.msgType, status: sm.status },
  };
  return { type: conv.type, threadId: conv.threadId, isSelf: uidFrom === myId, data, _recalled: sm.msgType === 36 };
}
