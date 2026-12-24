import type { StorySession } from '../types';
import { sessionFingerprint } from './rows';

export interface SyncPlan {
  /** New or changed here since the last save online. */
  push: StorySession[];
  /** Exist online but not on this device. */
  pull: string[];
  /** Were online and are gone, so the family deleted them on another device. */
  removeLocal: string[];
}

/**
 * Decides what moves where. `synced` maps a conversation id to its fingerprint when it was last
 * saved online from this device. It is what tells "deleted elsewhere" apart from "never saved yet",
 * so a deleted conversation never comes back from another device.
 */
export function planSync(
  local: StorySession[],
  remoteIds: string[],
  synced: Record<string, string>,
  pendingDeletes: string[]
): SyncPlan {
  const remote = new Set(remoteIds);
  const deleting = new Set(pendingDeletes);
  const localIds = new Set(local.map((s) => s.id));
  const plan: SyncPlan = { push: [], pull: [], removeLocal: [] };

  for (const session of local) {
    if (deleting.has(session.id)) continue;
    const lastSaved = synced[session.id];
    if (lastSaved !== undefined && !remote.has(session.id)) {
      plan.removeLocal.push(session.id);
    } else if (lastSaved !== sessionFingerprint(session)) {
      plan.push.push(session);
    }
  }
  for (const id of remoteIds) {
    if (!localIds.has(id) && !deleting.has(id)) plan.pull.push(id);
  }
  return plan;
}
