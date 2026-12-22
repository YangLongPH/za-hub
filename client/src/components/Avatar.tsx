import { useState } from "react";
import { mediaUrl } from "../api";
import { avatarColor, initials } from "../util";
import styles from "./Avatar.module.css";

interface Props {
  src?: string; name?: string; size?: number; group?: boolean; className?: string; online?: boolean;
  /** nhóm không đặt ảnh: ghép ≤4 avatar thành viên như Zalo Web */
  mosaic?: string[];
}

export default function Avatar({ src, name, size = 48, group, className, online, mosaic }: Props) {
  const [err, setErr] = useState(false);
  const show = src && !err;
  const tiles = !show && mosaic ? mosaic.filter(Boolean).slice(0, 4) : [];
  return (
    <div className={`${styles.wrap} ${className ?? ""}`} style={{ width: size, height: size }}>
      {show ? (
        <img src={mediaUrl(src)} alt="" width={size} height={size} className={styles.img} onError={() => setErr(true)} />
      ) : tiles.length >= 2 ? (
        <Mosaic tiles={tiles} size={size} />
      ) : tiles.length === 1 ? (
        <img src={mediaUrl(tiles[0])} alt="" width={size} height={size} className={styles.img} />
      ) : (
        <div className={styles.fallback} style={{ background: avatarColor(name ?? "?"), fontSize: size * 0.36 }}>
          {group ? <GroupGlyph /> : initials(name)}
        </div>
      )}
      {online && <span className={styles.online} />}
    </div>
  );
}

/** 2 ảnh: trái/phải; 3 ảnh: 1 trên 2 dưới; 4 ảnh: lưới 2x2 (bố cục Zalo Web). */
function Mosaic({ tiles, size }: { tiles: string[]; size: number }) {
  const n = tiles.length;
  const cls = n === 2 ? styles.m2 : n === 3 ? styles.m3 : styles.m4;
  return (
    <div className={`${styles.mosaic} ${cls}`} style={{ width: size, height: size }}>
      {tiles.map((t, i) => <img key={i} src={mediaUrl(t)} alt="" className={styles.tile} />)}
    </div>
  );
}

function GroupGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="55%" height="55%" fill="#fff">
      <circle cx="9" cy="8" r="3.2" /><circle cx="16.5" cy="9" r="2.6" />
      <path d="M2.5 18c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5v1H2.5z" />
      <path d="M14.5 13.2c.6-.2 1.3-.3 2-.3 2.9 0 5 1.6 5 4.1v2h-4.4v-1c0-1.8-.9-3.5-2.6-4.8z" />
    </svg>
  );
}
