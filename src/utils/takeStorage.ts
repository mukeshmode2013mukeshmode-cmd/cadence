import type { TakeRecord, VoiceProfile } from '../types';

const DB_NAME = 'cadence-studio-db';
const DB_VERSION = 1;
const BLOB_STORE = 'audio-blobs';

const TAKES_META_KEY = 'cadence.takes.v1';
const PROFILES_KEY = 'cadence.profiles.v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open storage'));
  });
}

export async function saveAudioBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal in private browsing contexts
  }
}

export async function loadAudioBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteAudioBlob(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export function loadSavedTakesMeta(): TakeRecord[] {
  try {
    const raw = localStorage.getItem(TAKES_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TakeRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveTakesMeta(takes: TakeRecord[]): void {
  try {
    const serializable = takes
      .filter((t) => !t.isReference)
      .map(({ audioUrl: _drop, ...rest }) => rest);
    localStorage.setItem(TAKES_META_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore quota issues
  }
}

export function loadSavedProfiles(): VoiceProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VoiceProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomProfiles(profiles: VoiceProfile[]): void {
  try {
    const custom = profiles
      .filter((p) => !p.isDefault)
      .map(({ audioUrl: _drop, ...rest }) => ({ ...rest, audioUrl: '' }));
    localStorage.setItem(PROFILES_KEY, JSON.stringify(custom));
  } catch {
    // Ignore quota issues
  }
}
