import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilySetupScreen } from './components/FamilySetupScreen';
import { SessionsScreen } from './components/SessionsScreen';
import { TalkScreen } from './components/TalkScreen';
import {
  deleteAudioBlob,
  isSetupComplete,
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
  large: '28px',
  xlarge: '32px',
};

const TABS: { id: AppTab; label: string }[] = [
  { id: 'setup', label: 'הגדרות משפחה' },
  { id: 'talk', label: 'שיחה' },
  { id: 'sessions', label: 'שיחות קודמות' },
];

function AppContent() {
  const [setup, setSetup] = useState<FamilySetup>(() => loadFamilySetup());
  const [sessions, setSessions] = useState<StorySession[]>(() => loadSessions());
  const [prefs, setPrefs] = useState<AccessibilityPrefs>(() => loadAccessibilityPrefs());
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    isSetupComplete(loadFamilySetup()) ? 'talk' : 'setup'
  );

  // While a conversation is live, the navigation is hidden: leaving the screen ends it.
  const [isTalking, setIsTalking] = useState(false);

  // Sync accessibility prefs (contrast & talk font size) to document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-contrast', prefs.contrast);
    root.style.setProperty('--talk-font-size', TEXT_SIZE_PX[prefs.textSize]);
    saveAccessibilityPrefs(prefs);
  }, [prefs]);

  const handleSaveSetup = (next: FamilySetup) => {
    setSetup(next);
    saveFamilySetup(next);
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

  const runSummarization = async (session: StorySession) => {
    const loadingSession: StorySession = { ...session, summaryStatus: 'loading' };
    upsertSession(loadingSession);
    handleSessionUpdate(loadingSession);

    try {
      const { generateSessionSummary } = await import('./live/summarizeSession');
      const summary = await generateSessionSummary(loadingSession);
      const readySession: StorySession = {
        ...loadingSession,
        summary,
        summaryStatus: 'ready',
      };
      upsertSession(readySession);
      handleSessionUpdate(readySession);
    } catch (err) {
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
    }
  };

  const handleSessionCompleted = (completed: StorySession) => {
    upsertSession(completed);
    handleSessionUpdate(completed);
    if (completed.transcript.some((t) => !t.isPrivate && t.text.trim())) {
      void runSummarization(completed);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    const next = removeSessionRecord(sessionId);
    setSessions(next);
    void deleteAudioBlob(sessionId).catch((err) => {
      console.error('Failed to delete audio blob:', err);
    });
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Navigation wraps to its own row on phones so no tab is cut off */}
      {!isTalking && (
        <header
          className="sticky top-0 z-20 border-b"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="max-w-5xl mx-auto px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-x-8">
            <div className="font-display text-lg md:text-xl font-bold whitespace-nowrap shrink-0">
              סיפורי סבא וסבתא (בטא)
            </div>

            <nav aria-label="ניווט ראשי" className="flex items-center gap-1 sm:gap-5">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className="min-h-11 px-2 py-2 text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'transparent',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                    aria-current={active ? 'page' : undefined}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>
      )}

      <div className="flex-1">
        {activeTab === 'setup' && (
          <FamilySetupScreen initialSetup={setup} onSave={handleSaveSetup} />
        )}
        {activeTab === 'talk' && (
          <TalkScreen
            setup={setup}
            sessions={sessions}
            prefs={prefs}
            onPrefsChange={setPrefs}
            onSessionUpdate={handleSessionUpdate}
            onSessionCompleted={handleSessionCompleted}
            onLiveChange={setIsTalking}
          />
        )}
        {activeTab === 'sessions' && (
          <SessionsScreen
            setup={setup}
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
            onRetrySummary={(s) => void runSummarization(s)}
          />
        )}
      </div>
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
