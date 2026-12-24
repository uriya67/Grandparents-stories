import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planSync } from '../src/cloud/plan';
import {
  audioExtension,
  fromRows,
  sessionFingerprint,
  toSessionRow,
  toTurnRows,
} from '../src/cloud/rows';
import type { StorySession } from '../src/types';

const make = (id: string, extra: Partial<StorySession> = {}): StorySession => ({
  id,
  startedAt: '2026-12-24T10:00:00.000Z',
  endedAt: '2026-12-24T10:20:00.000Z',
  dateLabel: '2026-12-24',
  startTimeLabel: '12:00',
  durationSeconds: 1200,
  status: 'completed',
  transcript: [
    { id: 'a', speakerRole: 'interviewer', speaker: 'Interviewer', text: 'איפה גדלת?', time: '12:00:05' },
    { id: 'b', speakerRole: 'grandparent', speaker: 'סבא דוגמה', text: 'סוד', time: '12:00:20', isPrivate: true, privateReason: 'asked' },
  ],
  topics: [],
  gaps: [],
  summary: 'סיכום',
  summaryStatus: 'ready',
  errors: [],
  hasAudio: true,
  audioMimeType: 'audio/webm;codecs=opus',
  grandparentPreferredName: 'סבא דוגמה',
  ...extra,
});

test('a new conversation is saved online, and only once', () => {
  const s = make('session_1');
  assert.deepEqual(planSync([s], [], {}, []).push, [s]);
  const after = planSync([s], ['session_1'], { session_1: sessionFingerprint(s) }, []);
  assert.deepEqual(after, { push: [], pull: [], removeLocal: [] });
});

test('a summary that arrives later is saved again', () => {
  const before = make('session_1', { summary: '', summaryStatus: 'pending' });
  const synced = { session_1: sessionFingerprint(before) };
  assert.equal(planSync([make('session_1')], ['session_1'], synced, []).push.length, 1);
});

test('a conversation deleted on another device does not come back', () => {
  const s = make('session_1');
  const plan = planSync([s], [], { session_1: sessionFingerprint(s) }, []);
  assert.deepEqual(plan, { push: [], pull: [], removeLocal: ['session_1'] });
});

test('a conversation deleted here is not fetched again before the deletion is online', () => {
  assert.deepEqual(planSync([], ['session_1'], {}, ['session_1']).pull, []);
  assert.deepEqual(planSync([], ['session_1'], {}, []).pull, ['session_1']);
});

test('a conversation survives the way to Supabase and back, with its private part', () => {
  const s = make('session_1');
  const back = fromRows(toSessionRow(s, 'family', 'u/session_1.webm'), toTurnRows(s).reverse(), 'סבא דוגמה');
  assert.equal(sessionFingerprint(back), sessionFingerprint(s));
  assert.deepEqual(
    back.transcript.map((t) => [t.text, t.isPrivate ?? false]),
    [['איפה גדלת?', false], ['סוד', true]]
  );
  assert.equal(back.startedAt, s.startedAt);
});

test('recordings keep the right file type', () => {
  assert.equal(audioExtension('audio/mp4'), 'm4a');
  assert.equal(audioExtension('audio/webm;codecs=opus'), 'webm');
  assert.equal(audioExtension(undefined), 'webm');
});
