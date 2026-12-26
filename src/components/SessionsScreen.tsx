import { BookDownload } from './BookDownload';
import { forBook } from '../live/privacy';
import { Orchard } from './Album';
import { useEffect, useRef, useState } from 'react';
import {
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
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const request = useRef(0);
  const sortedSessions = sessions.slice().sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const numberFor = (id: string) => sessions.length - sortedSessions.findIndex(s => s.id === id);

  useEffect(() => () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  useEffect(() => () => { request.current++; }, []);

  const stopAudio = () => {
    request.current++;
    setAudioUrl(null);
    setPlayingId(null);
  };

  const reportError = (id: string, message: string) => {
    setAudioMessage(prev => ({ ...prev, [id]: message }));
  };

  const handlePlayToggle = async (session: StorySession) => {
    stopAudio();
    if (playingId === session.id) return;

    const current = request.current;
    setPlayingId(session.id);
    reportError(session.id, '');
    try {
      const blob = await getRecording(session);
      if (current !== request.current) return;
      if (blob?.size) {
        setAudioUrl(URL.createObjectURL(blob));
      } else {
        stopAudio();
        reportError(session.id, 'אין הקלטה של השיחה הזאת.');
      }
    } catch {
      if (current !== request.current) return;
      stopAudio();
      reportError(session.id, 'ההקלטה לא נטענה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.');
    }
  };

  const handleDownloadSingle = (session: StorySession) => {
    const n = numberFor(session.id);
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
      const n = numberFor(session.id);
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
    <main tabIndex={-1} className="album-width pt-12 pb-20">
      <div className="grid items-center gap-x-12 gap-y-6 pb-10 md:grid-cols-[1fr_30%]">
        <div className="space-y-4">
          <h1 className="album-heading">השיחות שלנו</h1>
          {sortedSessions.length > 0 ? (
            <BookDownload setup={setup} sessions={sessions} />
          ) : (
            <p className="max-w-[56ch] text-ink-soft">
              עוד אין שיחות. אחרי השיחה הראשונה יופיעו כאן ההקלטה, הסיכום והמילים שנאמרו.
            </p>
          )}
        </div>
        {sessions.length ? <BookBlock sessions={sessions} className="w-full max-w-72" /> : <Orchard />}
      </div>

      {sortedSessions.map((session) => {
        const sessionNumber = numberFor(session.id);
        const isPlaying = playingId === session.id;
        const book = forBook(session);
        const privateCount = book.transcript.filter((t) => t.isPrivate).length;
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
              <h2 className="font-cover text-4xl text-cloth">שיחה {sessionNumber}</h2>
              <p className="text-base text-ink-soft">
                {DATE_FORMAT.format(new Date(session.startedAt))}
              </p>
              <p className="text-base text-ink-soft">
                בשעה <bdi>{session.startTimeLabel}</bdi>, {formatDuration(session.durationSeconds)}
              </p>
              {privateCount > 0 && (
                <p className="mt-3 text-base font-semibold text-[var(--rust)]">
                  חלק מהשיחה פרטי. ההקלטה כוללת גם אותו.
                </p>
              )}
              {session.errors.some(e => e.context === 'indexeddb' || e.context === 'recorder') && (
                <p className="text-base font-semibold text-alert">ייתכן שחלק מההקלטה חסר.</p>
              )}
              {session.errors.some(e => e.context?.startsWith('live-')) && (
                <p className="text-base font-semibold text-alert">החיבור נקטע בשיחה. כדאי להשוות את התמליל להקלטה.</p>
              )}
              {session.status === 'in_progress' && (
                <p className="text-base font-semibold text-alert">השיחה נקטעה באמצע</p>
              )}
            </div>

            <div className="max-w-[65ch] space-y-6">
              <div className="space-y-2">
                <p dir="auto" className="text-xl leading-relaxed whitespace-pre-line">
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
                  {isPlaying ? 'לסגור את הנגן' : 'לשמוע את ההקלטה'}
                </button>
              </div>

              {isPlaying && (audioUrl ? (
                <audio controls autoPlay className="w-full" src={audioUrl}
                  aria-label={`הקלטה של שיחה ${sessionNumber}`}
                  onError={() => {
                    reportError(session.id, 'לא הצלחנו לנגן כאן. אפשר להוריד את ההקלטה ולפתוח במכשיר אחר.');
                    stopAudio();
                  }} />
              ) : <p role="status">טוענים את ההקלטה…</p>)}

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
                        הקטע שביקשו להשמיט והמשך השיחה מסומנים כפרטיים. ההקלטה נשארת מלאה. כדי לחזור לספר מתחילים שיחה חדשה.
                      </p>
                    )}
                    {book.transcript.map((turn) => {
                      const interviewer = turn.speakerRole === 'interviewer';
                      return (
                        <div
                          key={turn.id}
                          className={turn.isPrivate ? 'rounded-lg bg-private p-4' : undefined}
                        >
                          <p className="text-base font-semibold text-ink-soft">
                            {interviewer ? 'המראיין' : speakerName}
                            {turn.isPrivate ? ' (פרטי)' : ''} · <bdi>{turn.time}</bdi>
                          </p>
                          <p dir="auto" className={interviewer ? 'text-ink-soft' : undefined}>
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
