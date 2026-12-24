import type { FamilySetup, StorySession, TranscriptTurn } from '../types';

/** Conversions between what the app keeps on the device and the Supabase tables. */

export interface SessionRow {
  id: string;
  family_id: string;
  status: StorySession['status'];
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  topics: StorySession['topics'];
  gaps: StorySession['gaps'];
  errors: StorySession['errors'];
  summary: string;
  summary_status: StorySession['summaryStatus'];
  audio_path: string | null;
  audio_mime_type: string | null;
  updated_at: string;
}

export interface TurnRow {
  session_id: string;
  seq: number;
  speaker_role: TranscriptTurn['speakerRole'];
  text: string;
  spoken_at: string;
  is_private: boolean;
  private_reason: string | null;
}

export function toSessionRow(
  session: StorySession,
  familyId: string,
  audioPath: string | null
): SessionRow {
  return {
    id: session.id,
    family_id: familyId,
    status: session.status,
    started_at: session.startedAt,
    ended_at: session.endedAt ?? null,
    duration_seconds: session.durationSeconds,
    topics: session.topics,
    gaps: session.gaps,
    errors: session.errors,
    summary: session.summary,
    // "loading" belongs to one open tab. Another device should offer to try again.
    summary_status: session.summaryStatus === 'loading' ? 'pending' : session.summaryStatus,
    audio_path: audioPath,
    audio_mime_type: session.audioMimeType ?? null,
    updated_at: new Date().toISOString(),
  };
}

export function toTurnRows(session: StorySession): TurnRow[] {
  return session.transcript.map((turn, seq) => ({
    session_id: session.id,
    seq,
    speaker_role: turn.speakerRole,
    text: turn.text,
    spoken_at: turn.time,
    is_private: turn.isPrivate ?? false,
    private_reason: turn.privateReason ?? null,
  }));
}

export function fromRows(row: SessionRow, turns: TurnRow[], preferredName: string): StorySession {
  const started = new Date(row.started_at);
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    id: row.id,
    startedAt: started.toISOString(),
    endedAt: row.ended_at ? new Date(row.ended_at).toISOString() : undefined,
    dateLabel: `${started.getFullYear()}-${two(started.getMonth() + 1)}-${two(started.getDate())}`,
    startTimeLabel: `${two(started.getHours())}:${two(started.getMinutes())}`,
    durationSeconds: row.duration_seconds,
    status: row.status,
    transcript: turns
      .slice()
      .sort((a, b) => a.seq - b.seq)
      .map((t) => ({
        id: `${row.id}_${t.seq}`,
        speakerRole: t.speaker_role,
        speaker: t.speaker_role === 'interviewer' ? 'Interviewer' : preferredName,
        text: t.text,
        time: t.spoken_at,
        ...(t.is_private
          ? { isPrivate: true, privateReason: t.private_reason ?? undefined }
          : {}),
      })),
    topics: row.topics,
    gaps: row.gaps,
    errors: row.errors,
    summary: row.summary,
    summaryStatus: row.summary_status,
    hasAudio: Boolean(row.audio_path),
    audioMimeType: row.audio_mime_type ?? undefined,
    grandparentPreferredName: preferredName,
  };
}

/** Changes whenever something that is saved online changes. */
export function sessionFingerprint(s: StorySession): string {
  const chars = s.transcript.reduce((n, t) => n + t.text.length + (t.isPrivate ? 1 : 0), 0);
  return [
    s.status,
    s.durationSeconds,
    s.transcript.length,
    chars,
    s.topics.length,
    s.gaps.length,
    s.summaryStatus === 'loading' ? 'pending' : s.summaryStatus,
    s.summary.length,
    s.hasAudio ? 1 : 0,
  ].join('|');
}

export function setupFingerprint(setup: FamilySetup): string {
  return JSON.stringify(setup, Object.keys(setup).sort().concat(['name', 'relation', 'topic', 'handlingNote']));
}

export function audioExtension(mimeType: string | undefined): 'webm' | 'm4a' | 'ogg' {
  if (mimeType?.includes('mp4')) return 'm4a';
  if (mimeType?.includes('ogg')) return 'ogg';
  return 'webm';
}
