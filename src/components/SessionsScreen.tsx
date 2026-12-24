import {
  ChevronDown,
  ChevronUp,
  Download,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  buildAllSessionsMarkdown,
  buildSingleSessionMarkdown,
  cleanTranscriptText,
  sanitizeFilenamePart,
  triggerBlobDownload,
  triggerTextDownload,
} from '../markdownExport';
import { getAudioBlob } from '../storage';
import type { FamilySetup, StorySession } from '../types';

interface SessionsScreenProps {
  setup: FamilySetup;
  sessions: StorySession[];
  onDeleteSession: (sessionId: string) => void;
  onRetrySummary: (session: StorySession) => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins === 0) return `${secs} שנ׳`;
  return `${mins} דק׳ ${secs > 0 ? `${secs} שנ׳` : ''}`.trim();
}

export function SessionsScreen({
  setup,
  sessions,
  onDeleteSession,
  onRetrySummary,
}: SessionsScreenProps) {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioMessage, setAudioMessage] = useState<Record<string, string>>({});
  const [expandedTranscriptId, setExpandedTranscriptId] = useState<string | null>(null);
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
      const blob = await getAudioBlob(session.id);
      if (!blob || blob.size === 0) {
        setAudioMessage((prev) => ({
          ...prev,
          [session.id]: 'לא נמצאה הקלטה שמורה לשיחה זו.',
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
          [session.id]: 'לא ניתן לנגן את קובץ ההקלטה בדפדפן זה.',
        }));
        stopAudio();
      };

      await audio.play();
      setPlayingId(session.id);
    } catch (err) {
      console.error('Failed to play session audio:', err);
      setAudioMessage((prev) => ({
        ...prev,
        [session.id]: 'אירעה שגיאה בטעינת ההקלטה.',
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
      const blob = await getAudioBlob(session.id);
      if (!blob || blob.size === 0) {
        setAudioMessage((prev) => ({
          ...prev,
          [session.id]: 'לא נמצאה הקלטה להורדה לשיחה זו.',
        }));
        return;
      }
      const n = sessionNumberMap.get(session.id) || 1;
      const preferred = sanitizeFilenamePart(
        session.grandparentPreferredName || setup.preferredName || 'story'
      );
      triggerBlobDownload(`stories-${preferred}-session-${n}.webm`, blob);
    } catch (err) {
      console.error('Failed to download audio:', err);
      setAudioMessage((prev) => ({
        ...prev,
        [session.id]: 'אירעה שגיאה בהורדת ההקלטה.',
      }));
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 py-8 md:py-12">
      <div
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-6 mb-8 border-b"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div>
          <h1 className="text-3xl md:text-4xl font-bold mb-2">שיחות קודמות</h1>
          <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
            צפייה בתמלולים, סיכומים, הקלטות והורדה כקובץ Markdown אחד עבור ספר המשפחה. חלקים פרטיים לעולם לא נכללים בקובץ ההורדה.
          </p>
        </div>

        {sortedSessions.length > 0 && (
          <button
            type="button"
            onClick={handleDownloadAll}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-base font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
            }}
          >
            <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>הורדת כל השיחות בקובץ אחד</span>
          </button>
        )}
      </div>

      {sortedSessions.length === 0 ? (
        <div
          className="rounded-xl border p-12 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <p className="text-xl font-semibold mb-2">עדיין לא נשמרו שיחות</p>
          <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
            לאחר השיחה הראשונה במסך ״שיחה״, היא תופיע כאן אוטומטית עם ההקלטה, הסיכום והתמלול.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {sortedSessions.map((session) => {
            const sessionNumber = sessionNumberMap.get(session.id) || 1;
            const isPlaying = playingId === session.id;
            const isTranscriptOpen = expandedTranscriptId === session.id;
            const isConfirmingDelete = confirmDeleteId === session.id;
            const privateCount = session.transcript.filter((t) => t.isPrivate).length;

            return (
              <article
                key={session.id}
                className="rounded-xl border p-6 space-y-5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                {/* Header row: clean unboxed metadata */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-2xl font-bold">שיחה {sessionNumber}</h2>
                    <div
                      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>{session.dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.startTimeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(session.durationSeconds)}</span>
                      {session.status === 'in_progress' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span style={{ color: 'var(--danger-text)' }}>נקטעה באמצע</span>
                        </>
                      )}
                      {privateCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{privateCount} קטעים פרטיים</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Delete control with inline confirmation (no window.confirm) */}
                  <div>
                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (isPlaying) stopAudio();
                            onDeleteSession(session.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer border"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            borderColor: 'var(--danger-border)',
                            color: 'var(--danger-text)',
                          }}
                        >
                          אישור מחיקה
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer border"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          ביטול
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(session.id)}
                        aria-label={`מחיקת שיחה ${sessionNumber}`}
                        className="p-2 rounded-lg border cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Summary */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold">סיכום</h3>
                    {(session.summaryStatus === 'error' ||
                      (session.summaryStatus === 'pending' && session.transcript.length > 0)) && (
                      <button
                        type="button"
                        onClick={() => onRetrySummary(session)}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold cursor-pointer"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>יצירת סיכום</span>
                      </button>
                    )}
                  </div>
                  <p className="text-base leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    {session.summaryStatus === 'loading'
                      ? 'מכין סיכום קצר מהשיחה...'
                      : session.summary.trim()
                        ? session.summary
                        : session.summaryStatus === 'error'
                          ? 'לא הצלחנו ליצור סיכום כרגע. אפשר לנסות שוב בלחיצה למעלה.'
                          : 'עדיין לא נוצר סיכום.'}
                  </p>
                </div>

                {/* Topics & Family gaps */}
                {(session.topics.length > 0 || session.gaps.length > 0) && (
                  <div
                    className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    {session.topics.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-base font-bold">נושאים שעלו</h3>
                        <ul className="space-y-1.5 text-sm" style={{ color: 'var(--text-primary)' }}>
                          {session.topics.map((t, idx) => (
                            <li key={idx}>
                              <span className="font-semibold">{t.topic}</span>
                              {t.summary ? `: ${t.summary}` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {session.gaps.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-base font-bold">שאלות פתוחות למשפחה</h3>
                        <ul className="space-y-1.5 text-sm" style={{ color: 'var(--text-primary)' }}>
                          {session.gaps.map((g, idx) => (
                            <li key={idx}>• {g.question}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Technical errors (only for family/team, never shown to grandparent) */}
                {session.errors.length > 0 && (
                  <div
                    className="rounded-lg border p-4 space-y-1.5 text-sm"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      borderColor: 'var(--danger-border)',
                      color: 'var(--danger-text)',
                    }}
                  >
                    <p className="font-bold">שגיאות טכניות ({session.errors.length})</p>
                    <ul className="space-y-1 tabular-nums">
                      {session.errors.map((err, idx) => (
                        <li key={idx} dir="ltr" className="text-right">
                          {err.time} {err.context ? `[${err.context}]` : ''} {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Action buttons */}
                <div
                  className="flex flex-wrap items-center gap-3 pt-4 border-t"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => handlePlayToggle(session)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: isPlaying ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: isPlaying ? 'var(--accent-primary)' : 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{isPlaying ? 'עצירת השמעה' : 'השמעת הקלטה'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(session)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>הורדת שיחה זו (.md)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDownloadAudio(session)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>הורדת הקלטה (.webm)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTranscriptId(isTranscriptOpen ? null : session.id)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0 mr-auto"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>{isTranscriptOpen ? 'הסתרת תמלול' : 'הצגת תמלול'}</span>
                    {isTranscriptOpen ? (
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {audioMessage[session.id] && (
                  <p className="text-sm" style={{ color: 'var(--danger-text)' }}>
                    {audioMessage[session.id]}
                  </p>
                )}

                {/* In-app transcript preview (includes private turns marked clearly) */}
                {isTranscriptOpen && (
                  <div
                    className="rounded-lg border p-5 space-y-4 mt-2"
                    style={{
                      backgroundColor: 'var(--bg-surface-soft)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    {session.transcript.length === 0 ? (
                      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                        אין תמלול שמור לשיחה זו.
                      </p>
                    ) : (
                      session.transcript.map((turn) => {
                        const speakerLabel =
                          turn.speakerRole === 'interviewer'
                            ? 'מראיין'
                            : session.grandparentPreferredName || setup.preferredName || 'סבא/סבתא';
                        const cleaned = cleanTranscriptText(turn.text);
                        return (
                          <div
                            key={turn.id}
                            className={`text-base leading-relaxed ${
                              turn.isPrivate ? 'rounded-lg border p-3' : ''
                            }`}
                            style={
                              turn.isPrivate
                                ? {
                                    backgroundColor: 'var(--private-bg)',
                                    borderColor: 'var(--private-border)',
                                  }
                                : undefined
                            }
                          >
                            <div className="flex flex-wrap items-center gap-2 text-sm mb-0.5">
                              <span className="font-bold">{speakerLabel}</span>
                              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                {turn.time}
                              </span>
                              {turn.isPrivate && (
                                <span
                                  className="inline-flex items-center gap-1 font-semibold"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>חלק פרטי — לא ייכלל בקובץ ההורדה</span>
                                </span>
                              )}
                            </div>
                            <p>{cleaned}</p>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
