import type { SupabaseClient } from '@supabase/supabase-js';
import {
  deleteAudioBlob,
  getAudioBlob,
  isSetupComplete,
  loadFamilySetup,
  loadSessions,
  removeSessionRecord,
  saveFamilySetup,
  upsertSession,
} from '../storage';
import type { FamilySetup, StorySession } from '../types';
import { loadMeta, saveMeta } from './meta';
import { planSync } from './plan';
import {
  audioExtension,
  fromRows,
  sessionFingerprint,
  setupFingerprint,
  toSessionRow,
  toTurnRows,
  type SessionRow,
  type TurnRow,
} from './rows';

const CONSENT_VERSION = '2026-12-beta';
const BUCKET = 'recordings';
/** Supabase returns at most this many rows per request. */
const PAGE = 1000;

/** The device holds another account's conversations. Mixing them would share a family's stories. */
export class OtherAccountError extends Error {}

/** Everything online was deleted from another device. Saving again would undo that. */
export class DeletedElsewhereError extends Error {}

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function audioPath(userId: string, session: Pick<StorySession, 'id' | 'audioMimeType'>): string {
  return `${userId}/${session.id}.${audioExtension(session.audioMimeType)}`;
}

async function syncSetup(db: SupabaseClient, userId: string): Promise<string> {
  const { data: family, error } = await db
    .from('families')
    .select('id, setup, consent_at')
    .maybeSingle<{ id: string; setup: FamilySetup; consent_at: string | null }>();
  check(error);

  const meta = loadMeta();
  const local = loadFamilySetup();
  const localPrint = setupFingerprint(local);
  const remoteReady = family !== null && isSetupComplete({ ...local, ...family.setup });
  // On a device's first save, details that are already online win over what was typed here.
  const firstTime = meta.setupSynced === null;
  const changedHere = localPrint !== meta.setupSynced;

  if (!family && !firstTime) throw new DeletedElsewhereError();
  if (family && remoteReady && (firstTime || !changedHere || !isSetupComplete(local))) {
    const merged = { ...local, ...family.setup };
    if (!saveFamilySetup(merged)) throw new Error('Could not save family details locally.');
    saveMeta({ ...meta, setupSynced: setupFingerprint(merged) });
    return family.id;
  }
  if (family && !changedHere) return family.id;

  const consentAt = family?.consent_at ?? meta.consentAt;
  if (!consentAt) throw new Error('Consent is missing, so nothing was saved online.');
  const { data: saved, error: saveError } = await db
    .from('families')
    .upsert(
      {
        owner_user_id: userId,
        setup: local,
        consent_at: consentAt,
        consent_version: CONSENT_VERSION,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_user_id' }
    )
    .select('id')
    .single<{ id: string }>();
  check(saveError);
  saveMeta({ ...loadMeta(), setupSynced: localPrint });
  return saved!.id;
}

async function pushSession(
  db: SupabaseClient,
  userId: string,
  familyId: string,
  session: StorySession
): Promise<void> {
  const print = sessionFingerprint(session);
  const path = session.hasAudio ? audioPath(userId, session) : null;
  check((await db.from('sessions').upsert(toSessionRow(session, familyId, path))).error);

  const turns = toTurnRows(session);
  for (let i = 0; i < turns.length; i += PAGE) {
    check((await db.from('transcript_turns').upsert(turns.slice(i, i + PAGE))).error);
  }
  check(
    (await db.from('transcript_turns').delete().eq('session_id', session.id).gte('seq', turns.length))
      .error
  );

  const blob = path ? await getAudioBlob(session.id) : null;
  if (path && blob && loadMeta().audioSizes[session.id] !== blob.size) {
    const { error } = await db.storage
      .from(BUCKET)
      .upload(path, blob, { upsert: true, contentType: blob.type.split(';')[0] || 'audio/webm' });
    check(error);
    const meta = loadMeta();
    saveMeta({ ...meta, audioSizes: { ...meta.audioSizes, [session.id]: blob.size } });
  }

  const meta = loadMeta();
  saveMeta({ ...meta, synced: { ...meta.synced, [session.id]: print } });
}

async function fetchTurns(db: SupabaseClient, sessionId: string): Promise<TurnRow[]> {
  const all: TurnRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('transcript_turns')
      .select('*')
      .eq('session_id', sessionId)
      .order('seq')
      .range(from, from + PAGE - 1);
    check(error);
    all.push(...((data ?? []) as TurnRow[]));
    if (!data || data.length < PAGE) return all;
  }
}

async function removeFiles(db: SupabaseClient, userId: string, ids: string[]): Promise<void> {
  const paths = ids.flatMap((id) => ['webm', 'm4a', 'ogg'].map((ext) => `${userId}/${id}.${ext}`));
  for (let i = 0; i < paths.length; i += 300) {
    check((await db.storage.from(BUCKET).remove(paths.slice(i, i + 300))).error);
  }
}

/** Brings the device and the account to the same state. Safe to repeat after any failure. */
export async function syncFamily(db: SupabaseClient, userId: string): Promise<void> {
  const meta = loadMeta();
  if (meta.userId && meta.userId !== userId) throw new OtherAccountError();
  if (!meta.userId) saveMeta({ ...meta, userId });

  const familyId = await syncSetup(db, userId);
  const preferredName = loadFamilySetup().preferredName;

  const deletes = loadMeta().pendingDeletes;
  if (deletes.length > 0) {
    // Files first: once the row is gone, nothing points at a recording that was left behind.
    await removeFiles(db, userId, deletes);
    check((await db.from('sessions').delete().in('id', deletes)).error);
    const now = loadMeta();
    saveMeta({ ...now, pendingDeletes: now.pendingDeletes.filter((id) => !deletes.includes(id)) });
  }

  const { data, error } = await db.from('sessions').select('*').order('started_at');
  check(error);
  const rows = (data ?? []) as SessionRow[];
  const { synced, pendingDeletes } = loadMeta();
  const plan = planSync(loadSessions(), rows.map((r) => r.id), synced, pendingDeletes);

  for (const id of plan.removeLocal) {
    removeSessionRecord(id);
    await deleteAudioBlob(id);
    const now = loadMeta();
    delete now.synced[id];
    saveMeta(now);
  }
  for (const id of plan.pull) {
    const row = rows.find((r) => r.id === id)!;
    const session = fromRows(row, await fetchTurns(db, id), preferredName);
    upsertSession(session);
    const now = loadMeta();
    saveMeta({ ...now, synced: { ...now.synced, [id]: sessionFingerprint(session) } });
  }
  for (const session of plan.push) {
    await pushSession(db, userId, familyId, session);
  }
}

export async function downloadRecording(
  db: SupabaseClient,
  userId: string,
  session: StorySession
): Promise<Blob | null> {
  const { data, error } = await db.storage.from(BUCKET).download(audioPath(userId, session));
  check(error);
  return data;
}

/** Deletes everything this account saved online. The device copy is the caller's to clear. */
export async function deleteFamilyOnline(db: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await db.from('sessions').select('id');
  check(error);
  const ids = new Set([...(data ?? []).map((r) => r.id as string), ...loadMeta().pendingDeletes]);
  await removeFiles(db, userId, [...ids]);
  check((await db.from('families').delete().eq('owner_user_id', userId)).error);
}
