import { useEffect, useState } from "react";
import { X, ChevronLeft, ChevronRight, Download, ZoomIn, ZoomOut } from "lucide-react";
import { mediaUrl } from "../api";
import { useStore } from "../store";
import styles from "./Lightbox.module.css";

export default function Lightbox() {
  const lb = useStore((s) => s.lightbox)!;
  const close = () => useStore.getState().setLightbox(null);
  const list = lb.list?.length ? lb.list : [lb.url];
  const [i, setI] = useState(lb.index ?? 0);
  const [zoom, setZoom] = useState(1);
  const url = list[i] ?? lb.url;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
      if (e.key === "ArrowRight") setI((x) => Math.min(list.length - 1, x + 1));
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [list.length]);

  return (
    <div className={styles.backdrop} onClick={close}>
      <div className={styles.bar} onClick={(e) => e.stopPropagation()}>
        <span className={styles.counter}>{list.length > 1 ? `${i + 1} / ${list.length}` : ""}</span>
        <button className={styles.btn} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}><ZoomOut size={20} /></button>
        <button className={styles.btn} onClick={() => setZoom((z) => Math.min(4, z + 0.25))}><ZoomIn size={20} /></button>
        <a className={styles.btn} href={mediaUrl(url)} download target="_blank" rel="noreferrer"><Download size={20} /></a>
        <button className={styles.btn} onClick={close}><X size={22} /></button>
      </div>
      {list.length > 1 && i > 0 && <button className={`${styles.nav} ${styles.left}`} onClick={(e) => { e.stopPropagation(); setI(i - 1); }}><ChevronLeft size={32} /></button>}
      <img src={mediaUrl(url)} alt="" className={styles.img} style={{ transform: `scale(${zoom})` }} onClick={(e) => e.stopPropagation()} />
      {list.length > 1 && i < list.length - 1 && <button className={`${styles.nav} ${styles.right}`} onClick={(e) => { e.stopPropagation(); setI(i + 1); }}><ChevronRight size={32} /></button>}
    </div>
  );
}
