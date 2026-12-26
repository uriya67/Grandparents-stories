import { Microphone, Orchard } from './Album';
import { hasUnsavedSessions } from '../storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StoryLiveController, VoiceState } from '../live/liveSession';
import type { AccessibilityPrefs, FamilySetup, StorySession, TextSizeLevel } from '../types';
import { BookBlock, toldSessions } from './BookBlock';
import { VoiceThread } from './VoiceThread';

type TalkPhase = 'ready' | 'connecting' | 'talking' | 'finishing' | 'ended' | 'error' | 'no-microphone';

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
  const [caption, setCaption] = useState('');
  const [voice, setVoice] = useState<VoiceState['phase']>('listening');
  const [micAllowed, setMicAllowed] = useState(false);
  const [endedId, setEndedId] = useState<string | undefined>();
  const controllerRef = useRef<StoryLiveController | null>(null);

  const live = phase === 'connecting' || phase === 'talking' || phase === 'finishing';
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
    const waitingSince = Date.now();
    const timer = window.setInterval(() => {
      const now = controllerRef.current?.getVoiceState().phase;
      if (!now) return;
      const text = controllerRef.current?.getCaption() ?? '';
      setCaption(text);
      if (now === 'listening' && !text && !since && Date.now() - waitingSince < 6500) return;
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
    setVoice('speaking');
    setCaption('');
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
      if (controllerRef.current === controller) setPhase('talking');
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
    setPhase('finishing');
    if (controllerRef.current) await controllerRef.current.stopManual();
    else setPhase('ended');
  };

  if (phase === 'talking' || phase === 'finishing') {
    const finishing = phase === 'finishing';
    const words = finishing ? 'מסיימים את השיחה' : {
      listening: 'מקשיבים לך, יש זמן',
      speaking: 'המראיין מדבר',
      reconnecting: 'רגע אחד, כבר ממשיכים',
    }[voice];
    const lastWords = caption.length > 160 ? '…' + caption.slice(-155).replace(/^\S*\s/, '') : caption;
    return (
      <main tabIndex={-1} className="on-cloth live-page flex flex-1 flex-col bg-cloth text-on-cloth">
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <h1 role="status" className="px-5 font-cover text-[length:calc(var(--talk)*1.55)]">{words}</h1>
          <VoiceThread read={readVoice} />
          <p dir="auto" className="mx-auto min-h-[3em] max-w-[40ch] px-5 text-talk">
            {!finishing && voice !== 'reconnecting' && lastWords}
          </p>
        </div>
        <div className="sticky bottom-0 mx-auto w-full max-w-xl bg-cloth px-5 py-5">
          <button type="button" disabled={finishing} onClick={handleFinish}
            className="min-h-20 w-full rounded-xl bg-thread px-4 py-4 text-talk font-bold text-on-thread hover:bg-thread-press">
            {finishing ? 'עוד רגע' : 'לסיים להיום'}
          </button>
        </div>
      </main>
    );
  }

  const stopped = phase === 'error' || phase === 'no-microphone';
  const press = isFemale ? 'לחצי' : 'לחץ';
  const ended = phase === 'ended';
  const connecting = phase === 'connecting';
  const title = {
    ready: 'הסיפורים של',
    connecting: 'הסיפורים של',
    ended: 'תודה רבה,',
    error: 'השיחה נעצרה',
    'no-microphone': 'עוד לא שומעים אותך',
  }[phase];
  const introduction = {
    ready: told.length ? 'נמשיך לספר בקצב שלך.' : 'נתחיל בשאלה אחת. יש לנו זמן.',
    connecting: 'עוד רגע נשמע את השאלה הראשונה.',
    ended: hasUnsavedSessions()
      ? 'כדאי לבקש מהמשפחה לשמור את השיחה לפני שסוגרים את הדף.'
      : 'אפשר לנוח עכשיו ולהמשיך בפעם הבאה.',
    error: `${press} על הכפתור הגדול כדי לנסות שוב.`,
    'no-microphone': 'המיקרופון סגור. אפשר לבקש ממישהו מהמשפחה לפתוח אותו ולנסות שוב.',
  }[phase];

  return (
    <main tabIndex={-1} className="album-width flex flex-1 flex-col justify-between">
      <div className="talk-cover flex-1">
        {!stopped && <Orchard />}
        <div className="talk-copy">
          <div role="status" className="space-y-4">
            <h1 className="font-cover leading-[1.15]">
              {title} {!stopped && <bdi>{name}</bdi>}
            </h1>
            {ended && <BookBlock sessions={sessions} newestId={endedId} className="w-2/3 max-w-sm" />}
            <p className="text-talk text-ink">{introduction}</p>
          </div>
          <button type="button" onClick={handleStart} disabled={connecting} className="start-talk">
            {!connecting && <Microphone />}
            {connecting ? 'רגע, מתחברים' : stopped ? 'לנסות שוב' : ended ? 'להתחיל שיחה נוספת' : 'להתחיל לדבר'}
          </button>
          {!micAllowed && !stopped && !ended && (
            <p className="text-talk text-ink-soft">
              אם מופיעה שאלה על המיקרופון, {press} על ״אפשר״.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-rule py-4">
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
                  active ? 'border-cloth' : 'border-transparent text-ink-soft'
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
          className="min-h-14 text-[24px] font-semibold text-cloth underline decoration-2 underline-offset-8"
        >
          {prefs.contrast === 'high' ? 'צבעים רגילים' : 'צבעים חזקים'}
        </button>
      </div>
    </main>
  );
}
