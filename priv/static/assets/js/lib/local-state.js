let unlocked = null;
const localVault = () => unlocked;
function rememberVault(vault) {
  unlocked = vault;
}
function lockVault() {
  if (unlocked) {
    unlocked.passphrase = "";
    unlocked.data = { v: 1, keys: [] };
  }
  unlocked = null;
}
const vaultChannel = "oktavarium-vault";
function announceVaultReplacement() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(vaultChannel);
  channel.postMessage("replaced");
  channel.close();
}
function watchVaultReplacement(lock) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(vaultChannel);
  channel.addEventListener("message", (event) => {
    if (event.data === "replaced") lock();
  });
}
async function enterStudio(vault, ref = null) {
  rememberVault(vault);
  const root = document.getElementById("app");
  if (!root) throw new Error("Brak kontenera aplikacji.");
  root.dataset.page = "studio";
  root.classList.remove("auth-app");
  const q = new URLSearchParams();
  if (ref) q.set("ref", ref);
  history.replaceState(null, "", "/studio" + (q.size ? "?" + q : ""));
  const studio = await import("../pages/studio.js");
  await studio.start();
}
export {
  announceVaultReplacement,
  enterStudio,
  localVault,
  lockVault,
  rememberVault,
  watchVaultReplacement,
};
