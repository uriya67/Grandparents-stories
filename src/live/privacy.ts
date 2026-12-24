import type { StorySession, TranscriptTurn } from '../types';

/**
 * A short last turn ("don't write that down") is only the request itself, so the
 * story it refers to is in the exchange before it.
 */
const REQUEST_ONLY_MAX_WORDS = 12;

/** Marks the grandparent block ending at or before `from`. Returns the index before that block. */
function markGrandparentBlock(turns: TranscriptTurn[], from: number, reason: string): number {
  let i = from;
  while (i >= 0 && turns[i].speakerRole === 'grandparent') {
    turns[i] = { ...turns[i], isPrivate: true, privateReason: reason };
    i -= 1;
  }
  return i;
}

/** Marks the interviewer block ending at or before `from`, since it may repeat what was said. */
function markInterviewerBlock(turns: TranscriptTurn[], from: number, reason: string): number {
  let i = from;
  while (i >= 0 && turns[i].speakerRole === 'interviewer') {
    turns[i] = { ...turns[i], isPrivate: true, privateReason: reason };
    i -= 1;
  }
  return i;
}

/**
 * Applies a "don't include that" request. Hiding too much is recoverable (the family still
 * sees it in the app); hiding too little puts a secret in the book, so doubt goes to hiding.
 */
export function markLastPartPrivate(
  session: StorySession,
  reason: string
): { session: StorySession; markedCount: number } {
  const turns = session.transcript.slice();
  let i = turns.length - 1;

  // The interviewer may already have started its "Of course" reply.
  while (i >= 0 && turns[i].speakerRole === 'interviewer') i -= 1;
  if (i < 0) return { session, markedCount: 0 };

  const requestEnd = i;
  i = markGrandparentBlock(turns, i, reason);
  const requestText = turns
    .slice(i + 1, requestEnd + 1)
    .map((t) => t.text)
    .join(' ')
    .trim();

  if (requestText.split(/\s+/).length <= REQUEST_ONLY_MAX_WORDS) {
    i = markInterviewerBlock(turns, i, reason);
    i = markGrandparentBlock(turns, i, reason);
  }

  const firstPrivate = turns[i + 1];
  const markedCount = turns.filter(
    (t, idx) => t.isPrivate && !session.transcript[idx].isPrivate
  ).length;

  // Notes the interviewer took during the hidden part would repeat it in the summary list,
  // in the download and in the next conversation. Times are HH:MM:SS within one session.
  const keep = (note: { time: string }) => note.time < firstPrivate.time;
  return {
    session: {
      ...session,
      transcript: turns,
      topics: session.topics.filter(keep),
      gaps: session.gaps.filter(keep),
    },
    markedCount,
  };
}
