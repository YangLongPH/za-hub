import type { Mention, TextStyle } from "../types";
import styles from "./RichText.module.css";

interface Props { text: string; styles?: TextStyle[]; mentions?: Mention[]; highlight?: string }

const URL_RE = /((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)\]"'])/gi;

/** Render text có style Zalo (b/i/u/s/c_<hex>/f_<size>), mention, link tự động, xuống dòng */
export default function RichText({ text, styles: st = [], mentions = [] }: Props) {
  // tách thành các đoạn theo mọi ranh giới style/mention
  const bounds = new Set<number>([0, text.length]);
  for (const s of st) { bounds.add(s.start); bounds.add(s.start + s.len); }
  for (const m of mentions) { bounds.add(m.pos); bounds.add(m.pos + m.len); }
  const points = [...bounds].filter((p) => p >= 0 && p <= text.length).sort((a, b) => a - b);

  const parts: React.ReactNode[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    if (a === b) continue;
    const seg = text.slice(a, b);
    const mention = mentions.find((m) => a >= m.pos && b <= m.pos + m.len);
    const css: React.CSSProperties = {};
    let cls = "";
    for (const s of st) {
      if (a >= s.start && b <= s.start + s.len) {
        if (s.st === "b") css.fontWeight = 700;
        else if (s.st === "i") css.fontStyle = "italic";
        else if (s.st === "u") css.textDecoration = `${css.textDecoration ?? ""} underline`.trim();
        else if (s.st === "s") css.textDecoration = `${css.textDecoration ?? ""} line-through`.trim();
        else if (s.st.startsWith("c_")) css.color = `#${s.st.slice(2)}`;
        else if (s.st.startsWith("f_")) css.fontSize = `${s.st.slice(2)}px`;
        else if (s.st === "lst_1" || s.st === "lst_2") cls = styles.list;
      }
    }
    if (mention) {
      parts.push(<span key={a} className={styles.mention} style={css}>{seg}</span>);
    } else {
      parts.push(<span key={a} style={css} className={cls}>{linkify(seg, a)}</span>);
    }
  }
  return <span className={styles.text}>{parts}</span>;
}

function linkify(seg: string, keyBase: number): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of seg.matchAll(URL_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(seg.slice(last, idx));
    const url = m[0];
    out.push(
      <a key={`${keyBase}-${k++}`} href={url.startsWith("http") ? url : `https://${url}`} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}>
        {url}
      </a>,
    );
    last = idx + url.length;
  }
  if (last < seg.length) out.push(seg.slice(last));
  return out;
}
