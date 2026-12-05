import { b64u, unb64u, enc, dec } from "./bytes.js";
import { publicFromPrivate } from "./crypto.js";
const DB = "oktavarium";
const STORE = "vault";
const SLOT = "vault";
const ITERATIONS = 6e5;
const MAX_KEYS = 1e3;
const MIN_PASSPHRASE = 10;
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}
const loadBlob = () => tx("readonly", (s) => s.get(SLOT));
const hasVault = async () => Boolean(await loadBlob());
class VaultChanged extends Error {
  constructor() {
    super(
      "Skarbiec zmieni\u0142 si\u0119 w mi\u0119dzyczasie. Otw\xF3rz go ponownie i powt\xF3rz czynno\u015B\u0107.",
    );
  }
}
function sameBlob(left, right) {
  return (
    left === right ||
    Boolean(
      left &&
      right &&
      left.v === right.v &&
      left.kdf === right.kdf &&
      left.iterations === right.iterations &&
      left.salt === right.salt &&
      left.iv === right.iv &&
      left.ct === right.ct,
    )
  );
}
async function writeBlob(previous, next) {
  const current = await tx("readwrite", (store) => {
    const read = store.get(SLOT);
    read.onsuccess = () => {
      if (!sameBlob(read.result, previous)) return;
      if (next) store.put(next, SLOT);
      else store.delete(SLOT);
    };
    return read;
  });
  if (!sameBlob(current, previous)) throw new VaultChanged();
}
const clearBlob = (previous) => writeBlob(previous);
function backupOf(blob) {
  return {
    oktavarium: "vault-backup",
    v: 1,
    created: /* @__PURE__ */ new Date().toISOString(),
    vault: blob,
  };
}
async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(salt), iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(data, passphrase) {
  const plain = enc.encode(JSON.stringify(data));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain),
  );
  return {
    v: 1,
    kdf: "pbkdf2-sha256",
    iterations: ITERATIONS,
    salt: b64u(salt),
    iv: b64u(iv),
    ct: b64u(ct),
  };
}
class WrongPassphrase extends Error {
  constructor() {
    super("Nieprawid\u0142owe has\u0142o albo uszkodzony skarbiec.");
  }
}
async function unseal(blob, passphrase) {
  if (!blob || blob.v !== 1 || blob.kdf !== "pbkdf2-sha256")
    throw new Error("Nieznany format skarbca.");
  if (
    !Number.isInteger(blob.iterations) ||
    blob.iterations < 1e5 ||
    blob.iterations > 5e6
  ) {
    throw new Error("Nieprawid\u0142owa liczba iteracji w skarbcu.");
  }
  try {
    const key = await deriveKey(passphrase, unb64u(blob.salt), blob.iterations);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(unb64u(blob.iv)) },
      key,
      new Uint8Array(unb64u(blob.ct)),
    );
    return JSON.parse(dec.decode(plain));
  } catch {
    throw new WrongPassphrase();
  }
}
class Vault {
  data;
  passphrase;
  stored;
  constructor(data, passphrase, stored) {
    this.data = data;
    this.passphrase = passphrase;
    this.stored = stored;
  }
  static empty(passphrase) {
    return new Vault({ v: 1, keys: [] }, passphrase);
  }
  static async unlock(passphrase) {
    const blob = await loadBlob();
    if (!blob)
      throw new Error("W tej przegl\u0105darce nie ma skarbca kluczy.");
    return new Vault(
      await validateVault(await unseal(blob, passphrase)),
      passphrase,
      blob,
    );
  }
  clone() {
    return new Vault(structuredClone(this.data), this.passphrase, this.stored);
  }
  get keys() {
    return this.data.keys;
  }
  get(id) {
    return this.data.keys.find((k) => k.id === id) || null;
  }
  ofKind(kind) {
    return this.data.keys.filter((k) => k.kind === kind);
  }
  add(key) {
    const existing = this.get(key.id);
    if (existing) {
      if (existing.kind !== key.kind)
        throw new Error(
          "Ten klucz jest ju\u017C zapisany w skarbcu jako inny rodzaj.",
        );
      return false;
    }
    if (this.data.keys.length >= MAX_KEYS)
      throw new Error(
        "W skarbcu mie\u015Bci si\u0119 najwy\u017Cej 1000 kluczy.",
      );
    this.data.keys.push(key);
    return true;
  }
  update(id, changes) {
    Object.assign(this.get(id) || {}, changes);
  }
  async addAndSave(key) {
    const staged = this.clone();
    if (staged.add(key)) {
      await staged.save();
      this.data = staged.data;
      this.stored = staged.stored;
    }
  }
  save() {
    return this.write(this.passphrase);
  }
  async changePassphrase(passphrase) {
    if (passphrase.length < MIN_PASSPHRASE)
      throw new Error(
        "Nowe has\u0142o musi mie\u0107 co najmniej " +
          MIN_PASSPHRASE +
          " znak\xF3w.",
      );
    return this.write(passphrase);
  }
  async write(passphrase) {
    const previous = this.stored;
    const blob = await seal(this.data, passphrase);
    await writeBlob(previous, blob);
    this.stored = blob;
    this.passphrase = passphrase;
    return blob;
  }
  /** Plik kopii zapasowej (zaszyfrowany tym samym hasłem). */
  async backupFile() {
    return backupOf(await seal(this.data, this.passphrase));
  }
}
async function restoreBackup(file, passphrase, previous) {
  const backup = file;
  if (backup?.oktavarium !== "vault-backup" || backup.v !== 1 || !backup.vault)
    throw new Error("To nie jest kopia zapasowa skarbca Oktavarium.");
  return new Vault(
    await validateVault(await unseal(backup.vault, passphrase)),
    passphrase,
    previous,
  );
}
async function cliKeyfile(key, publicId) {
  return {
    v: 1,
    kind: key.kind,
    algo: "ed25519",
    public: publicId ?? key.id,
    private: key.private,
  };
}
const keyId = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
async function fromCliKeyfile(file) {
  const record = file;
  const kind = record?.kind;
  const id = record?.public;
  const secret = record?.private;
  if (
    record?.v !== 1 ||
    record.algo !== "ed25519" ||
    (kind !== "signing" && kind !== "auth") ||
    !keyId(id) ||
    !keyId(secret)
  ) {
    throw new Error("To nie jest plik klucza Oktavarium w formacie CLI.");
  }
  if ((await publicFromPrivate(secret)) !== id)
    throw new Error("Klucz prywatny i publiczny w pliku nie tworz\u0105 pary.");
  return { id, kind, private: secret };
}
async function validateVault(data) {
  if (data?.v !== 1 || !Array.isArray(data.keys) || data.keys.length > MAX_KEYS)
    throw new Error("Nieprawid\u0142owa zawarto\u015B\u0107 skarbca.");
  const ids = /* @__PURE__ */ new Set();
  for (const key of data.keys) {
    if (
      !key ||
      !["signing", "auth"].includes(key.kind) ||
      !keyId(key.id) ||
      !keyId(key.private) ||
      ids.has(key.id) ||
      (await publicFromPrivate(key.private)) !== key.id
    ) {
      throw new Error(
        "Kopia zawiera nieprawid\u0142owy lub powt\xF3rzony klucz.",
      );
    }
    ids.add(key.id);
  }
  return data;
}
export {
  MIN_PASSPHRASE,
  Vault,
  VaultChanged,
  WrongPassphrase,
  backupOf,
  clearBlob,
  cliKeyfile,
  fromCliKeyfile,
  hasVault,
  loadBlob,
  restoreBackup,
  seal,
  unseal,
  validateVault,
};
