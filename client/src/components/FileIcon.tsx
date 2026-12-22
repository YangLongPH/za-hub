import { fileExt } from "../util";

const COLORS: Record<string, string> = {
  pdf: "#e5252a", doc: "#2b579a", docx: "#2b579a", xls: "#217346", xlsx: "#217346", csv: "#217346",
  ppt: "#d24726", pptx: "#d24726", zip: "#f1a33b", rar: "#f1a33b", "7z": "#f1a33b", txt: "#6b7280",
  mp3: "#8e24aa", mp4: "#1e88e5", mov: "#1e88e5", png: "#0ea5e9", jpg: "#0ea5e9", jpeg: "#0ea5e9", gif: "#0ea5e9",
  js: "#f7df1e", ts: "#3178c6", json: "#6b7280", apk: "#3ddc84", exe: "#4b5563", dmg: "#4b5563",
};

export default function FileIcon({ name, size = 40 }: { name?: string; size?: number }) {
  const ext = fileExt(name);
  const color = COLORS[ext] ?? "#0068ff";
  const label = (ext || "file").slice(0, 4).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ flexShrink: 0 }}>
      <path d="M8 2h16l8 8v26a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#fff" stroke="#d9dde3" />
      <path d="M24 2v8h8" fill="#eef0f3" stroke="#d9dde3" />
      <rect x="4" y="22" width="26" height="12" rx="2" fill={color} />
      <text x="17" y="31" textAnchor="middle" fontSize={label.length > 3 ? 7 : 8} fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">{label}</text>
    </svg>
  );
}
