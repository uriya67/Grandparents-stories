import { AlbumTitle, Microphone } from './components/Album';
import { useCallback, useEffect, useRef, useState } from 'react';
import { setupFingerprint } from './cloud/rows';
import { useFamilyCloud } from './cloud/useFamilyCloud';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilySetupScreen } from './components/FamilySetupScreen';
import { SessionsScreen } from './components/SessionsScreen';
import { TalkScreen } from './components/TalkScreen';
import {
  clearFamilyFromDevice,
  deleteAudioBlob,
  isSetupComplete,
  hasUnsavedSessions,
  loadAccessibilityPrefs,
  loadFamilySetup,
  loadSessions,
  removeSessionRecord,
  saveAccessibilityPrefs,
  saveFamilySetup,
  upsertSession,
} from './storage';
import type { AccessibilityPrefs, AppTab, FamilySetup, StorySession, TextSizeLevel } from './types';

const TEXT_SIZE_PX: Record<TextSizeLevel, string> = {
  normal: '24px',
  large: '30px',
  xlarge: '36px',
};

const FAMILY_TABS: { id: AppTab; label: string }[] = [
  { id: 'setup', label: 'פרטי המשפחה' },
  { id: 'sessions', label: 'השיחות שלנו' },
];

function AppContent() {
  const [setup, setSetup] = useState<FamilySetup>(() => loadFamilySetup());
  const [sessions, setSessions] = useState<StorySession[]>(() => loadSessions());
  const [prefs, setPrefs] = useState<AccessibilityPrefs>(() => loadAccessibilityPrefs());
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    isSetupComplete(loadFamilySetup()) ? 'talk' : 'setup'
  );

  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
  }, [activeTab]);

  // While a conversation is live, the navigation is hidden: leaving the screen ends it.
  const [isTalking, setIsTalking] = useState(false);

  // Sync accessibility prefs (contrast & talk font size) to document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-contrast', prefs.contrast);
    root.style.setProperty('--talk-font-size', TEXT_SIZE_PX[prefs.textSize]);
    saveAccessibilityPrefs(prefs);
  }, [prefs]);

  // Changes only when details arrive from the account, so the form is rebuilt with them.
  const [setupVersion, setSetupVersion] = useState(0);
  const setupRef = useRef(setup);
  setupRef.current = setup;

  const reloadFromDevice = useCallback(() => {
    const stored = loadFamilySetup();
    if (setupFingerprint(stored) !== setupFingerprint(setupRef.current)) {
      setSetup(stored);
      setSetupVersion((v) => v + 1);
    }
    setSessions(loadSessions());
  }, []);
  const cloud = useFamilyCloud(isTalking, reloadFromDevice);

  const handleSaveSetup = (next: FamilySetup) => {
    if (!saveFamilySetup(next)) return false;
    setSetup(next);
    cloud.saveSoon();
    return true;
  };

  const handleDeleteEverything = async () => {
    await cloud.deleteOnline();
    await clearFamilyFromDevice();
    reloadFromDevice();
  };

  const handleSessionUpdate = (updated: StorySession) => {
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === updated.id);
      if (idx >= 0) {
        return prev.map((s, i) => (i === idx ? updated : s));
      }
      return [updated, ...prev];
    });
  };

  const summarizing = useRef(new Set<string>());
  const runSummarization = async (session: StorySession) => {
    // A retry queued at startup or an outstanding request must never resurrect a deletion.
    const stillHere = () => loadSessions().some(s => s.id === session.id &&
      JSON.stringify(s.transcript) === JSON.stringify(session.transcript));
    if (summarizing.current.has(session.id) || !stillHere()) return;
    summarizing.current.add(session.id);
    const loadingSession: StorySession = { ...session, summaryStatus: 'loading' };
    upsertSession(loadingSession);
    handleSessionUpdate(loadingSession);

    try {
      const { generateSessionSummary } = await import('./live/summarizeSession');
      const summary = await generateSessionSummary(loadingSession);
      if (!stillHere()) return;
      const readySession: StorySession = {
        ...loadingSession,
        summary,
        summaryStatus: 'ready',
      };
      upsertSession(readySession);
      handleSessionUpdate(readySession);
      cloud.saveSoon();
    } catch (err) {
      if (!stillHere()) return;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[SabaSavtaStories] Summary generation failed:', msg);
      const erroredSession: StorySession = {
        ...loadingSession,
        summaryStatus: 'error',
        errors: [
          ...loadingSession.errors,
          {
            message: `Summary generation failed: ${msg}`,
            time: new Date().toTimeString().slice(0, 8),
            context: 'summary',
          },
        ],
      };
      upsertSession(erroredSession);
      handleSessionUpdate(erroredSession);
    } finally {
      summarizing.current.delete(session.id);
    }
  };

  // Summaries that failed or were cut off get one more try when the app opens
  const retriedRef = useRef(false);
  useEffect(() => {
    if (retriedRef.current) return;
    retriedRef.current = true;
    const waiting = loadSessions().filter(
      (s) =>
        s.status === 'completed' &&
        (s.summaryStatus === 'pending' || s.summaryStatus === 'error') &&
        s.transcript.some((t) => !t.isPrivate && t.text.trim())
    );
    void (async () => {
      for (const session of waiting.slice(0, 3)) await runSummarization(session);
    })();
  });

  const handleSessionCompleted = (completed: StorySession) => {
    upsertSession(completed);
    handleSessionUpdate(completed);
    cloud.saveSoon();
    if (completed.transcript.some((t) => !t.isPrivate && t.text.trim())) {
      void runSummarization(completed);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    const next = removeSessionRecord(sessionId);
    setSessions(next);
    cloud.noteDeleted(sessionId);
    void deleteAudioBlob(sessionId).catch((err) => {
      console.error('Failed to delete audio blob:', err);
    });
  };

  if (activeTab === 'talk') {
    return (
      <div className="on-cloth flex min-h-dvh flex-col bg-cloth text-on-cloth">
        {/* One quiet way out, hidden while talking: leaving the screen ends the conversation */}
        {!isTalking && (
          <header className="flex justify-end px-6 pt-3">
            <button
              type="button"
              onClick={() => setActiveTab('sessions')}
              className="min-h-14 text-[24px] font-semibold text-on-cloth-soft underline decoration-2 underline-offset-8"
            >
              לאזור המשפחה
            </button>
          </header>
        )}
        <TalkScreen
          setup={setup}
          sessions={sessions}
          prefs={prefs}
          onPrefsChange={setPrefs}
          onSessionUpdate={handleSessionUpdate}
          onSessionCompleted={handleSessionCompleted}
          onSessionDiscarded={(id) => setSessions((prev) => prev.filter((s) => s.id !== id))}
          onLiveChange={setIsTalking}
        />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="border-b border-rule">
        <div className="album-bar album-width">
          <AlbumTitle />
          <nav aria-label="אזור המשפחה" className="flex justify-center gap-8">
            {FAMILY_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-12 border-b-3 font-semibold ${
                    active
                      ? 'border-[var(--sun)] text-cloth'
                      : 'border-transparent text-ink-soft hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={() => setActiveTab('talk')}
            className="talk-link inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border-2 border-cloth px-5 font-bold text-cloth hover:bg-page-tint"
          >
            <Microphone /> למסך השיחה
          </button>
        </div>
      </header>

      {hasUnsavedSessions() && (
        <p role="alert" className="mx-auto max-w-5xl px-5 py-3 font-bold text-alert">
          אין מקום לשמור את כל השיחות במכשיר. לפני שסוגרים את הדף, כדאי להוריד את הקובץ לספר ואת ההקלטות.
        </p>
      )}
      {activeTab === 'setup' ? (
        <FamilySetupScreen
          key={setupVersion}
          initialSetup={setup}
          onSave={handleSaveSetup}
          onContinue={() => setActiveTab('talk')}
          cloud={cloud}
          onDeleteEverything={handleDeleteEverything}
        />
      ) : (
        <SessionsScreen
          setup={setup}
          sessions={sessions}
          getRecording={cloud.getRecording}
          onDeleteSession={handleDeleteSession}
          onRetrySummary={(s) => void runSummarization(s)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
