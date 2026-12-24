import { useCallback, useEffect, useRef, useState } from 'react';
import type { StoryLiveController, VoiceState } from '../live/liveSession';
import type { AccessibilityPrefs, FamilySetup, StorySession, TextSizeLevel } from '../types';
import { BookBlock, toldSessions } from './BookBlock';
import { VoiceThread } from './VoiceThread';

type TalkPhase = 'ready' | 'connecting' | 'talking' | 'ended' | 'error' | 'no-microphone';

interface TalkScreenProps {
  setup: FamilySetup;
  sessions: StorySession[];
  prefs: AccessibilityPrefs;
  onPrefsChange: (next: AccessibilityPrefs) => void;
  onSessionUpdate: (session: StorySession) => void;
  onSessionCompleted: (session: StorySession) => void;
  onSessionDiscarded: (sessionId: string) => void;
  /** True from the start press until the conversation is over. */
  onLiveChange: (live: boolean) => void;
}

const TEXT_SIZES: { id: TextSizeLevel; label: string; px: number }[] = [
  { id: 'normal', label: 'כתב רגיל', px: 24 },
  { id: 'large', label: 'כתב גדול', px: 30 },
  { id: 'xlarge', label: 'כתב גדול מאוד', px: 38 },
];

/** Keeps "speaking" on through the short breaks between sentences, so the words don't flicker. */
const PHASE_HOLD_MS = 700;

function countLabel(n: number): string {
  if (n === 0) return 'השיחה הראשונה תפתח את הספר';
  if (n === 1) return 'שיחה אחת כבר בספר';
  if (n === 2) return 'שתי שיחות כבר בספר';
  return `${n} שיחות כבר בספר`;
}

function MainButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-24 w-full rounded-2xl bg-thread px-6 py-5 text-[length:calc(var(--talk)*1.25)] leading-tight font-bold text-on-thread transition-colors hover:bg-thread-press active:bg-thread-press"
    >
      {children}
    </button>
  );
}

export function TalkScreen({
  setup,
  sessions,
  prefs,
  onPrefsChange,
  onSessionUpdate,
  onSessionCompleted,
  onSessionDiscarded,
  onLiveChange,
}: TalkScreenProps) {
  const [phase, setPhase] = useState<TalkPhase>('ready');
  const [voice, setVoice] = useState<VoiceState['phase']>('listening');
  const [micAllowed, setMicAllowed] = useState(false);
  const [endedId, setEndedId] = useState<string | undefined>();
  const controllerRef = useRef<StoryLiveController | null>(null);

  const live = phase === 'connecting' || phase === 'talking';
  useEffect(() => {
    onLiveChange(live);
    return () => onLiveChange(false);
  }, [live, onLiveChange]);

  const isFemale = setup.genderForm === 'female';
  const name = setup.preferredName.trim() || (isFemale ? 'סבתא' : 'סבא');
  const told = toldSessions(sessions);

  // Stop any live session cleanly if the user switches away or closes the tab
  useEffect(() => {
    return () => {
      void controllerRef.current?.stopManual();
      controllerRef.current = null;
    };
  }, []);

  // The explanation about the microphone is only useful until permission was given
  useEffect(() => {
    void navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((p) => setMicAllowed(p.state === 'granted'))
      .catch(() => undefined);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'talking') return;
    let since = 0;
    const timer = window.setInterval(() => {
      const now = controllerRef.current?.getVoiceState().phase;
      if (!now) return;
      if (now !== 'listening') {
        since = Date.now();
        setVoice(now);
      } else if (Date.now() - since > PHASE_HOLD_MS) {
        setVoice('listening');
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [phase]);

  const readVoice = useCallback(() => controllerRef.current?.getVoiceState() ?? null, []);

  const handleStart = async () => {
    setPhase('connecting');
    try {
      // The voice code loads only when the conversation starts
      const { StoryLiveController: ControllerClass } = await import('../live/liveSession');
      const controller = new ControllerClass(setup, sessions, {
        onSessionUpdate,
        onSessionDiscarded,
        onSessionEnded: (completed) => {
          controllerRef.current = null;
          setEndedId(completed.id);
          onSessionCompleted(completed);
          setPhase('ended');
        },
        onFatalError: (partialSession, technicalMessage) => {
          console.error('[SabaSavtaStories] Fatal session error:', technicalMessage);
          controllerRef.current = null;
          if (partialSession) onSessionCompleted(partialSession);
          setPhase('error');
        },
      });
      controllerRef.current = controller;
      await controller.start();
      setPhase('talking');
    } catch (err) {
      console.error('[SabaSavtaStories] Failed to start session:', err);
      controllerRef.current = null;
      const errorName = err instanceof DOMException ? err.name : '';
      setPhase(
        errorName === 'NotAllowedError' || errorName === 'NotFoundError' ? 'no-microphone' : 'error'
      );
    }
  };

  const handleFinish = async () => {
    if (controllerRef.current) await controllerRef.current.stopManual();
    else setPhase('ended');
  };

  if (phase === 'ended') {
    const added = told.some((s) => s.id === endedId);
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-10 px-6 pb-16">
        <BookBlock sessions={sessions} newestId={endedId} className="w-full max-w-md" />
        <div className="space-y-4">
          <h1 className="font-cover text-[length:calc(var(--talk)*1.9)]">
            תודה רבה, {name}
          </h1>
          <p className="text-talk text-on-cloth-soft">
            {added ? 'השיחה של היום נוספה לספר. ' : ''}
            נתראה בפעם הבאה.
          </p>
        </div>
      </main>
    );
  }

  if (phase === 'talking') {
    const words = {
      listening: 'אפשר לדבר, מקשיבים לך',
      speaking: 'עכשיו המראיין מדבר',
      reconnecting: 'רגע אחד, כבר ממשיכים',
    }[voice];
    return (
      <main className="flex flex-1 flex-col pt-16 pb-8">
        <div className="flex flex-1 flex-col justify-center gap-6">
          <VoiceThread read={readVoice} />
          <p className="px-6 text-center text-[length:calc(var(--talk)*1.4)] leading-snug font-semibold">
            {words}
          </p>
        </div>
        <div className="mx-auto w-full max-w-xl px-6">
          <button
            type="button"
            onClick={handleFinish}
            className="min-h-20 w-full rounded-2xl border-2 border-on-cloth px-6 py-4 text-talk font-bold transition-colors hover:bg-cloth-deep active:bg-cloth-deep"
          >
            לסיים להיום
          </button>
        </div>
      </main>
    );
  }

  const stopped = phase === 'error' || phase === 'no-microphone';
  const press = isFemale ? 'לחצי' : 'לחץ';

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-10 px-6 pt-4 pb-8">
      <div className="flex flex-1 flex-col justify-center gap-8">
        {phase === 'no-microphone' ? (
          <div className="space-y-4" role="status">
            <h1 className="font-cover text-[length:calc(var(--talk)*1.7)]">
              עוד לא שומעים אותך
            </h1>
            <p className="text-talk text-on-cloth-soft">
              המיקרופון סגור. מישהו מהמשפחה יכול לפתוח אותו בהגדרות הדפדפן, ואז אפשר לנסות שוב.
            </p>
          </div>
        ) : phase === 'error' ? (
          <div className="space-y-4" role="status">
            <h1 className="font-cover text-[length:calc(var(--talk)*1.7)]">
              השיחה נעצרה לרגע
            </h1>
            <p className="text-talk text-on-cloth-soft">
              {press} על הכפתור הגדול כדי לנסות שוב.
            </p>
          </div>
        ) : (
          <>
            <h1 className="font-cover text-[length:calc(var(--talk)*2.1)] leading-[1.2]">
              הסיפורים של {name}
            </h1>
            <div className="space-y-4">
              <BookBlock sessions={sessions} className="w-full max-w-md" />
              <p className="text-talk text-on-cloth-soft">{countLabel(told.length)}</p>
            </div>
          </>
        )}

        <div className="space-y-5">
          <MainButton onClick={handleStart} disabled={phase === 'connecting'}>
            {phase === 'connecting' ? 'רגע, מתחברים' : stopped ? 'לנסות שוב' : 'להתחיל לדבר'}
          </MainButton>
          {!micAllowed && !stopped && (
            <p className="text-talk text-on-cloth-soft">
              אם מופיעה שאלה על המיקרופון, {press} על ״אפשר״.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div role="group" aria-label="גודל הכתב" className="flex items-end gap-1">
          {TEXT_SIZES.map((size) => {
            const active = prefs.textSize === size.id;
            return (
              <button
                key={size.id}
                type="button"
                onClick={() => onPrefsChange({ ...prefs, textSize: size.id })}
                aria-pressed={active}
                aria-label={size.label}
                className={`flex h-14 w-14 items-center justify-center rounded-xl border-2 leading-none font-semibold ${
                  active ? 'border-on-cloth' : 'border-transparent text-on-cloth-soft'
                }`}
                style={{ fontSize: size.px }}
              >
                א
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() =>
            onPrefsChange({ ...prefs, contrast: prefs.contrast === 'high' ? 'warm' : 'high' })
          }
          aria-pressed={prefs.contrast === 'high'}
          className="min-h-14 text-[24px] font-semibold text-on-cloth-soft underline decoration-2 underline-offset-8"
        >
          {prefs.contrast === 'high' ? 'צבעים רגילים' : 'צבעים חזקים'}
        </button>
      </div>
    </main>
  );
}
