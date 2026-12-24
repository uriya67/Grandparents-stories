import type { FamilySetup, StorySession, TranscriptTurn } from './types';

const PRIVATE_PLACEHOLDER = '[A part was removed here at their request]';

/**
 * Cleanly join fragments and remove obvious standalone filler sounds without
 * altering or inventing any actual words.
 */
export function cleanTranscriptText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/(^|\s)(אממ+|אהה+|uh+|um+)(?=\s|$)/gi, '$1')
    .replace(/\s+/g, ' ')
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
  return list.length > 0 ? list.join(', ') : 'not specified';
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
    const label = turn.speakerRole === 'interviewer' ? 'Interviewer' : preferredName;
    lines.push(`**${label}:** ${cleaned}`);
  }

  return lines.join('\n\n');
}

function formatSessionSection(
  session: StorySession,
  sessionNumber: number,
  setup: FamilySetup
): string {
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
      : 'none';

  const gapsStr =
    session.gaps.length > 0 ? session.gaps.map((g) => g.question.trim()).join('; ') : 'none';

  const summaryStr = session.summary.trim() || 'Not summarized yet.';
  const conversationStr = formatTurnBlocks(session.transcript, preferredName);

  return [
    `## Session ${sessionNumber} - ${session.dateLabel} ${session.startTimeLabel} (${minutes} min)`,
    `Topics covered: ${topicsStr}`,
    `Questions for the family: ${gapsStr}`,
    `Summary: ${summaryStr}`,
    '',
    '### Conversation',
    conversationStr || '(No conversation text recorded.)',
  ].join('\n');
}

function buildProfileHeader(setup: FamilySetup): string {
  const fullName = setup.fullName.trim() || setup.preferredName.trim() || 'Grandparent';
  const year = setup.birthYear.trim() || 'unknown';
  const place = setup.birthplace.trim() || 'unknown';
  const languages = setup.languages.trim() || 'Hebrew';
  const keyPeople = formatPeopleList(setup);

  return [
    `# Life stories of ${fullName}`,
    `Profile: born ${year} in ${place}; languages: ${languages}; key people: ${keyPeople}.`,
  ].join('\n');
}

export function buildSingleSessionMarkdown(
  session: StorySession,
  sessionNumber: number,
  setup: FamilySetup
): string {
  return [
    buildProfileHeader(setup),
    '',
    formatSessionSection(session, sessionNumber, setup),
    '',
  ].join('\n');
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
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
