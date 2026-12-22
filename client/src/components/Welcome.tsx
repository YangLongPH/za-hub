import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./Welcome.module.css";

const SLIDES = [
  { title: "Nhắn tin nhiều hơn, soạn thảo ít hơn", desc: "Sử dụng Tin Nhắn Nhanh để lưu sẵn các tin nhắn thường dùng và gửi nhanh trong hội thoại bất kỳ." },
  { title: "Dùng chung một tài khoản trên nhiều máy", desc: "Hub giữ phiên Zalo, mọi máy trong mạng cùng nhận và gửi tin như một máy." },
  { title: "Trải nghiệm xuyên suốt", desc: "Kết nối và giải quyết công việc trên mọi thiết bị với dữ liệu luôn được đồng bộ." },
  { title: "Gửi file không giới hạn", desc: "Gửi tin nhắn, hình ảnh, file dung lượng lớn tới bạn bè và nhóm ngay trên máy tính." },
];

export default function Welcome() {
  const [i, setI] = useState(0);
  const s = SLIDES[i];
  return (
    <section className={styles.welcome}>
      <h1 className={styles.title}>Chào mừng đến với <b>Zalo PC</b>!</h1>
      <p className={styles.lead}>Khám phá những tiện ích hỗ trợ làm việc và trò chuyện cùng người thân, bạn bè được tối ưu hoá cho máy tính của bạn.</p>
      <div className={styles.carousel}>
        <button className={styles.nav} onClick={() => setI((i + SLIDES.length - 1) % SLIDES.length)}><ChevronLeft size={28} /></button>
        <div className={styles.slide}>
          <Illustration index={i} />
          <h3 className={styles.slideTitle}>{s.title}</h3>
          <p className={styles.slideDesc}>{s.desc}</p>
        </div>
        <button className={styles.nav} onClick={() => setI((i + 1) % SLIDES.length)}><ChevronRight size={28} /></button>
      </div>
      <div className={styles.dots}>{SLIDES.map((_, k) => <span key={k} className={`${styles.dot} ${k === i ? styles.dotActive : ""}`} onClick={() => setI(k)} />)}</div>
    </section>
  );
}

function Illustration({ index }: { index: number }) {
  const hues = ["#0068ff", "#15a85f", "#f27806", "#8e24aa"];
  const c = hues[index % hues.length];
  return (
    <svg width="300" height="180" viewBox="0 0 300 180" className={styles.ill}>
      <rect x="30" y="20" width="200" height="130" rx="14" fill="#fff" stroke={c} strokeWidth="3" />
      <rect x="50" y="42" width="120" height="12" rx="6" fill={c} opacity=".85" />
      <rect x="50" y="64" width="160" height="10" rx="5" fill="#dfe5ee" />
      <rect x="50" y="82" width="140" height="10" rx="5" fill="#dfe5ee" />
      <rect x="50" y="100" width="90" height="10" rx="5" fill="#dfe5ee" />
      <rect x="190" y="95" width="80" height="60" rx="12" fill={c} />
      <circle cx="230" cy="125" r="14" fill="#fff" />
      <path d="M223 125l5 5 10-11" stroke={c} strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}
