import { DEFAULT_LANGUAGE, DEFAULT_VOICE_NAME } from './config';
import type { AccessibilityPrefs, FamilySetup, StorySession } from './types';

const SETUP_KEY = 'saba_savta_family_setup_v1';
const SESSIONS_KEY = 'saba_savta_sessions_v1';
const PREFS_KEY = 'saba_savta_prefs_v1';

const DB_NAME = 'saba_savta_audio_db';
const DB_VERSION = 1;
const AUDIO_STORE = 'recordings';

export function createEmptyFamilySetup(): FamilySetup {
  return {
    fullName: '',
    preferredName: '',
    genderForm: 'male',
    birthYear: '',
    birthplace: '',
    languages: 'עברית',
    startLanguage: DEFAULT_LANGUAGE,
    mixesLanguages: false,
    keyPeople: [],
    keyPlacesAndDates: '',
    lovesToTalkAbout: '',
    familyHopes: '',
    sensitiveTopics: [],
    notes: '',
    familyMemberName: '',
    familyMemberRelation: '',
    sessionFocus: '',
    voiceName: DEFAULT_VOICE_NAME,
    personality: '',
  };
}

export function isSetupComplete(setup: FamilySetup): boolean {
  return Boolean(setup.fullName.trim() && setup.preferredName.trim());
}

export function loadFamilySetup(): FamilySetup {
  try {
    const raw = localStorage.getItem(SETUP_KEY);
    if (!raw) return createEmptyFamilySetup();
    const parsed = JSON.parse(raw) as Partial<FamilySetup>;
    return {
      ...createEmptyFamilySetup(),
      ...parsed,
      keyPeople: Array.isArray(parsed.keyPeople) ? parsed.keyPeople : [],
      sensitiveTopics: Array.isArray(parsed.sensitiveTopics) ? parsed.sensitiveTopics : [],
    };
  } catch (err) {
    console.error('Failed to load family setup from localStorage:', err);
    return createEmptyFamilySetup();
  }
}

export function saveFamilySetup(setup: FamilySetup): boolean {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    return true;
  } catch (err) {
    console.error('Failed to save family setup to localStorage:', err);
    return false;
  }
}

// Never replace the most recent transcript with an older copy after a quota failure.
// Let the family download it while the tab is open and retry saving on each write.
let unsaved: StorySession[] | null = null;
const unsavedAudio = new Map<string, Blob>();
export function hasUnsavedSessions(): boolean {
  return unsaved !== null || unsavedAudio.size > 0;
}

export function loadSessions(): StorySession[] {
  if (unsaved) return unsaved;
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StorySession[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => ({
      ...s,
      // The page was closed while the summary was being written, so nobody is writing it now.
      summaryStatus: s.summaryStatus === 'loading' ? 'pending' : s.summaryStatus,
      transcript: Array.isArray(s.transcript) ? s.transcript : [],
      topics: Array.isArray(s.topics) ? s.topics : [],
      gaps: Array.isArray(s.gaps) ? s.gaps : [],
      errors: Array.isArray(s.errors) ? s.errors : [],
    }));
  } catch (err) {
    console.error('Failed to load sessions from localStorage:', err);
    return [];
  }
}

export function saveSessions(sessions: StorySession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    unsaved = null;
  } catch (err) {
    if (!unsaved) console.error('Failed to save sessions to localStorage:', err);
    unsaved = sessions;
  }
}

export function upsertSession(updated: StorySession): StorySession[] {
  const existing = loadSessions();
  const idx = existing.findIndex((s) => s.id === updated.id);
  const next = idx >= 0 ? existing.map((s, i) => (i === idx ? updated : s)) : [updated, ...existing];
  saveSessions(next);
  return next;
}

export function removeSessionRecord(sessionId: string): StorySession[] {
  const next = loadSessions().filter((s) => s.id !== sessionId);
  saveSessions(next);
  return next;
}

export function loadAccessibilityPrefs(): AccessibilityPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { textSize: 'normal', contrast: 'warm' };
    const parsed = JSON.parse(raw) as Partial<AccessibilityPrefs>;
    return {
      textSize:
        parsed.textSize === 'large' || parsed.textSize === 'xlarge' ? parsed.textSize : 'normal',
      contrast: parsed.contrast === 'high' ? 'high' : 'warm',
    };
  } catch {
    return { textSize: 'normal', contrast: 'warm' };
  }
}

export function saveAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (err) {
    console.error('Failed to save accessibility preferences:', err);
  }
}

function openAudioDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open audio database.'));
  });
}

// String keys still hold legacy recordings and downloads. Composite keys keep
// recorder chunks in numeric order, without rewriting a growing file every time.
function chunks(id: string) {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
}

async function withAudioStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => () => T
): Promise<T> {
  const db = await openAudioDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, mode);
      tx.onabort = () => reject(tx.error ?? new Error('Recording transaction aborted.'));
      const result = run(tx.objectStore(AUDIO_STORE));
      tx.oncomplete = () => resolve(result());
    });
  } finally {
    db.close();
  }
}

export function saveAudioChunk(id: string, sequence: number, blob: Blob): Promise<void> {
  return withAudioStore('readwrite', store => {
    store.put(blob, [id, sequence]);
    return () => undefined;
  });
}

export function saveAudioBlob(id: string, blob: Blob): Promise<void> {
  return withAudioStore('readwrite', store => {
    store.put(blob, id);
    store.delete(chunks(id));
    return () => undefined;
  });
}

// Compact the journal into the original single-file format on a normal finish.
// If the device is full, keep the recording downloadable until the tab closes.
export async function finishRecording(id: string, blob: Blob, journalComplete: boolean): Promise<void> {
  try {
    await saveAudioBlob(id, blob);
  } catch (error) {
    if (journalComplete) return; // Every chunk is already on disk.
    unsavedAudio.set(id, blob);
    throw error;
  }
}

export function getAudioBlob(id: string): Promise<Blob | null> {
  const memory = unsavedAudio.get(id);
  if (memory) return Promise.resolve(memory);
  return withAudioStore('readonly', store => {
    const file = store.get(id);
    const parts = store.getAll(chunks(id));
    return () => file.result ?? (parts.result.length
      ? new Blob(parts.result, { type: parts.result[0].type })
      : null);
  });
}

export function deleteAudioBlob(id: string): Promise<void> {
  unsavedAudio.delete(id);
  return withAudioStore('readwrite', store => {
    store.delete(id);
    store.delete(chunks(id));
    return () => undefined;
  });
}

/** Removes the family's details, conversations and recordings from this device. */
export async function clearFamilyFromDevice(): Promise<void> {
  const ids = loadSessions().map((s) => s.id);
  localStorage.removeItem(SETUP_KEY);
  localStorage.removeItem(SESSIONS_KEY);
  unsaved = null;
  await Promise.all(ids.map((id) => deleteAudioBlob(id)));
}
