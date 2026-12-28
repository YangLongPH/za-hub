import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Smile, Image, Paperclip, Contact, Type, ThumbsUp, X, Send, Sticker as StickerIcon, Zap, Bold, Italic, Underline, Strikethrough, Plus, Trash2 } from "lucide-react";
import { api, type QuickMessage } from "../api";
import { useStore } from "../store";
import type { Conversation } from "../types";
import { debounce, findMentions, matchText, parseMarkupWithMentions, throttle } from "../util";
import Avatar from "./Avatar";
import StickerPicker from "./StickerPicker";
import EmojiPicker from "./EmojiPicker";
import PickUsersDialog from "./PickUsersDialog";
import styles from "./Composer.module.css";

interface Props { conv: Conversation }

interface MentionTag { uid: string; name: string }

export default function Composer({ conv }: Props) {
  const quote = useStore((s) => s.quote);
  const setQuote = useStore((s) => s.setQuote);
  const showToast = useStore((s) => s.showToast);
  const addMessage = useStore((s) => s.addMessage);
  const me = useStore((s) => s.me);
  const ta = useRef<HTMLTextAreaElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(conv.draft ?? "");
  const [picker, setPicker] = useState<"sticker" | "emoji" | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [mentionQ, setMentionQ] = useState<string | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [picked, setPicked] = useState<MentionTag[]>([]);   // tag đã chọn từ gợi ý → ưu tiên uid này khi trùng tên
  const [drag, setDrag] = useState(false);
  const [fmtBar, setFmtBar] = useState(false);
  const [cardDlg, setCardDlg] = useState(false);
  const [quick, setQuick] = useState<QuickMessage[] | null>(null);   // null = chưa tải
  const [quickOpen, setQuickOpen] = useState(false);
  const isGroup = conv.type === 1;
  // gõ "/" đầu dòng → gợi ý tin nhắn nhanh theo keyword
  const slashQ = text.startsWith("/") && !text.includes("\n") ? text.slice(1) : null;
  const quickList = useMemo(() => {
    if (!quick) return [];
    const q = (quickOpen ? "" : slashQ ?? "").toLowerCase();
    return quick.filter((m) => !q || m.keyword.toLowerCase().includes(q) || m.message.title.toLowerCase().includes(q)).slice(0, 10);
  }, [quick, slashQ, quickOpen]);
  useEffect(() => { if ((slashQ != null || quickOpen) && quick == null) api.quickList().then(setQuick).catch(() => setQuick([])); }, [slashQ, quickOpen, quick]);

  // nháp đồng bộ qua hub
  const saveDraft = useMemo(() => debounce((t: string) => { void api.draft(conv.key, t).catch(() => {}); }, 600), [conv.key]);
  const sendTyping = useMemo(() => throttle(() => { void api.typing(conv.key).catch(() => {}); }, 3000), [conv.key]);

  useEffect(() => { ta.current?.focus(); }, [conv.key, quote]);

  const resize = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    setText(v);
    saveDraft(v);
    if (v.trim()) sendTyping();
    resize();
    if (isGroup) {
      const caret = e.target.selectionStart ?? v.length;
      const before = v.slice(0, caret);
      const at = before.lastIndexOf("@");
      if (at >= 0 && (at === 0 || /\s/.test(before[at - 1])) && !/\s/.test(before.slice(at + 1))) {
        setMentionQ(before.slice(at + 1));
        setMentionIdx(0);
      } else setMentionQ(null);
    }
  };

  const members = conv.group?.members ?? [];
  // lúc bootstrap nhóm chỉ có memberIds (getGroupInfo không trả currentMems) → nạp hồ sơ thành viên để gợi ý @ (hub emit conversation_update)
  const memberCount = members.length;
  useEffect(() => { if (isGroup && !memberCount) api.group(conv.id).catch(() => {}); }, [conv.key, isGroup, memberCount]);
  const mentionList = useMemo(() => {
    if (mentionQ == null) return [];
    const l = members.filter((m) => m.id !== me?.id && (!mentionQ || matchText(m.name, mentionQ)));
    // tag cả nhóm: Zalo chuẩn là "@All" với uid -1 (zca-js tự đặt type 1)
    const all = !mentionQ || matchText("All", mentionQ) || matchText("Tất cả", mentionQ) ? [{ id: "-1", name: "All", avatar: "" }] : [];
    return [...all, ...l].slice(0, 8);
  }, [mentionQ, members, me]);

  const pickMention = (m: { id: string; name: string }) => {
    const el = ta.current;
    if (!el) return;
    const caret = el.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const at = before.lastIndexOf("@");
    const label = `@${m.name} `;
    const nv = text.slice(0, at) + label + text.slice(caret);
    setPicked((ps) => [{ uid: m.id, name: m.name }, ...ps.filter((p) => p.uid !== m.id)]);
    setText(nv);
    saveDraft(nv);
    setMentionQ(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + label.length, at + label.length); resize(); });
  };

  // mọi "@Tên" khớp thành viên đều là tag (không chỉ cái chọn từ popup) — cùng nguồn cho highlight và lúc gửi
  const mentionCands = useMemo(() => isGroup
    ? [...picked, { uid: "-1", name: "All" }, ...members.filter((m) => m.id !== me?.id).map((m) => ({ uid: m.id, name: m.name }))]
    : [], [isGroup, picked, members, me]);
  const tagged = useMemo(() => findMentions(text, mentionCands), [text, mentionCands]);

  const send = useCallback(async () => {
    const t = text.trim();
    if (sending) return;
    if (!t && files.length === 0) return;
    setSending(true);
    try {
      if (files.length) {
        const fs = files;
        setFiles([]);
        const ms = isGroup && t ? findMentions(t, mentionCands) : [];
        const res = await api.upload(conv.key, fs, t || undefined, ms.length ? ms : undefined);
        res?.forEach?.(addMessage);
        setText("");
        setPicked([]);
      } else {
        const parsed = parseMarkupWithMentions(t, isGroup ? findMentions(t, mentionCands) : []);
        const body = { text: parsed.text, styles: parsed.styles.length ? parsed.styles : undefined, mentions: parsed.mentions.length ? parsed.mentions : undefined, quote: quote ? { msgId: quote.msgId } : undefined };
        setText("");
        setPicked([]);
        setQuote(null);
        saveDraft("");
        const m = await api.send(conv.key, body);
        if (m) addMessage(m);
      }
    } catch (e) {
      showToast(`Gửi lỗi: ${(e as Error).message}`);
    } finally {
      setSending(false);
      requestAnimationFrame(() => { resize(); ta.current?.focus(); });
    }
  }, [text, files, sending, conv.key, quote, isGroup, mentionCands]);

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQ != null && mentionList.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionList.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setMentionIdx((i) => (i + mentionList.length - 1) % mentionList.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(mentionList[mentionIdx]); return; }
      if (e.key === "Escape") { setMentionQ(null); return; }
    }
    if (slashQ != null && quickList.length && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); pickQuick(quickList[0]); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b") { e.preventDefault(); wrapSel("*"); return; }
      if (k === "i") { e.preventDefault(); wrapSel("_"); return; }
      if (k === "u") { e.preventDefault(); wrapSel("__"); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
    if (e.key === "Escape" && quote) setQuote(null);
  };

  /** bọc đoạn đang bôi đen bằng marker định dạng (xem parseMarkup); không bôi đen → chèn cặp marker rồi đặt con trỏ vào giữa */
  const wrapSel = (open: string, close = open) => {
    const el = ta.current;
    if (!el) return;
    const a = el.selectionStart ?? text.length, b = el.selectionEnd ?? a;
    const nv = text.slice(0, a) + open + text.slice(a, b) + close + text.slice(b);
    setText(nv); saveDraft(nv);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + open.length, b + open.length); resize(); });
  };
  const pickQuick = (m: QuickMessage) => {
    const nv = slashQ != null ? m.message.title : text + m.message.title;
    setText(nv); saveDraft(nv); setQuickOpen(false);
    requestAnimationFrame(() => { ta.current?.focus(); resize(); });
  };
  const addQuick = async () => {
    const title = text.trim() || prompt("Nội dung tin nhắn nhanh") || "";
    if (!title) return;
    const keyword = prompt("Từ khoá (gõ /từ-khoá để chèn)", title.split(/\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
    if (!keyword) return;
    try { const item = await api.quickAdd(keyword, title); setQuick([...(quick ?? []), item]); showToast("Đã thêm tin nhắn nhanh"); }
    catch (e) { const msg = (e as Error).message; showToast(/Item size/i.test(msg) ? "Zalo giới hạn số tin nhắn nhanh của tài khoản (xoá bớt để thêm mới)" : msg); }
  };
  const removeQuick = async (m: QuickMessage) => {
    try { await api.quickRemove(m.id); setQuick((quick ?? []).filter((x) => x.id !== m.id)); } catch (e) { showToast((e as Error).message); }
  };
  const sendCard = async (ids: string[]) => {
    try { await api.sendCard(conv.key, ids[0]); showToast("Đã gửi danh thiếp"); } catch (e) { showToast(`Gửi danh thiếp lỗi: ${(e as Error).message}`); }
  };

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const arr = Array.from(list);
    if (!arr.length) return;
    setFiles((f) => [...f, ...arr]);
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items).filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean) as File[];
    if (items.length) { e.preventDefault(); addFiles(items); }
  };

  const sendSticker = async (s: { id: number; cateId: number; type: number }) => {
    setPicker(null);
    try { const m = await api.sticker(conv.key, s); if (m) addMessage(m); } catch (e) { showToast(`Gửi sticker lỗi: ${(e as Error).message}`); }
  };
  const sendLike = () => sendSticker({ id: 10156, cateId: 526, type: 1 });

  const insertEmoji = (emo: string) => {
    const el = ta.current;
    const caret = el?.selectionStart ?? text.length;
    const nv = text.slice(0, caret) + emo + text.slice(caret);
    setText(nv);
    saveDraft(nv);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret + emo.length, caret + emo.length); resize(); });
  };

  const placeholder = isGroup ? `Nhập @, tin nhắn tới ${conv.name}` : `Nhập tin nhắn tới ${conv.name}`;

  return (
    <div
      className={`${styles.composer} ${drag ? styles.drag : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
    >
      <div className={styles.toolbar}>
        <button className={`icon-btn ${picker === "sticker" ? "active" : ""}`} title="Sticker" onClick={() => setPicker(picker === "sticker" ? null : "sticker")}><StickerIcon size={20} /></button>
        <label className="icon-btn" title="Gửi hình ảnh"><Image size={20} /><input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => addFiles(e.target.files)} /></label>
        <label className="icon-btn" title="Đính kèm file"><Paperclip size={20} /><input type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} /></label>
        <button className="icon-btn" title="Gửi danh thiếp" onClick={() => setCardDlg(true)}><Contact size={20} /></button>
        <button className={`icon-btn ${fmtBar ? "active" : ""}`} title="Định dạng văn bản" onClick={() => setFmtBar(!fmtBar)}><Type size={20} /></button>
        <button className={`icon-btn ${quickOpen ? "active" : ""}`} title="Tin nhắn nhanh" onClick={() => setQuickOpen(!quickOpen)}><Zap size={20} /></button>
      </div>

      {fmtBar && (
        <div className={styles.fmtBar}>
          <button className="icon-btn" title="Đậm (Ctrl+B)" onMouseDown={(e) => { e.preventDefault(); wrapSel("*"); }}><Bold size={16} /></button>
          <button className="icon-btn" title="Nghiêng (Ctrl+I)" onMouseDown={(e) => { e.preventDefault(); wrapSel("_"); }}><Italic size={16} /></button>
          <button className="icon-btn" title="Gạch chân (Ctrl+U)" onMouseDown={(e) => { e.preventDefault(); wrapSel("__"); }}><Underline size={16} /></button>
          <button className="icon-btn" title="Gạch ngang" onMouseDown={(e) => { e.preventDefault(); wrapSel("~"); }}><Strikethrough size={16} /></button>
          <span className={styles.fmtSep} />
          {([["red", "#db342e"], ["orange", "#f27806"], ["yellow", "#f7b503"], ["green", "#15a85f"]] as const).map(([k, c]) => (
            <button key={k} className={styles.fmtColor} style={{ background: c }} title={`Màu ${k}`} onMouseDown={(e) => { e.preventDefault(); wrapSel(`{${k}:`, "}"); }} />
          ))}
          <span className={styles.fmtSep} />
          <button className={styles.fmtTxt} title="Chữ to" onMouseDown={(e) => { e.preventDefault(); wrapSel("{big:", "}"); }}>A+</button>
          <button className={styles.fmtTxt} title="Chữ nhỏ" onMouseDown={(e) => { e.preventDefault(); wrapSel("{small:", "}"); }}>A-</button>
          <span className={styles.fmtHint}>*đậm* _nghiêng_ __gạch chân__ ~gạch ngang~</span>
        </div>
      )}

      {quote && (
        <div className={styles.quoteBar}>
          <div className={styles.quoteLine} />
          <div className={styles.quoteBody}>
            <div className={styles.quoteName}>Trả lời {quote.fromName}</div>
            <div className={`${styles.quoteText} ellipsis`}>{quote.text || `[${quote.kind}]`}</div>
          </div>
          <button className="icon-btn" onClick={() => setQuote(null)}><X size={16} /></button>
        </div>
      )}

      {files.length > 0 && (
        <div className={styles.files}>
          {files.map((f, i) => (
            <div key={i} className={styles.fileChip}>
              {f.type.startsWith("image/") ? <img src={URL.createObjectURL(f)} alt="" className={styles.fileThumb} /> : <span className={styles.fileName}>{f.name}</span>}
              <button className={styles.fileRm} onClick={() => setFiles(files.filter((_, k) => k !== i))}><X size={12} /></button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.inputRow}>
        <div className={styles.inputWrap}>
          {/* lớp nền sau textarea: tô các @Tên đã thành tag (cùng font/padding nên chữ trùng khít) */}
          {tagged.length > 0 && (
            <div ref={backdrop} className={styles.backdrop} aria-hidden>
              {tagged.map((m, i) => [text.slice(i ? tagged[i - 1].pos + tagged[i - 1].len : 0, m.pos), <mark key={m.pos} className={styles.tag}>{text.slice(m.pos, m.pos + m.len)}</mark>])}
              {text.slice(tagged[tagged.length - 1].pos + tagged[tagged.length - 1].len)}{"\u200b"}
            </div>
          )}
          <textarea
            ref={ta} value={text} rows={1} placeholder={placeholder} className={styles.input}
            onChange={onChange} onKeyDown={onKey} onPaste={onPaste}
            onScroll={(e) => { if (backdrop.current) backdrop.current.scrollTop = e.currentTarget.scrollTop; }}
          />
        </div>
        <div className={styles.right}>
          <button className={`icon-btn ${picker === "emoji" ? "active" : ""}`} title="Biểu cảm" onClick={() => setPicker(picker === "emoji" ? null : "emoji")}><Smile size={22} /></button>
          {text.trim() || files.length ? (
            <button className={`${styles.sendBtn}`} title="Gửi" onClick={() => void send()} disabled={sending}><Send size={20} /></button>
          ) : (
            <button className={styles.likeBtn} title="Gửi like" onClick={sendLike}><ThumbsUp size={22} fill="#f7b503" color="#f7b503" /></button>
          )}
        </div>
      </div>

      {mentionQ != null && mentionList.length > 0 && (
        <div className={styles.mentionPop}>
          {mentionList.map((m, i) => (
            <button key={m.id} className={`${styles.mentionItem} ${i === mentionIdx ? styles.mentionActive : ""}`} onMouseDown={(e) => { e.preventDefault(); pickMention(m); }}>
              <Avatar src={m.avatar} name={m.name} size={28} /> <span className="ellipsis">{m.id === "-1" ? "All — Báo cho cả nhóm" : m.name}</span>
            </button>
          ))}
        </div>
      )}

      {(quickOpen || (slashQ != null && quickList.length > 0)) && (
        <div className={styles.mentionPop}>
          <div className={styles.quickHead}>Tin nhắn nhanh <button className="icon-btn" style={{ width: 24, height: 24 }} title="Thêm từ nội dung đang gõ" onMouseDown={(e) => { e.preventDefault(); void addQuick(); }}><Plus size={14} /></button></div>
          {quick == null && <div className="spinner" />}
          {quick != null && quickList.length === 0 && <div className={styles.quickEmpty}>Chưa có tin nhắn nhanh. Gõ nội dung rồi bấm +.</div>}
          {quickList.map((m) => (
            <div key={m.id} className={styles.mentionItem} onMouseDown={(e) => { e.preventDefault(); pickQuick(m); }}>
              <span className={styles.quickKw}>/{m.keyword}</span>
              <span className="ellipsis" style={{ flex: 1 }}>{m.message.title}</span>
              <button className="icon-btn" style={{ width: 24, height: 24 }} title="Xoá" onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); void removeQuick(m); }}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {cardDlg && <PickUsersDialog title="Gửi danh thiếp" okLabel="Gửi" single onOk={sendCard} onClose={() => setCardDlg(false)} />}
      {picker === "sticker" && <StickerPicker onPick={sendSticker} onClose={() => setPicker(null)} />}
      {picker === "emoji" && <EmojiPicker onPick={insertEmoji} onClose={() => setPicker(null)} />}
      {drag && <div className={styles.dropHint}>Thả file để gửi</div>}
    </div>
  );
}
