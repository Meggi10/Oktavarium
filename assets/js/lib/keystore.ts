// Skarbiec kluczy prywatnych w przeglądarce: IndexedDB + szyfrowanie hasłem
// (PBKDF2-SHA256 -> AES-256-GCM). Hasło nie opuszcza przeglądarki; klucze leżą w bazie
// wyłącznie zaszyfrowane. Ta sama zaszyfrowana postać jest kopią zapasową do pobrania.
import { b64u, unb64u, enc, dec } from "./bytes.js";

import { publicFromPrivate } from "./crypto.js";

const DB = "oktavarium";
const STORE = "vault";
const SLOT = "vault";
const ITERATIONS = 600_000;
const MAX_KEYS = 1_000;

export const MIN_PASSPHRASE = 10;

export type VaultKey = {
  id: string;
  kind: "signing" | "auth";
  private: string;
  label?: string | null;
  identity?: string;
  created?: number;
};
export type VaultData = { v: number; keys: VaultKey[] };
export type SealedVault = {
  v: number;
  kdf: string;
  iterations: number;
  salt: string;
  iv: string;
  ct: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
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

export const loadBlob = () =>
  tx<SealedVault | undefined>("readonly", (s) => s.get(SLOT));
export const hasVault = async () => Boolean(await loadBlob());

export class VaultChanged extends Error {
  constructor() {
    super(
      "Skarbiec zmienił się w międzyczasie. Otwórz go ponownie i powtórz czynność.",
    );
  }
}

function sameBlob(
  left: SealedVault | undefined,
  right: SealedVault | undefined,
) {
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

async function writeBlob(
  previous: SealedVault | undefined,
  next?: SealedVault,
) {
  // Check and write in one transaction. A stale tab cannot restore a deleted
  // vault or overwrite a newer password, imported keys, or a restored backup.
  const current = await tx<SealedVault | undefined>("readwrite", (store) => {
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

export const clearBlob = (previous: SealedVault) => writeBlob(previous);

export function backupOf(blob: SealedVault) {
  return {
    oktavarium: "vault-backup",
    v: 1,
    created: new Date().toISOString(),
    vault: blob,
  };
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
) {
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

/** Szyfruje dane (obiekt JSON) hasłem. Każdy zapis ma świeże sól i IV. */
export async function seal(
  data: VaultData,
  passphrase: string,
): Promise<SealedVault> {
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

export class WrongPassphrase extends Error {
  constructor() {
    super("Nieprawidłowe hasło albo uszkodzony skarbiec.");
  }
}

export async function unseal(
  blob: SealedVault,
  passphrase: string,
): Promise<unknown> {
  if (!blob || blob.v !== 1 || blob.kdf !== "pbkdf2-sha256")
    throw new Error("Nieznany format skarbca.");
  if (
    !Number.isInteger(blob.iterations) ||
    blob.iterations < 100_000 ||
    blob.iterations > 5_000_000
  ) {
    throw new Error("Nieprawidłowa liczba iteracji w skarbcu.");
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

/** Odblokowany skarbiec w pamięci. Każda zmiana zapisuje się zaszyfrowana. */
export class Vault {
  data: VaultData;
  passphrase: string;
  private stored: SealedVault | undefined;

  constructor(data: VaultData, passphrase: string, stored?: SealedVault) {
    this.data = data;
    this.passphrase = passphrase;
    this.stored = stored;
  }

  static empty(passphrase: string) {
    return new Vault({ v: 1, keys: [] }, passphrase);
  }

  static async unlock(passphrase: string) {
    const blob = await loadBlob();
    if (!blob) throw new Error("W tej przeglądarce nie ma skarbca kluczy.");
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

  get(id: string | null) {
    return this.data.keys.find((k) => k.id === id) || null;
  }

  ofKind(kind: VaultKey["kind"]) {
    return this.data.keys.filter((k) => k.kind === kind);
  }

  add(key: VaultKey) {
    const existing = this.get(key.id);
    if (existing) {
      if (existing.kind !== key.kind)
        throw new Error(
          "Ten klucz jest już zapisany w skarbcu jako inny rodzaj.",
        );
      return false;
    }
    if (this.data.keys.length >= MAX_KEYS)
      throw new Error("W skarbcu mieści się najwyżej 1000 kluczy.");
    this.data.keys.push(key);
    return true;
  }

  update(id: string, changes: Partial<VaultKey>) {
    Object.assign(this.get(id) || {}, changes);
  }

  async addAndSave(key: VaultKey) {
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

  async changePassphrase(passphrase: string) {
    if (passphrase.length < MIN_PASSPHRASE)
      throw new Error(
        "Nowe hasło musi mieć co najmniej " + MIN_PASSPHRASE + " znaków.",
      );
    return this.write(passphrase);
  }

  private async write(passphrase: string) {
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

/** Przywraca skarbiec z pliku kopii. Zwraca odblokowany `Vault` (jeszcze niezapisany). */
export async function restoreBackup(
  file: unknown,
  passphrase: string,
  previous?: SealedVault,
) {
  const backup = file as {
    oktavarium?: unknown;
    v?: unknown;
    vault?: SealedVault;
  } | null;
  if (backup?.oktavarium !== "vault-backup" || backup.v !== 1 || !backup.vault)
    throw new Error("To nie jest kopia zapasowa skarbca Oktavarium.");
  return new Vault(
    await validateVault(await unseal(backup.vault, passphrase)),
    passphrase,
    previous,
  );
}

/** Plik klucza w formacie CLI (`mix oktavarium.key.gen`): jawny, tylko na własną odpowiedzialność. */
export async function cliKeyfile(key: VaultKey, publicId?: string) {
  return {
    v: 1,
    kind: key.kind,
    algo: "ed25519",
    public: publicId ?? key.id,
    private: key.private,
  };
}

const keyId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

/** Importuje parę Ed25519 w formacie używanym przez CLI. */
export async function fromCliKeyfile(file: unknown): Promise<VaultKey> {
  const record = file as Record<string, unknown> | null;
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
    throw new Error("Klucz prywatny i publiczny w pliku nie tworzą pary.");
  return { id, kind, private: secret };
}

/** Validate decrypted imports before replacing IndexedDB. Labels are not identities. */
export async function validateVault(data: any): Promise<VaultData> {
  if (data?.v !== 1 || !Array.isArray(data.keys) || data.keys.length > MAX_KEYS)
    throw new Error("Nieprawidłowa zawartość skarbca.");
  const ids = new Set();
  for (const key of data.keys) {
    if (
      !key ||
      !["signing", "auth"].includes(key.kind) ||
      !keyId(key.id) ||
      !keyId(key.private) ||
      ids.has(key.id) ||
      (await publicFromPrivate(key.private)) !== key.id
    ) {
      throw new Error("Kopia zawiera nieprawidłowy lub powtórzony klucz.");
    }
    ids.add(key.id);
  }
  return data;
}
