import { forBook } from './live/privacy';
import type { FamilySetup, StorySession, TranscriptTurn } from './types';

const PRIVATE_PLACEHOLDER = '[קטע פרטי הושמט. אין להשלים את החסר.]';

/**
 * Normalize only whitespace and punctuation spacing without
 * altering or inventing any actual words.
 */
export function cleanTranscriptText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
}

export function sanitizeFilenamePart(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return 'stories';
  const cleaned = trimmed
    .replace(/[\s/\\:*?"<>|]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'stories';
}

function formatPeopleList(setup: FamilySetup): string {
  const list = setup.keyPeople
    .filter((p) => p.name.trim() || p.relation.trim())
    .map((p) => (p.relation.trim() ? `${p.name.trim()} (${p.relation.trim()})` : p.name.trim()));
  return list.length > 0 ? list.join(', ') : 'לא צוין';
}

function formatTurnBlocks(turns: TranscriptTurn[], preferredName: string): string {
  const lines: string[] = [];
  let inPrivateBlock = false;

  for (const turn of turns) {
    if (turn.isPrivate) {
      if (!inPrivateBlock) {
        lines.push(PRIVATE_PLACEHOLDER);
        inPrivateBlock = true;
      }
      continue;
    }
    inPrivateBlock = false;
    const cleaned = cleanTranscriptText(turn.text);
    if (!cleaned) continue;
    const label = turn.speakerRole === 'interviewer' ? 'המראיין' : preferredName;
    lines.push(`**${label}:** ${cleaned}  \n(${turn.time})`);
  }

  return lines.join('\n\n');
}

function formatSessionSection(
  session: StorySession,
  sessionNumber: number,
  setup: FamilySetup
): string {
  session = forBook(session);
  const minutes = Math.max(1, Math.round(session.durationSeconds / 60));
  const preferredName =
    session.grandparentPreferredName?.trim() ||
    setup.preferredName.trim() ||
    setup.fullName.trim() ||
    'Grandparent';

  const topicsStr =
    session.topics.length > 0
      ? session.topics
          .map((t) => (t.summary.trim() ? `${t.topic.trim()}: ${t.summary.trim()}` : t.topic.trim()))
          .join('; ')
      : 'אין';

  const gapsStr =
    session.gaps.length > 0 ? session.gaps.map((g) => g.question.trim()).join('; ') : 'אין';

  const summaryStr = session.summary.trim() || (session.transcript.some(t => t.isPrivate) ? 'הושמט מטעמי פרטיות' : 'טרם נכתב');
  const conversationStr = formatTurnBlocks(session.transcript, preferredName);

  return [
    `## שיחה ${sessionNumber} - ${session.dateLabel} ${session.startTimeLabel} (${minutes === 1 ? 'דקה אחת' : `${minutes} דקות`})`,
    `נושאים: ${topicsStr}`,
    `שאלות פתוחות למשפחה: ${gapsStr}`,
    `סיכום אוטומטי לבדיקה: ${summaryStr}`,
    ...(session.status === 'in_progress' || session.errors.some(e => e.context?.startsWith('live-'))
      ? ['ייתכנו פערים בתמליל. יש לבדוק מול ההקלטה.'] : []),
    '### תמליל',
    conversationStr || '(אין תמליל)',
  ].join('\n\n');
}

function buildProfileHeader(setup: FamilySetup): string {
  const fullName = setup.fullName.trim() || setup.preferredName.trim() || 'Grandparent';
  const year = setup.birthYear.trim() || 'לא ידוע';
  const place = setup.birthplace.trim() || 'לא ידוע';
  const languages = setup.languages.trim() || 'עברית';
  const keyPeople = formatPeopleList(setup);

  return [
    `# סיפורי החיים של ${fullName}`,
    `רקע מהמשפחה | שנת לידה ${year} · מקום לידה ${place} · שפות ${languages} · אנשים קרובים ${keyPeople}.`,
    'הערות לעריכה | התמליל אוטומטי. יש לשמור על לשון המספר ועל אי־ודאות, לאמת שמות וציטוטים מול ההקלטה ולהשאיר סתירות פתוחות. שאלות המראיין, ההערות והסיכומים אינם עדות. אין להשלים קטעים שהושמטו.',
  ].join('\n\n');
}

export function buildSingleSessionMarkdown(
  session: StorySession,
  sessionNumber: number,
  setup: FamilySetup
): string {
  return [
    buildProfileHeader(setup),
    formatSessionSection(session, sessionNumber, setup),
    '',
  ].join('\n\n');
}

export function buildAllSessionsMarkdown(sessions: StorySession[], setup: FamilySetup): string {
  const chronological = sessions
    .slice()
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const sections = chronological.map((session, idx) =>
    formatSessionSection(session, idx + 1, setup)
  );

  return [buildProfileHeader(setup), '', ...sections.flatMap((sec) => [sec, ''])].join('\n');
}

export function triggerTextDownload(filename: string, content: string, mimeType = 'text/markdown;charset=utf-8'): void {
  triggerBlobDownload(filename, new Blob([content], { type: mimeType }));
}

export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
