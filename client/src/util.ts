import type { Conversation, Mention, MessageView, TextStyle, ThreadKey } from "./types";

export const threadKey = (type: 0 | 1, id: string): ThreadKey => `${type}:${id}`;
export function parseKey(key: ThreadKey): { type: 0 | 1; id: string } {
  const i = key.indexOf(":");
  return { type: Number(key.slice(0, i)) as 0 | 1, id: key.slice(i + 1) };
}

const pad = (n: number) => String(n).padStart(2, "0");
export const fmtTime = (ts: number) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDate = (ts: number) => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };

export function sameDay(a: number, b: number) {
  const x = new Date(a), y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** Nhãn ngăn ngày trong khung chat */
export function dayLabel(ts: number) {
  const now = Date.now();
  if (sameDay(ts, now)) return "Hôm nay";
  if (sameDay(ts, now - 86400_000)) return "Hôm qua";
  return fmtDate(ts);
}

/** Giờ ở cột hội thoại: HH:mm hôm nay, "Hôm qua", T2..CN trong tuần, dd/mm */
export function listTime(ts: number) {
  if (!ts) return "";
  const now = Date.now();
  if (sameDay(ts, now)) return fmtTime(ts);
  if (sameDay(ts, now - 86400_000)) return "Hôm qua";
  const diff = now - ts;
  if (diff < 6 * 86400_000) {
    const d = new Date(ts).getDay();
    return d === 0 ? "CN" : `T${d + 1}`;
  }
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** "x phút" như Zalo ("Vài giây", "5 phút", "2 giờ", "3 ngày") */
export function relTime(ts: number) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "Vài giây";
  if (s < 3600) return `${Math.floor(s / 60)} phút`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ`;
  return `${Math.floor(s / 86400)} ngày`;
}

export function fmtSize(n?: number) {
  if (!n && n !== 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtDuration(sec?: number) {
  if (!sec) return "0:00";
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** Preview ở cột hội thoại */
export function previewText(m?: MessageView, isGroup = false): string {
  if (!m) return "";
  const who = m.isSelf ? "Bạn: " : isGroup ? `${firstName(m.fromName)}: ` : "";
  if (m.undone) return `${who}Tin nhắn đã được thu hồi`;
  let body: string;
  switch (m.kind) {
    case "text": body = (m.text ?? "").replace(/\s+/g, " "); break;
    case "photo": body = "[Hình ảnh]"; break;
    case "sticker": body = "[Sticker]"; break;
    case "gif": body = "[GIF]"; break;
    case "video": body = "[Video]"; break;
    case "voice": body = "[Tin nhắn thoại]"; break;
    case "file": body = `[File] ${m.media?.fileName ?? m.text ?? ""}`; break;
    case "link": body = m.link?.href ?? m.text ?? "[Liên kết]"; break;
    case "card": body = `[Danh thiếp] ${m.card?.name ?? ""}`; break;
    case "location": body = "[Vị trí]"; break;
    case "undo": body = "Tin nhắn đã được thu hồi"; break;
    case "system": return m.text ?? "";
    default: body = m.text ?? "[Tin nhắn]";
  }
  return who + body;
}

export function firstName(name?: string) {
  if (!name) return "";
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1];
}

export function initials(name?: string) {
  if (!name) return "?";
  const p = name.trim().split(/\s+/);
  return (p.length > 1 ? p[0][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase();
}

/** Màu avatar fallback theo tên (giống Zalo gán màu cố định theo hash) */
const AVATAR_COLORS = ["#f4a261", "#2a9d8f", "#e76f51", "#6c63ff", "#ff6b81", "#1e88e5", "#43a047", "#8e24aa", "#fb8c00"];
export function avatarColor(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const isGroup = (c?: Conversation | null) => c?.type === 1;

export function fileExt(name?: string) {
  if (!name) return "";
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function sortConversations(list: Conversation[]) {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastTs - a.lastTs);
}

export function removeDiacritics(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}
export function matchText(hay: string, needle: string) {
  return removeDiacritics(hay).toLowerCase().includes(removeDiacritics(needle).toLowerCase());
}

export function debounce<F extends (...a: never[]) => void>(fn: F, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...a: Parameters<F>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export function throttle<F extends (...a: never[]) => void>(fn: F, ms: number) {
  let last = 0;
  return (...a: Parameters<F>) => { const n = Date.now(); if (n - last >= ms) { last = n; fn(...a); } };
}

/** Thay "/-strong" ... thành emoji để hiển thị */
export const REACTION_EMOJI: Record<string, string> = {
  "/-strong": "👍", "/-heart": "❤️", ":>": "😆", ":o": "😮", ":-((": "😢", ":-h": "😠",
  ":-*": "😘", ":')": "😂", "/-rose": "🌹", "/-break": "💔", "/-weak": "👎", ";xx": "😍",
  ";-)": "😉", "/-ok": "👌", "/-v": "✌️", "_()_": "🙏", ":))": "😄", "/-beer": "🍺", "/-bd": "🎂",
  ":-bye": "👋", ":handclap": "👏", "/-shit": "💩", "/-bome": "💣", "/-thanks": "🙇", ":((": "😭",
};
export const reactionEmoji = (icon: string) => REACTION_EMOJI[icon] ?? icon;
/** Bộ chọn nhanh khi hover tin: 👍 ❤️ 😆 😮 😢 😠 */
export const QUICK_REACTIONS: [string, string][] = [
  ["/-strong", "👍"], ["/-heart", "❤️"], [":>", "😆"], [":o", "😮"], [":-((", "😢"], [":-h", "😠"],
];

/** Sao chép text. navigator.clipboard chỉ có trên HTTPS/localhost; hub chạy http://za-hub:8787 → fallback execCommand. */
export async function copyText(text: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* thử cách dưới */ }
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

/**
 * Markup định dạng trong composer → text thuần + styles Zalo (b/i/u/s/c_<hex>/f_<size>).
 * Cú pháp (giống Zalo mobile/WhatsApp): *đậm* _nghiêng_ ~gạch ngang~ __gạch chân__
 * màu/cỡ: {red:...} {orange:...} {yellow:...} {green:...} {big:...} {small:...}. Lồng nhau được.
 * Marker chỉ có hiệu lực khi ôm sát nội dung (không có khoảng trắng ngay sau mở / trước đóng), nên "a * b" giữ nguyên.
 */
export const MARKUP_STYLES: Record<string, string> = { red: "c_db342e", orange: "c_f27806", yellow: "c_f7b503", green: "c_15a85f", big: "f_18", small: "f_13" };
const MARKUP_RULES: { re: RegExp; st: (m: RegExpMatchArray) => string; inner: (m: RegExpMatchArray) => string }[] = [
  { re: /__(\S(?:[^_]*?\S)?)__/, st: () => "u", inner: (m) => m[1] },
  { re: /\*(\S(?:[^*]*?\S)?)\*/, st: () => "b", inner: (m) => m[1] },
  { re: /_(\S(?:[^_]*?\S)?)_/, st: () => "i", inner: (m) => m[1] },
  { re: /~(\S(?:[^~]*?\S)?)~/, st: () => "s", inner: (m) => m[1] },
  { re: /\{(red|orange|yellow|green|big|small):([^{}]+)\}/, st: (m) => MARKUP_STYLES[m[1]], inner: (m) => m[2] },
];
export function parseMarkup(src: string): { text: string; styles: TextStyle[] } {
  // tìm marker xuất hiện sớm nhất, đệ quy phần trong và phần sau
  let best: { idx: number; m: RegExpMatchArray; rule: (typeof MARKUP_RULES)[number] } | null = null;
  for (const rule of MARKUP_RULES) {
    const m = src.match(rule.re);
    if (m && m.index !== undefined && (!best || m.index < best.idx)) best = { idx: m.index, m, rule };
  }
  if (!best) return { text: src, styles: [] };
  const before = src.slice(0, best.idx);
  const inner = parseMarkup(best.rule.inner(best.m));
  const after = parseMarkup(src.slice(best.idx + best.m[0].length));
  const start = before.length;
  const styles: TextStyle[] = [
    { start, len: inner.text.length, st: best.rule.st(best.m) },
    ...inner.styles.map((s) => ({ ...s, start: s.start + start })),
    ...after.styles.map((s) => ({ ...s, start: s.start + start + inner.text.length })),
  ];
  return { text: before + inner.text + after.text, styles };
}

/**
 * Tìm các "@Tên" trong text khớp thành viên nhóm → mentions Zalo (pos/len theo UTF-16 như Zalo).
 * Không phụ thuộc việc chọn từ popup: gõ tay, nháp khôi phục, dán lại đều thành tag.
 * Tên dài khớp trước ("@Anh Tuấn" thắng "@Anh"); cùng tên thì ứng viên đứng trước (tag đã chọn) thắng.
 */
export function findMentions(text: string, cands: { uid: string; name: string }[]): Mention[] {
  const list = cands.filter((c) => c.name).sort((a, b) => b.name.length - a.name.length);
  const out: Mention[] = [];
  for (let i = text.indexOf("@"); i >= 0; i = text.indexOf("@", i + 1)) {
    if (i > 0 && /[\p{L}\p{N}]/u.test(text[i - 1])) continue;   // a@b (email) không phải tag
    const c = list.find((c) => text.startsWith(c.name, i + 1) && !/[\p{L}\p{N}]/u.test(text[i + 1 + c.name.length] ?? ""));
    if (!c) continue;
    out.push({ uid: c.uid, pos: i, len: c.name.length + 1 });
    i += c.name.length;
  }
  return out;
}

/** parseMarkup nhưng giữ nguyên các đoạn @Tên (tên có _ * ~ không bị hiểu là định dạng) và trả mentions theo vị trí sau khi parse. */
export function parseMarkupWithMentions(src: string, mentions: Mention[]): { text: string; styles: TextStyle[]; mentions: Mention[] } {
  // thay mỗi tag bằng 1 dãy ký tự Private Use cùng độ dài → parse → trả tên thật về đúng chỗ
  const mark = (k: number) => String.fromCharCode(0xe000 + k);
  let masked = src;
  mentions.forEach((m, k) => { masked = masked.slice(0, m.pos) + mark(k).repeat(m.len) + masked.slice(m.pos + m.len); });
  const p = parseMarkup(masked);
  let text = p.text;
  const out: Mention[] = [];
  mentions.forEach((m, k) => {
    const pos = text.indexOf(mark(k).repeat(m.len));
    if (pos < 0) return;
    text = text.slice(0, pos) + src.slice(m.pos, m.pos + m.len) + text.slice(pos + m.len);
    out.push({ uid: m.uid, pos, len: m.len });
  });
  return { text, styles: p.styles, mentions: out.sort((a, b) => a.pos - b.pos) };
}
