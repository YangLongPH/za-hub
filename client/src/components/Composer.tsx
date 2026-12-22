import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Smile, Image, Paperclip, Contact, Type, ThumbsUp, X, Send, Sticker as StickerIcon, Zap } from "lucide-react";
import { api } from "../api";
import { useStore } from "../store";
import type { Conversation, Mention } from "../types";
import { debounce, matchText, throttle } from "../util";
import Avatar from "./Avatar";
import StickerPicker from "./StickerPicker";
import EmojiPicker from "./EmojiPicker";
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
  const [text, setText] = useState(conv.draft ?? "");
  const [picker, setPicker] = useState<"sticker" | "emoji" | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [mentionQ, setMentionQ] = useState<string | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentions, setMentions] = useState<{ tag: MentionTag; pos: number }[]>([]);
  const [drag, setDrag] = useState(false);
  const isGroup = conv.type === 1;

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
  const mentionList = useMemo(() => {
    if (mentionQ == null) return [];
    const l = members.filter((m) => m.id !== me?.id && (!mentionQ || matchText(m.name, mentionQ)));
    const all = !mentionQ || matchText("Tất cả", mentionQ) ? [{ id: "-1", name: "Tất cả", avatar: "" }] : [];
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
    setMentions((ms) => [...ms.filter((x) => x.pos < at), { tag: { uid: m.id, name: m.name }, pos: at }]);
    setText(nv);
    setMentionQ(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + label.length, at + label.length); resize(); });
  };

  const buildMentions = (t: string): Mention[] => {
    const out: Mention[] = [];
    for (const { tag } of mentions) {
      const label = `@${tag.name}`;
      let idx = t.indexOf(label);
      while (idx >= 0) {
        if (!out.some((o) => o.pos === idx)) { out.push({ uid: tag.uid, pos: idx, len: label.length }); break; }
        idx = t.indexOf(label, idx + 1);
      }
    }
    return out;
  };

  const send = useCallback(async () => {
    const t = text.trim();
    if (sending) return;
    if (!t && files.length === 0) return;
    setSending(true);
    try {
      if (files.length) {
        const fs = files;
        setFiles([]);
        const res = await api.upload(conv.key, fs, t || undefined);
        res?.forEach?.(addMessage);
        setText("");
      } else {
        const body = { text: t, mentions: isGroup ? buildMentions(t) : undefined, quote: quote ? { msgId: quote.msgId } : undefined };
        setText("");
        setMentions([]);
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
  }, [text, files, sending, conv.key, quote, isGroup, mentions]);

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQ != null && mentionList.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionList.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setMentionIdx((i) => (i + mentionList.length - 1) % mentionList.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(mentionList[mentionIdx]); return; }
      if (e.key === "Escape") { setMentionQ(null); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
    if (e.key === "Escape" && quote) setQuote(null);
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
        <button className="icon-btn" title="Gửi danh thiếp" onClick={() => showToast("Gửi danh thiếp: chưa hỗ trợ")}><Contact size={20} /></button>
        <button className="icon-btn" title="Định dạng văn bản" onClick={() => showToast("Định dạng: chưa hỗ trợ")}><Type size={20} /></button>
        <button className="icon-btn" title="Tin nhắn nhanh" onClick={() => showToast("Tin nhắn nhanh: chưa hỗ trợ")}><Zap size={20} /></button>
      </div>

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
        <textarea
          ref={ta} value={text} rows={1} placeholder={placeholder} className={styles.input}
          onChange={onChange} onKeyDown={onKey} onPaste={onPaste}
        />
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
              <Avatar src={m.avatar} name={m.name} size={28} /> <span className="ellipsis">{m.name}</span>
            </button>
          ))}
        </div>
      )}

      {picker === "sticker" && <StickerPicker onPick={sendSticker} onClose={() => setPicker(null)} />}
      {picker === "emoji" && <EmojiPicker onPick={insertEmoji} onClose={() => setPicker(null)} />}
      {drag && <div className={styles.dropHint}>Thả file để gửi</div>}
    </div>
  );
}
