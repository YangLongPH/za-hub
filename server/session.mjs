// Đăng nhập Zalo: dùng data/credentials.json, không có thì quét QR (data/qr.png).
import { Zalo } from "zca-js";
import fs from "node:fs";
import path from "node:path";

export async function login(dataDir, { onQr } = {}) {
  const credsPath = path.join(dataDir, "credentials.json");
  const zalo = new Zalo({ selfListen: true, checkUpdate: false, logging: true });
  if (fs.existsSync(credsPath)) {
    const api = await zalo.login(JSON.parse(fs.readFileSync(credsPath, "utf8")));
    return { zalo, api };
  }
  const qrPath = path.join(dataDir, "qr.png");
  console.log(`Chưa có phiên → quét ${qrPath} bằng app Zalo trên điện thoại`);
  const api = await zalo.loginQR({ qrPath }, (ev) => onQr?.(ev));
  const ctx = api.getContext();
  fs.writeFileSync(credsPath, JSON.stringify({ imei: ctx.imei, userAgent: ctx.userAgent, cookie: ctx.cookie.toJSON().cookies }), { mode: 0o600 });
  return { zalo, api };
}
