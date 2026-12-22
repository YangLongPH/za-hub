import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api, mediaUrl } from "../api";
import type { StickerCategory, StickerDetail } from "../types";
import styles from "./Picker.module.css";

interface Props { onPick: (s: { id: number; cateId: number; type: number }) => void; onClose: () => void }

export default function StickerPicker({ onPick, onClose }: Props) {
  const [cats, setCats] = useState<StickerCategory[]>([]);
  const [cat, setCat] = useState<number | null>(null);
  const [list, setList] = useState<StickerDetail[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.stickerCategories().then((c) => { setCats(c); if (c[0]) setCat(c[0].id); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (cat == null || q) return;
    setLoading(true);
    api.stickerCategory(cat).then(setList).catch(() => setList([])).finally(() => setLoading(false));
  }, [cat, q]);
  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(() => {
      setLoading(true);
      api.stickerSearch(q).then(setList).catch(() => setList([])).finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    setTimeout(() => document.addEventListener("mousedown", h));
    return () => document.removeEventListener("mousedown", h);
  }, [onClose]);

  return (
    <div ref={ref} className={`popover ${styles.panel}`}>
      <div className={styles.head}>
        <div className="search-input" style={{ flex: 1 }}>
          <Search size={14} color="var(--muted)" />
          <input placeholder="Tìm sticker" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.cats}>
          {cats.map((c) => (
            <button key={c.id} className={`${styles.cat} ${c.id === cat && !q ? styles.catActive : ""}`} title={c.name} onClick={() => { setQ(""); setCat(c.id); }}>
              <img src={mediaUrl(c.iconUrl || c.thumbUrl)} alt={c.name} />
            </button>
          ))}
        </div>
        <div className={styles.grid}>
          {loading && <div className="spinner" />}
          {!loading && list.length === 0 && <div className="empty">Không có sticker</div>}
          {list.map((s) => (
            <button key={s.id} className={styles.sticker} onClick={() => onPick({ id: s.id, cateId: s.cateId, type: s.type })} title={s.text}>
              <img src={mediaUrl(s.webp || s.url)} alt={s.text} loading="lazy" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
