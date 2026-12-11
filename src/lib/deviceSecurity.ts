const DB_NAME = 'paper2cbt_owner_vault_v1';
const DB_VERSION = 1;
const KEY_STORE = 'keys';
const RECORD_STORE = 'records';
const DEVICE_ID_STORAGE_KEY = 'paper2cbt_device_id_v1';

export interface OwnerDeviceSummary {
  uid: string;
  username?: string;
  displayName: string;
  authEmail: string;
  method: 'password' | 'google';
  deviceId: string;
  savedAtMs: number;
}

interface StoredOwnerRecord extends OwnerDeviceSummary {
  id: 'owner_vault';
  ivBase64?: string;
  cipherBase64?: string;
}

interface Trusted2FARecord {
  id: string; // trust_<uid>
  uid: string;
  deviceId: string;
  expiresAtMs: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RECORD_STORE)) {
        db.createObjectStore(RECORD_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function getOrCreateStableDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const rnd = new Uint8Array(12);
    crypto.getRandomValues(rnd);
    const id =
      'dev_' +
      Array.from(rnd)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    return id;
  } catch {
    return 'dev_browser_fallback';
  }
}

async function getOrCreateDeviceCryptoKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await new Promise<{ id: string; key: CryptoKey } | undefined>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readonly');
    const req = tx.objectStore(KEY_STORE).get('aes_key');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  if (existing?.key) return existing.key;

  const newKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable key bound to IndexedDB origin
    ['encrypt', 'decrypt']
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    tx.objectStore(KEY_STORE).put({ id: 'aes_key', key: newKey });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return newKey;
}

export async function saveOwnerDevicePass(params: {
  uid: string;
  username?: string;
  displayName: string;
  authEmail: string;
  method: 'password' | 'google';
  password?: string;
}): Promise<void> {
  if (typeof indexedDB === 'undefined' || !crypto?.subtle) return;
  const db = await openVaultDb();
  const deviceId = getOrCreateStableDeviceId();

  let ivBase64: string | undefined;
  let cipherBase64: string | undefined;

  if (params.method === 'password' && params.password) {
    const key = await getOrCreateDeviceCryptoKey(db);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const encoded = new TextEncoder().encode(params.password);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    ivBase64 = bytesToBase64(iv);
    cipherBase64 = bytesToBase64(new Uint8Array(cipherBuf));
  }

  const record: StoredOwnerRecord = {
    id: 'owner_vault',
    uid: params.uid,
    username: params.username,
    displayName: params.displayName,
    authEmail: params.authEmail,
    method: params.method,
    deviceId,
    savedAtMs: Date.now(),
    ivBase64,
    cipherBase64,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RECORD_STORE, 'readwrite');
    tx.objectStore(RECORD_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOwnerDevicePassSummary(): Promise<OwnerDeviceSummary | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openVaultDb();
    const rec = await new Promise<StoredOwnerRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(RECORD_STORE, 'readonly');
      const req = tx.objectStore(RECORD_STORE).get('owner_vault');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!rec) return null;
    if (rec.method === 'password' && (!rec.ivBase64 || !rec.cipherBase64)) return null;
    return {
      uid: rec.uid,
      username: rec.username,
      displayName: rec.displayName,
      authEmail: rec.authEmail,
      method: rec.method,
      deviceId: rec.deviceId,
      savedAtMs: rec.savedAtMs,
    };
  } catch {
    return null;
  }
}

export async function unlockOwnerDeviceCredential(): Promise<{
  uid: string;
  username?: string;
  displayName: string;
  authEmail: string;
  method: 'password' | 'google';
  password?: string;
} | null> {
  if (typeof indexedDB === 'undefined' || !crypto?.subtle) return null;
  const db = await openVaultDb();
  const rec = await new Promise<StoredOwnerRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(RECORD_STORE, 'readonly');
    const req = tx.objectStore(RECORD_STORE).get('owner_vault');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!rec) return null;

  if (rec.method === 'google') {
    return {
      uid: rec.uid,
      username: rec.username,
      displayName: rec.displayName,
      authEmail: rec.authEmail,
      method: 'google',
    };
  }

  if (!rec.ivBase64 || !rec.cipherBase64) return null;
  const key = await getOrCreateDeviceCryptoKey(db);
  const iv = base64ToBytes(rec.ivBase64);
  const cipher = base64ToBytes(rec.cipherBase64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv).buffer },
    key,
    new Uint8Array(cipher).buffer
  );
  const password = new TextDecoder().decode(plainBuf);

  return {
    uid: rec.uid,
    username: rec.username,
    displayName: rec.displayName,
    authEmail: rec.authEmail,
    method: 'password',
    password,
  };
}

export async function clearOwnerDevicePass(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECORD_STORE, 'readwrite');
      tx.objectStore(RECORD_STORE).delete('owner_vault');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function markDevice2FATrusted(uid: string): Promise<string> {
  const deviceId = getOrCreateStableDeviceId();
  if (typeof indexedDB === 'undefined') return deviceId;
  try {
    const db = await openVaultDb();
    const record: Trusted2FARecord = {
      id: `trust_${uid}`,
      uid,
      deviceId,
      expiresAtMs: Date.now() + 30 * 24 * 60 * 60 * 1000,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECORD_STORE, 'readwrite');
      tx.objectStore(RECORD_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
  return deviceId;
}

export async function clearDevice2FATrust(uid: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECORD_STORE, 'readwrite');
      tx.objectStore(RECORD_STORE).delete(`trust_${uid}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function isDevice2FATrusted(
  uid: string,
  serverTrustedDeviceIds?: string[]
): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  try {
    const deviceId = getOrCreateStableDeviceId();
    if (!serverTrustedDeviceIds || !serverTrustedDeviceIds.includes(deviceId)) {
      return false;
    }
    const db = await openVaultDb();
    const rec = await new Promise<Trusted2FARecord | undefined>((resolve, reject) => {
      const tx = db.transaction(RECORD_STORE, 'readonly');
      const req = tx.objectStore(RECORD_STORE).get(`trust_${uid}`);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return Boolean(rec && rec.deviceId === deviceId && rec.expiresAtMs > Date.now());
  } catch {
    return false;
  }
}
