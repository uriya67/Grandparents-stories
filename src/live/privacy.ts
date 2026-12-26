import type { StorySession, TranscriptTurn } from '../types';

// Backup for a missed tool call. Compare complete turns, including streamed fragments.
const REQUESTS = [
  /(?:אל|לא)\s+(?:תכת(?:וב|בי|בו)|תרש(?:ום|מי|מו)|תכניס[יו]?|תכל[וי]ל[יו]?|לכתוב|לרשום|להכניס|להכליל|לכלול|לספר לאף אחד)/,
  /(?:רק |נשאר |יישאר |זה )בינינו|לא (?:ייכנס|יכנס|לספר הזה|בשביל הספר|לפרסום)|מחוץ לספר|שיישאר בינינו|זה פרטי/,
  /לא (?:רוצה |צריך )?ש?זה י(?:י)?(?:כנס|כתב|רשם)|(?:אל|לא) (?:תתעד[יו]?|לתעד|תשמור|תשמרי|תכניסו)|נשאר בינינו|לא לספר לאף אחד/,
  /שרייב (?:דאס |דאָס )?נישט|צווישן אונדז/,
  /(?:don['’]?t|do not) (?:write|record|include|put)|off the record|just between us/i,
  /не (?:пиши|записывай|включай)|между нами|لا تكتب|بيننا|no (?:lo )?(?:escribas|anotes)|n['’]écri(?:s|vez) pas|schreib(?:en sie)? (?:das )?nicht/iu,
];

export function requestsPrivacy(text: string): boolean {
  const plain = text.normalize('NFC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '').replace(/\s+/g, ' ');
  return REQUESTS.some(pattern => pattern.test(plain));
}

function privateStart(turns: TranscriptTurn[], end: number): number {
  let start = end;
  while (start > 0 && turns[start - 1].speakerRole === 'grandparent') start--;
  const request = turns.slice(start, end + 1).map(t => t.text).join(' ').trim();
  // A request in its own turn normally refers to the preceding exchange.
  if (request.split(/\s+/).length <= 12 || requestsPrivacy(request.slice(0, 45))) {
    while (start > 0 && turns[start - 1].speakerRole === 'interviewer') start--;
    while (start > 0 && turns[start - 1].speakerRole === 'grandparent') start--;
  }
  return start;
}

export function markLastPartPrivate(session: StorySession, reason: string) {
  let end = session.transcript.length - 1;
  while (end >= 0 && session.transcript[end].speakerRole === 'interviewer') end--;
  if (end < 0) {
    return { session: { ...session, topics: [], gaps: [], summary: '' }, markedCount: 0 };
  }
  const start = privateStart(session.transcript, end);
  const transcript = session.transcript.map((turn, i) =>
    i < start || i > end ? turn : { ...turn, isPrivate: true, privateReason: reason }
  );
  const markedCount = transcript.filter((t, i) => t.isPrivate && !session.transcript[i].isPrivate).length;
  return { session: forBook({ ...session, transcript }), markedCount };
}

// Transcription boundaries and pauses can split one request into several turns.
function firstRequest(turns: TranscriptTurn[]): number {
  let text = '';
  for (let i = 0; i < turns.length; i++) {
    if (turns[i].speakerRole !== 'grandparent') {
      text = '';
      continue;
    }
    text = (text.slice(-100) + ' ' + turns[i].text).trim();
    if (requestsPrivacy(text)) return i;
  }
  return -1;
}

// Treat old downloads, cloud restores and late model messages exactly like a live request.
// We cannot prove where the private subject ends. Keep the rest of this recording
// for the family only, even when the model rephrases it several exchanges later.
export function forBook(session: StorySession): StorySession {
  const turns = session.transcript;
  const start = turns.findIndex(t => t.isPrivate);
  const request = firstRequest(turns);
  if (start < 0 && request < 0) return session;
  const cutoff = Math.min(start < 0 ? Infinity : start, request < 0 ? Infinity : privateStart(turns, request));
  // Model notes can arrive before the corresponding transcript. Only trust
  // notes from before the last confirmed public turn. Clock labels lack dates.
  const lastPublic = turns[cutoff - 1];
  const keep = (note: { time: string }) =>
    lastPublic && turns[cutoff].time >= session.startTimeLabel &&
    note.time >= session.startTimeLabel && note.time < lastPublic.time;
  return {
    ...session,
    transcript: turns.map((turn, i) => {
      if (i < cutoff || turn.isPrivate) return turn;
      // A stand-alone acknowledgement may stay. Never include a reply with a recap.
      if (turn.speakerRole === 'interviewer' &&
          /^(?:כמובן|בטח|בסדר|ודאי)(?:,? לא (?:אכתוב|ארשום|אכלול) את זה)?[.!]?$/.test(turn.text.trim())) {
        return turn;
      }
      return { ...turn, isPrivate: true };
    }),
    summary: '',
    topics: session.topics.filter(keep),
    gaps: session.gaps.filter(keep),
  };
}
