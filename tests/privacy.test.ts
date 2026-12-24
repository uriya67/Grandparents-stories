import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markLastPartPrivate } from '../src/live/privacy';
import { buildAllSessionsMarkdown } from '../src/markdownExport';
import type { FamilySetup, StorySession } from '../src/types';

type Line = ['bot' | 'saba', string, string];

function session(lines: Line[], extra: Partial<StorySession> = {}): StorySession {
  return {
    id: 's',
    startedAt: '2026-12-24T10:00:00Z',
    dateLabel: '2026-12-24',
    startTimeLabel: '12:00',
    durationSeconds: 600,
    status: 'completed',
    transcript: lines.map(([who, text, time], i) => ({
      id: String(i),
      speakerRole: who === 'bot' ? 'interviewer' : 'grandparent',
      speaker: who,
      text,
      time,
    })),
    topics: [],
    gaps: [],
    summary: '',
    summaryStatus: 'ready',
    errors: [],
    hasAudio: false,
    grandparentPreferredName: 'סבא אבי',
    ...extra,
  };
}

const setup = { fullName: 'אבי', preferredName: 'אבי', birthYear: '', birthplace: '', languages: '', keyPeople: [] } as unknown as FamilySetup;
const download = (s: StorySession) => buildAllSessionsMarkdown([s], setup);

test('a separate request hides the story told before it, and the reply that repeated it', () => {
  const s = session([
    ['bot', 'ספר לי על אחיך', '12:01:00'],
    ['saba', 'הוא ברח מהצבא SECRET', '12:01:10'],
    ['bot', 'הוא ברח SECRET, זה בטח היה קשה', '12:01:30'],
    ['saba', 'אל תכתוב את זה', '12:01:40'],
  ]);
  const out = markLastPartPrivate(s, 'asked');
  assert.equal(out.markedCount, 3);
  assert.doesNotMatch(download(out.session), /SECRET/);
  assert.match(download(out.session), /ספר לי על אחיך/);
});

test('it still works when the interviewer already started to answer', () => {
  const s = session([
    ['saba', 'סיפור SECRET', '12:01:10'],
    ['bot', 'מה קרה אז?', '12:01:30'],
    ['saba', 'זה רק בינינו', '12:01:40'],
    ['bot', 'כמובן, לא אכלול את זה', '12:01:45'],
  ]);
  const out = markLastPartPrivate(s, 'asked');
  assert.doesNotMatch(download(out.session), /SECRET/);
  assert.match(download(out.session), /כמובן/);
});

test('a long turn that holds story and request leaves the earlier story in the book', () => {
  const long = 'היה לנו שכן אחד שתמיד היה בא לבקש סוכר ופעם אחת הוא סיפר לי SECRET אל תכתוב את זה בבקשה';
  const s = session([
    ['saba', 'גדלנו בחיפה', '12:01:00'],
    ['bot', 'ומה עוד?', '12:01:20'],
    ['saba', long, '12:01:40'],
  ]);
  const out = markLastPartPrivate(s, 'asked');
  assert.doesNotMatch(download(out.session), /SECRET/);
  assert.match(download(out.session), /גדלנו בחיפה/);
});

test('notes taken during the hidden part are removed, earlier notes stay', () => {
  const s = session(
    [
      ['saba', 'גדלנו בחיפה', '12:01:00'],
      ['bot', 'ומה עוד?', '12:01:20'],
      ['saba', 'סיפור SECRET', '12:02:00'],
      ['bot', 'אני מבין', '12:02:20'],
      ['saba', 'אל תכתוב', '12:02:30'],
    ],
    {
      topics: [
        { topic: 'חיפה', summary: 'ילדות', time: '12:01:15' },
        { topic: 'אח', summary: 'SECRET', time: '12:02:21' },
      ],
      gaps: [{ question: 'מתי SECRET?', time: '12:02:22' }],
    }
  );
  const out = download(markLastPartPrivate(s, 'asked').session);
  assert.doesNotMatch(out, /SECRET/);
  assert.match(out, /חיפה: ילדות/);
});

test('nothing to hide yet', () => {
  assert.equal(markLastPartPrivate(session([['bot', 'שלום', '12:00:00']]), 'x').markedCount, 0);
});
