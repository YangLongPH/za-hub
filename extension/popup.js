const $ = (id) => document.getElementById(id);
chrome.storage.local.get(["hub", "lastSync"]).then(({ hub, lastSync }) => {
  $("hub").value = hub || "";
  if (lastSync) $("st").textContent = "Đồng bộ lần cuối: " + new Date(lastSync).toLocaleString();
});
$("save").onclick = async () => {
  await chrome.storage.local.set({ hub: $("hub").value.trim() });
  const r = await chrome.runtime.sendMessage("sync");
  $("st").textContent = r.ok ? `OK (${r.cookies} cookie) — mở lại chat.zalo.me` : "Lỗi: " + r.error;
};
