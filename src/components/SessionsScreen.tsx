import { useEffect, useRef, useState } from 'react';
import {
  buildAllSessionsMarkdown,
  buildSingleSessionMarkdown,
  cleanTranscriptText,
  sanitizeFilenamePart,
  triggerBlobDownload,
  triggerTextDownload,
} from '../markdownExport';
import { audioExtension } from '../cloud/rows';
import type { FamilySetup, StorySession } from '../types';
import { BookBlock } from './BookBlock';

interface SessionsScreenProps {
  setup: FamilySetup;
  sessions: StorySession[];
  /** From this device, or from the account when it is not here. */
  getRecording: (session: StorySession) => Promise<Blob | null>;
  onDeleteSession: (sessionId: string) => void;
  onRetrySummary: (session: StorySession) => void;
}

const DATE_FORMAT = new Intl.DateTimeFormat('he-IL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 1) return 'פחות מדקה';
  if (mins === 1) return 'דקה אחת';
  return `${mins} דקות`;
}

const QUIET_BUTTON =
  'min-h-12 font-semibold text-cloth underline decoration-1 underline-offset-6 hover:decoration-2';

export function SessionsScreen({
  setup,
  sessions,
  getRecording,
  onDeleteSession,
  onRetrySummary,
}: SessionsScreenProps) {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioMessage, setAudioMessage] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Number sessions chronologically so Session 1 is always the oldest
  const chronologicalIds = sessions
    .slice()
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => s.id);
  const sessionNumberMap = new Map<string, number>();
  chronologicalIds.forEach((id, idx) => sessionNumberMap.set(id, idx + 1));

  // Display newest first
  const sortedSessions = sessions
    .slice()
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setPlayingId(null);
  };

  useEffect(() => {
    return () => stopAudio();
  }, []);

  const handlePlayToggle = async (session: StorySession) => {
    if (playingId === session.id) {
      stopAudio();
      return;
    }

    stopAudio();
    try {
      const blob = await getRecording(session);
      if (!blob || blob.size === 0) {
        setAudioMessage((prev) => ({
          ...prev,
          [session.id]: 'אין הקלטה של השיחה הזאת.',
        }));
        return;
      }

      setAudioMessage((prev) => ({ ...prev, [session.id]: '' }));
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioUrlRef.current = url;
      audioRef.current = audio;

      audio.onended = () => stopAudio();
      audio.onerror = () => {
        setAudioMessage((prev) => ({
          ...prev,
          [session.id]: 'הדפדפן הזה לא יודע לנגן את ההקלטה. אפשר להוריד אותה ולפתוח במכשיר אחר.',
        }));
        stopAudio();
      };

      await audio.play();
      setPlayingId(session.id);
    } catch (err) {
      console.error('Failed to play session audio:', err);
      setAudioMessage((prev) => ({
        ...prev,
        [session.id]: 'ההקלטה לא נטענה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.',
      }));
    }
  };

  const handleDownloadAll = () => {
    const preferred = sanitizeFilenamePart(setup.preferredName || setup.fullName || 'stories');
    const filename = `stories-${preferred}.md`;
    const md = buildAllSessionsMarkdown(sessions, setup);
    triggerTextDownload(filename, md);
  };

  const handleDownloadSingle = (session: StorySession) => {
    const n = sessionNumberMap.get(session.id) || 1;
    const preferred = sanitizeFilenamePart(
      session.grandparentPreferredName || setup.preferredName || 'story'
    );
    const filename = `stories-${preferred}-session-${n}.md`;
    const md = buildSingleSessionMarkdown(session, n, setup);
    triggerTextDownload(filename, md);
  };

  const handleDownloadAudio = async (session: StorySession) => {
    try {
      const blob = await getRecording(session);
      if (!blob || blob.size === 0) {
        setAudioMessage((prev) => ({
          ...prev,
          [session.id]: 'אין הקלטה של השיחה הזאת.',
        }));
        return;
      }
      const n = sessionNumberMap.get(session.id) || 1;
      const preferred = sanitizeFilenamePart(
        session.grandparentPreferredName || setup.preferredName || 'story'
      );
      triggerBlobDownload(`stories-${preferred}-session-${n}.${audioExtension(blob.type)}`, blob);
    } catch (err) {
      console.error('Failed to download audio:', err);
      setAudioMessage((prev) => ({
        ...prev,
        [session.id]: 'ההקלטה לא ירדה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.',
      }));
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-5 pt-10 pb-20">
      <div className="grid items-end gap-x-12 gap-y-6 pb-10 sm:grid-cols-[1fr_16rem]">
        <div className="space-y-4">
          <h1 className="text-4xl font-bold">שיחות קודמות</h1>
          {sortedSessions.length > 0 ? (
            <>
              <p className="max-w-[56ch] text-ink-soft">
                הקובץ לספר כולל את כל השיחות, בלי החלקים שביקשו לא לכתוב.
              </p>
              <button
                type="button"
                onClick={handleDownloadAll}
                className="min-h-13 rounded-xl bg-cloth px-6 font-bold text-on-cloth hover:bg-cloth-deep"
              >
                להוריד את הקובץ לספר
              </button>
            </>
          ) : (
            <p className="max-w-[56ch] text-ink-soft">
              עוד אין שיחות. אחרי השיחה הראשונה יופיעו כאן ההקלטה, הסיכום והמילים שנאמרו.
            </p>
          )}
        </div>
        <BookBlock sessions={sessions} className="w-full max-w-64" />
      </div>

      {sortedSessions.map((session) => {
        const sessionNumber = sessionNumberMap.get(session.id) || 1;
        const isPlaying = playingId === session.id;
        const privateCount = session.transcript.filter((t) => t.isPrivate).length;
        const speakerName =
          session.grandparentPreferredName || setup.preferredName || 'סבא או סבתא';
        const canSummarize =
          session.transcript.length > 0 &&
          (session.summaryStatus === 'error' || session.summaryStatus === 'pending');

        return (
          <article
            key={session.id}
            className="grid gap-x-12 gap-y-6 border-t border-rule py-10 lg:grid-cols-[15rem_1fr]"
          >
            <div className="space-y-1">
              <h2 className="text-2xl font-bold">שיחה {sessionNumber}</h2>
              <p className="text-base text-ink-soft">
                {DATE_FORMAT.format(new Date(session.startedAt))}
              </p>
              <p className="text-base text-ink-soft">
                בשעה {session.startTimeLabel}, {formatDuration(session.durationSeconds)}
              </p>
              {session.status === 'in_progress' && (
                <p className="text-base font-semibold text-alert">השיחה נקטעה באמצע</p>
              )}
            </div>

            <div className="max-w-[65ch] space-y-6">
              <div className="space-y-2">
                <p className="text-xl leading-relaxed">
                  {session.summaryStatus === 'loading'
                    ? 'מכינים סיכום קצר.'
                    : session.summary.trim()
                      ? session.summary
                      : session.summaryStatus === 'error'
                        ? 'הסיכום לא נוצר. השיחה עצמה שמורה.'
                        : 'עוד אין סיכום לשיחה הזאת.'}
                </p>
                {canSummarize && (
                  <button
                    type="button"
                    onClick={() => onRetrySummary(session)}
                    className={QUIET_BUTTON}
                  >
                    ליצור סיכום
                  </button>
                )}
              </div>

              {session.gaps.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold">מה המשפחה יכולה להשלים</h3>
                  <ul className="list-disc space-y-1 ps-6">
                    {session.gaps.map((g, idx) => (
                      <li key={idx}>{g.question}</li>
                    ))}
                  </ul>
                </div>
              )}

              {session.topics.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold">על מה דיברו</h3>
                  <ul className="list-disc space-y-1 ps-6">
                    {session.topics.map((t, idx) => (
                      <li key={idx}>
                        {t.topic}
                        {t.summary ? `: ${t.summary}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => void handlePlayToggle(session)}
                  className="min-h-13 rounded-xl border-2 border-cloth px-6 font-bold text-cloth hover:bg-page-tint"
                >
                  {isPlaying ? 'לעצור את ההקלטה' : 'לשמוע את ההקלטה'}
                </button>
              </div>

              {audioMessage[session.id] && (
                <p role="status" className="font-semibold text-alert">
                  {audioMessage[session.id]}
                </p>
              )}

              {session.transcript.length > 0 && (
                <details className="group">
                  <summary className={`${QUIET_BUTTON} inline-flex list-none items-center`}>
                    <span className="group-open:hidden">לקרוא את השיחה</span>
                    <span className="hidden group-open:inline">לסגור את השיחה</span>
                  </summary>
                  <div className="space-y-5 pt-4">
                    {privateCount > 0 && (
                      <p className="text-base text-ink-soft">
                        החלקים על הרקע הצבעוני פרטיים. הם לא נכנסים לקובץ לספר, אבל נשמעים בהקלטה.
                      </p>
                    )}
                    {session.transcript.map((turn) => {
                      const interviewer = turn.speakerRole === 'interviewer';
                      return (
                        <div
                          key={turn.id}
                          className={turn.isPrivate ? 'rounded-lg bg-private p-4' : undefined}
                        >
                          <p className="text-base font-semibold text-ink-soft">
                            {interviewer ? 'המראיין' : speakerName}
                            {turn.isPrivate ? ' (פרטי)' : ''}
                          </p>
                          <p className={interviewer ? 'text-ink-soft' : undefined}>
                            {cleanTranscriptText(turn.text)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}

              {confirmDeleteId === session.id ? (
                <div className="space-y-3">
                  <p>השיחה וההקלטה יימחקו, ואי אפשר לשחזר אותן.</p>
                  <div className="flex flex-wrap gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        if (isPlaying) stopAudio();
                        onDeleteSession(session.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-13 rounded-xl bg-alert px-6 font-bold text-white"
                    >
                      למחוק את שיחה {sessionNumber}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-13 rounded-xl px-6 font-semibold hover:bg-page-tint"
                    >
                      לא למחוק
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-8 gap-y-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(session)}
                    className={QUIET_BUTTON}
                  >
                    להוריד את הטקסט
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadAudio(session)}
                    className={QUIET_BUTTON}
                  >
                    להוריד את ההקלטה
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(session.id)}
                    className="min-h-12 font-semibold text-alert underline decoration-1 underline-offset-6 hover:decoration-2"
                  >
                    למחוק את השיחה
                  </button>
                </div>
              )}

              {/* For the team only. The grandparent never opens this screen. */}
              {session.errors.length > 0 && (
                <details>
                  <summary className="inline-flex min-h-12 list-none items-center text-base text-ink-soft underline decoration-1 underline-offset-6">
                    פרטים טכניים לצוות
                  </summary>
                  <ul dir="ltr" className="space-y-1 pt-2 text-start text-base break-words">
                    {session.errors.map((err, idx) => (
                      <li key={idx}>
                        {err.time} {err.context ? `[${err.context}]` : ''} {err.message}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </article>
        );
      })}
    </main>
  );
}
