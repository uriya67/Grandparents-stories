import { cleanTranscriptText } from '../markdownExport';
import type { StorySession } from '../types';

/**
 * Requests a short factual summary (3 to 5 lines, only what was said, nothing invented)
 * from the server-side /api/summarize endpoint, excluding private turns.
 */
export async function generateSessionSummary(session: StorySession): Promise<string> {
  const publicTurns = session.transcript
    .filter((t) => !t.isPrivate)
    .map((t) => {
      const cleaned = cleanTranscriptText(t.text);
      if (!cleaned) return '';
      const label =
        t.speakerRole === 'interviewer'
          ? 'Interviewer'
          : session.grandparentPreferredName || 'Grandparent';
      return `${label}: ${cleaned}`;
    })
    .filter(Boolean);

  if (publicTurns.length === 0) {
    return 'לא תועד תוכן לסיכום בשיחה זו.';
  }

  const transcriptText = publicTurns.join('\n');

  const response = await fetch('/api/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript: transcriptText }),
  });

  let data: { summary?: string; error?: string } = {};
  try {
    data = (await response.json()) as { summary?: string; error?: string };
  } catch {
    // ignore JSON parse error and report HTTP status below
  }

  if (!response.ok) {
    throw new Error(data.error || `Summary request failed with status ${response.status}.`);
  }

  const summary = data.summary?.trim();
  if (!summary) {
    throw new Error('Empty summary returned by server.');
  }
  return summary;
}
