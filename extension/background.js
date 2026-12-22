// Lấy phiên (cookie + imei + UA) từ hub, cài vào trình duyệt để Zalo Web gốc coi như đã login.
const DEFAULT_HUB = "http://127.0.0.1:8787";
const CFG_COOKIE = "zahub_cfg";
const ZALO_DOMAINS = ["zalo.me", "zadn.vn", "zdn.vn"];

async function hubUrl() {
  const { hub } = await chrome.storage.local.get("hub");
  return (hub || DEFAULT_HUB).replace(/\/+$/, "");
}

async function sync() {
  const hub = await hubUrl();
  const s = await (await fetch(hub + "/session")).json();
  for (const c of s.cookies) {
    const domain = c.domain.replace(/^\./, "");
    await chrome.cookies.set({
      url: `https://${domain}${c.path || "/"}`,
      name: c.key,
      value: c.value,
      domain: c.hostOnly ? undefined : domain,
      path: c.path || "/",
      secure: true,
      httpOnly: !!c.httpOnly,
      sameSite: "no_restriction",
      expirationDate: c.expires && c.expires !== "Infinity" ? Date.parse(c.expires) / 1000 : Date.now() / 1000 + 365 * 86400,
    });
  }
  // inject.js chạy ở document_start trong MAIN world, không đọc được chrome.storage →
  // truyền cấu hình qua 1 cookie đọc đồng bộ bằng document.cookie
  const ws = hub.replace(/^http/, "ws") + "/zws";
  await chrome.cookies.set({
    url: "https://chat.zalo.me/",
    name: CFG_COOKIE,
    value: btoa(JSON.stringify({ imei: s.imei, ua: s.userAgent, ws })),
    path: "/",
    secure: true,
    sameSite: "lax",
    expirationDate: Date.now() / 1000 + 365 * 86400,
  });
  // header User-Agent phải khớp UA lúc hub login (imei = uuid + md5(UA))
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2],
    addRules: [{
      id: 1,
      priority: 1,
      action: { type: "modifyHeaders", requestHeaders: [{ header: "user-agent", operation: "set", value: s.userAgent }] },
      condition: { requestDomains: ZALO_DOMAINS },
    }, {
      // CSP connect-src của chat.zalo.me chặn WebSocket tới hub
      id: 2,
      priority: 1,
      action: { type: "modifyHeaders", responseHeaders: [{ header: "content-security-policy", operation: "remove" }] },
      condition: { requestDomains: ["chat.zalo.me"], resourceTypes: ["main_frame", "sub_frame"] },
    }],
  });
  await chrome.storage.local.set({ lastSync: Date.now(), uid: s.uid ?? null });
  return { ok: true, cookies: s.cookies.length };
}

chrome.runtime.onInstalled.addListener(() => sync().catch(console.error));
chrome.runtime.onStartup.addListener(() => sync().catch(console.error));
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === "sync") {
    sync().then(reply, (e) => reply({ ok: false, error: String(e) }));
    return true;
  }
});
