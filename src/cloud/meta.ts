const META_KEY = 'saba_savta_cloud_v1';

/** What this device remembers about the account it saves to. */
export interface CloudMeta {
  /** The account whose conversations are on this device. */
  userId: string | null;
  consentAt: string | null;
  /** Conversation id to its fingerprint when it was last saved online. */
  synced: Record<string, string>;
  /** Conversation id to the size of the recording that was uploaded. */
  audioSizes: Record<string, number>;
  setupSynced: string | null;
  /** Deleted here, still to be deleted online. */
  pendingDeletes: string[];
}

export function emptyMeta(): CloudMeta {
  return {
    userId: null,
    consentAt: null,
    synced: {},
    audioSizes: {},
    setupSynced: null,
    pendingDeletes: [],
  };
}

export function loadMeta(): CloudMeta {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? { ...emptyMeta(), ...(JSON.parse(raw) as Partial<CloudMeta>) } : emptyMeta();
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(meta: CloudMeta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch (err) {
    console.error('Failed to store the online-saving state:', err);
  }
}
