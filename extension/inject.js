// Chạy trước mọi script của chat.zalo.me: giả UA/imei giống hub và chuyển WebSocket nhận tin về hub.
(() => {
  const raw = document.cookie.split("; ").find((c) => c.startsWith("zahub_cfg="));
  if (!raw) return;
  const cfg = JSON.parse(atob(decodeURIComponent(raw.slice("zahub_cfg=".length))));
  const MSG_WS = /^wss:\/\/ws[\w-]*-msg\.chat\.zalo\.me(?=[/?]|$)/;

  try {
    localStorage.setItem("z_uuid", cfg.imei);
    localStorage.setItem("sh_z_uuid", cfg.imei);
  } catch {}

  Object.defineProperty(Navigator.prototype, "userAgent", { get: () => cfg.ua, configurable: true });
  Object.defineProperty(Navigator.prototype, "appVersion", { get: () => cfg.ua.replace(/^Mozilla\//, ""), configurable: true });

  const prelude = `(() => {
    const W = self.WebSocket;
    self.WebSocket = new Proxy(W, { construct(t, a) {
      const hit = ${MSG_WS}.test(String(a[0]));
      console.log("[za-hub] WebSocket", String(a[0]), hit ? "→ hub" : "");
      if (hit) a = [${JSON.stringify(cfg.ws)}];
      return Reflect.construct(t, a);
    }});
    Object.defineProperty(self.navigator.__proto__, "userAgent", { get: () => ${JSON.stringify(cfg.ua)}, configurable: true });
  })();`;
  (0, eval)(prelude);

  // Zalo Web dùng SharedWorker/Worker: chèn cùng prelude vào worker classic
  const wrap = (Orig) => new Proxy(Orig, {
    construct(t, [url, opts]) {
      const isModule = typeof opts === "object" && opts?.type === "module";
      if (isModule) return Reflect.construct(t, [url, opts]);
      const abs = new URL(url, location.href).href;
      const blob = new Blob([prelude, `\nimportScripts(${JSON.stringify(abs)});`], { type: "text/javascript" });
      return Reflect.construct(t, [URL.createObjectURL(blob), opts]);
    },
  });
  if (self.Worker) self.Worker = wrap(self.Worker);
  if (self.SharedWorker) self.SharedWorker = wrap(self.SharedWorker);
})();
