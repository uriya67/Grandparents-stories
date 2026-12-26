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

import { buildSingleSessionMarkdown } from '../src/markdownExport';
import { buildPreviousSessionsSummary } from '../src/promptTemplate';
import { generateSessionSummary } from '../src/live/summarizeSession';

for (const request of ['אַל תִּכְתְּבִי את זה', 'זה רק בינינו', 'Don’t write this down', 'не записывай']) {
  test(`transcript fallback protects both exports, recap and summary input: ${request}`, async t => {
    const s = session([
      ['saba', 'אהבתי את הים', '12:00:01'],
      ['bot', 'האם גרת בחיפה?', '12:00:04'],
      ['saba', 'SECRET', '12:01:01'],
      ['bot', 'SECRET?', '12:01:20'],
      ['saba', request, '12:01:23'],
      ['bot', 'כמובן, לא אספר על SECRET', '12:01:24'],
      ['saba', 'SECRET', '12:01:25'],
    ], {
      summary: 'SECRET',
      topics: [{ time: '12:02:00', topic: 'SECRET', summary: '' }],
      gaps: [{ time: '12:02:01', question: 'SECRET' }],
    });
    for (const text of [download(s), buildSingleSessionMarkdown(s, 1, setup), buildPreviousSessionsSummary([s])]) {
      assert.doesNotMatch(text, /SECRET/);
    }
    assert.match(download(s), /אהבתי את הים/);
    t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
      assert.equal(JSON.parse(String(init.body)).transcript, 'אהבתי את הים');
      return Response.json({ summary: 'אהבת הים' });
    });
    assert.equal(await generateSessionSummary(s), 'אהבת הים');
    assert.equal(s.transcript[2].text, 'SECRET');
  });
}

test('a private flag on a restored turn suppresses stale derivatives and later replies', () => {
  const s = session([['saba', 'SECRET', '12:01:00'], ['bot', 'SECRET', '12:01:09']], { summary: 'SECRET' });
  s.transcript[0].isPrivate = true;
  assert.doesNotMatch(download(s), /SECRET/);
});

test('protect a request split at a pause and an early tool note', () => {
  const s = session([
    ['saba', 'פרדס', '12:00:35'],
    ['bot', 'ומה קרה אז?', '12:00:40'],
    ['saba', 'SECRET', '12:01:20'],
    ['bot', 'באמת?', '12:01:30'],
    ['saba', 'בבקשה אל', '12:01:35'],
    ['saba', 'תכתוב את זה', '12:01:40'],
  ], {topics: [{time: '12:01:19', topic: 'SECRET', summary: ''}]});
  assert.doesNotMatch(download(s), /SECRET/);
  assert.match(download(s), /פרדס/);
});

test('never reuse notes with ambiguous clock times across midnight', () => {
  const s = session([
    ['saba', 'פרדס', '23:59:35'],
    ['bot', 'ומה קרה אז?', '23:59:40'],
    ['saba', 'SECRET אל תכתוב', '00:00:50'],
  ], {startTimeLabel: '23:59', gaps: [{time: '00:00:10', question: 'SECRET'}]});
  assert.doesNotMatch(download(s), /SECRET/);
});
