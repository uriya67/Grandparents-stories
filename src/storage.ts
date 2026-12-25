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

export function saveFamilySetup(setup: FamilySetup): void {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  } catch (err) {
    console.error('Failed to save family setup to localStorage:', err);
  }
}

export function loadSessions(): StorySession[] {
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
  } catch (err) {
    console.error('Failed to save sessions to localStorage:', err);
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

export async function saveAudioBlob(sessionId: string, blob: Blob): Promise<void> {
  const db = await openAudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    const store = tx.objectStore(AUDIO_STORE);
    const req = store.put(blob, sessionId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to store audio blob.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function getAudioBlob(sessionId: string): Promise<Blob | null> {
  const db = await openAudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const store = tx.objectStore(AUDIO_STORE);
    const req = store.get(sessionId);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error || new Error('Failed to read audio blob.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function deleteAudioBlob(sessionId: string): Promise<void> {
  const db = await openAudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    const store = tx.objectStore(AUDIO_STORE);
    const req = store.delete(sessionId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to delete audio blob.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

/** Removes the family's details, conversations and recordings from this device. */
export async function clearFamilyFromDevice(): Promise<void> {
  const ids = loadSessions().map((s) => s.id);
  localStorage.removeItem(SETUP_KEY);
  localStorage.removeItem(SESSIONS_KEY);
  await Promise.all(ids.map((id) => deleteAudioBlob(id)));
}
