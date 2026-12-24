import { Mic, Square, BookOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HERO_IMAGE_PATH } from '../config';
import type { StoryLiveController } from '../live/liveSession';
import type {
  AccessibilityPrefs,
  ContrastMode,
  FamilySetup,
  StorySession,
  TextSizeLevel,
} from '../types';

type TalkPhase = 'ready' | 'connecting' | 'talking' | 'ended' | 'error';

interface TalkScreenProps {
  setup: FamilySetup;
  sessions: StorySession[];
  prefs: AccessibilityPrefs;
  onPrefsChange: (next: AccessibilityPrefs) => void;
  onSessionUpdate: (session: StorySession) => void;
  onSessionCompleted: (session: StorySession) => void;
  /** True from the start press until the conversation is over. */
  onLiveChange: (live: boolean) => void;
}

const TEXT_SIZE_OPTIONS: { id: TextSizeLevel; label: string }[] = [
  { id: 'normal', label: 'רגיל' },
  { id: 'large', label: 'גדול' },
  { id: 'xlarge', label: 'גדול מאוד' },
];

export function TalkScreen({
  setup,
  sessions,
  prefs,
  onPrefsChange,
  onSessionUpdate,
  onSessionCompleted,
  onLiveChange,
}: TalkScreenProps) {
  const [phase, setPhase] = useState<TalkPhase>('ready');
  const [imageFailed, setImageFailed] = useState(false);
  const controllerRef = useRef<StoryLiveController | null>(null);

  const live = phase === 'connecting' || phase === 'talking';
  useEffect(() => {
    onLiveChange(live);
    return () => onLiveChange(false);
  }, [live, onLiveChange]);

  const isFemale = setup.genderForm === 'female';
  const name = setup.preferredName.trim() || (isFemale ? 'סבתא' : 'סבא');

  // Stop any live session cleanly if the user switches away or closes tab
  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        void controllerRef.current.stopManual();
        controllerRef.current = null;
      }
    };
  }, []);

  const handleStart = async () => {
    setPhase('connecting');
    try {
      // Lazy-load Gemini Live & audio module ONLY when the user presses Start talking
      const { StoryLiveController: ControllerClass } = await import('../live/liveSession');
      const controller = new ControllerClass(setup, sessions, {
        onSessionUpdate,
        onSessionEnded: (completed) => {
          controllerRef.current = null;
          onSessionCompleted(completed);
          setPhase('ended');
        },
        onFatalError: (partialSession, technicalMessage) => {
          console.error('[SabaSavtaStories] Fatal session error:', technicalMessage);
          controllerRef.current = null;
          if (partialSession) {
            onSessionCompleted(partialSession);
          }
          setPhase('error');
        },
      });
      controllerRef.current = controller;
      await controller.start();
      setPhase('talking');
    } catch (err) {
      console.error('[SabaSavtaStories] Failed to start session:', err);
      controllerRef.current = null;
      setPhase('error');
    }
  };

  const handleFinish = async () => {
    const controller = controllerRef.current;
    if (!controller) {
      setPhase('ended');
      return;
    }
    await controller.stopManual();
  };

  const toggleContrast = () => {
    const next: ContrastMode = prefs.contrast === 'high' ? 'warm' : 'high';
    onPrefsChange({ ...prefs, contrast: next });
  };

  // After the session ends: show a warm "Thank you, see you next time" screen and nothing else.
  if (phase === 'ended') {
    return (
      <main className="min-h-[calc(100vh-80px)] flex items-center justify-center px-6 py-16">
        <div className="max-w-2xl w-full text-center space-y-6">
          <h1 className="text-4xl md:text-5xl font-bold talk-prose leading-tight">
            תודה רבה, נתראה בפעם הבאה
          </h1>
          <p className="talk-prose" style={{ color: 'var(--text-secondary)' }}>
            היה נעים מאוד להקשיב לך היום, {name}.
          </p>
        </div>
      </main>
    );
  }

  // While talking: ONLY a soft listening animation and one large "Finish for today" button.
  if (phase === 'talking') {
    return (
      <main className="min-h-[calc(100vh-80px)] flex flex-col items-center justify-between px-6 py-12 md:py-16">
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-10">
          <div className="relative flex items-center justify-center w-52 h-52" aria-hidden="true">
            <div
              className="absolute inset-0 rounded-full animate-listen-outer"
              style={{ backgroundColor: 'var(--accent-soft)' }}
            />
            <div
              className="absolute inset-5 rounded-full animate-listen-mid"
              style={{ backgroundColor: 'var(--accent-soft)' }}
            />
            <div
              className="relative w-28 h-28 rounded-full flex items-center justify-center animate-listen-core"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Mic className="w-12 h-12" style={{ color: 'var(--accent-primary-text)' }} />
            </div>
          </div>

          <p className="talk-prose font-semibold text-3xl md:text-4xl">
            מקשיב לך ברוגע...
          </p>
        </div>

        <div className="w-full max-w-xl pt-10">
          <button
            type="button"
            onClick={handleFinish}
            className="w-full min-h-[76px] px-8 py-5 rounded-2xl talk-prose font-bold flex items-center justify-center gap-3 cursor-pointer border-2 transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--text-primary)',
              color: 'var(--text-primary)',
            }}
          >
            <Square className="w-6 h-6 shrink-0" aria-hidden="true" />
            <span>לסיים להיום</span>
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-5 py-8 md:py-12">
      {/* Visible Text size & Contrast controls */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold ml-1" style={{ color: 'var(--text-secondary)' }}>
            גודל טקסט:
          </span>
          <div
            className="inline-flex items-center p-1 rounded-lg border gap-1"
            style={{
              backgroundColor: 'var(--bg-surface-soft)',
              borderColor: 'var(--border-hairline)',
            }}
            role="group"
            aria-label="גודל טקסט"
          >
            {TEXT_SIZE_OPTIONS.map((opt) => {
              const active = prefs.textSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPrefsChange({ ...prefs, textSize: opt.id })}
                  className="px-3.5 py-2 rounded-md text-base font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-secondary)',
                        }
                  }
                  aria-pressed={active}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={toggleContrast}
          className="px-4 py-2 rounded-lg border text-base font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          style={
            prefs.contrast === 'high'
              ? {
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                  borderColor: 'var(--text-primary)',
                }
              : {
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  borderColor: 'var(--border-hairline)',
                }
          }
          aria-pressed={prefs.contrast === 'high'}
        >
          {prefs.contrast === 'high' ? 'ניגודיות: גבוהה' : 'ניגודיות: רגילה'}
        </button>
      </div>

      {/* Main calm content */}
      <div className="space-y-8 text-center">
        {phase === 'error' ? (
          <div className="py-10 space-y-8">
            <h1 className="talk-prose text-3xl md:text-4xl font-bold">
              השיחה נעצרה לרגע.
            </h1>
            <p className="talk-prose" style={{ color: 'var(--text-secondary)' }}>
              {isFemale
                ? 'לחצי על הכפתור הגדול כדי לנסות שוב.'
                : 'לחץ על הכפתור הגדול כדי לנסות שוב.'}
            </p>
            <button
              type="button"
              onClick={handleStart}
              className="w-full min-h-[82px] px-8 py-5 rounded-2xl talk-prose font-bold flex items-center justify-center gap-3 cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              <Mic className="w-7 h-7 shrink-0" aria-hidden="true" />
              <span>להתחיל לדבר</span>
            </button>
          </div>
        ) : (
          <>
            <div
              className="w-full aspect-[16/9] max-h-[300px] rounded-2xl overflow-hidden border"
              style={{
                borderColor: 'var(--border-hairline)',
                backgroundColor: 'var(--bg-surface-soft)',
              }}
            >
              {imageFailed ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6">
                  <BookOpen
                    className="w-12 h-12"
                    style={{ color: 'var(--accent-primary)' }}
                    aria-hidden="true"
                  />
                  <span className="text-xl font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    סיפורי {name}
                  </span>
                </div>
              ) : (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="מחברת פתוחה וכוס תה חמה ליד חלון מואר"
                  referrerPolicy="no-referrer"
                  onError={() => setImageFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="space-y-4">
              <h1 className="text-4xl md:text-5xl font-bold">
                שלום, {name}
              </h1>
              <p
                className="talk-prose max-w-2xl mx-auto"
                style={{ color: 'var(--text-primary)' }}
              >
                {isFemale
                  ? 'כדי שנוכל לשמוע את הסיפורים שלך, הדפדפן יבקש עכשיו רשות להשתמש במיקרופון — לחצי על ״אפשר״.'
                  : 'כדי שנוכל לשמוע את הסיפורים שלך, הדפדפן יבקש עכשיו רשות להשתמש במיקרופון — לחץ על ״אפשר״.'}
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleStart}
                disabled={phase === 'connecting'}
                className="w-full min-h-[82px] px-8 py-5 rounded-2xl talk-prose font-bold flex items-center justify-center gap-3 cursor-pointer disabled:opacity-75 disabled:cursor-wait transition-colors"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                <Mic className="w-7 h-7 shrink-0" aria-hidden="true" />
                <span>{phase === 'connecting' ? 'מתחבר ברוגע...' : 'להתחיל לדבר'}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
