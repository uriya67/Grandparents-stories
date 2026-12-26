import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemInstruction } from '../src/promptTemplate';
import { createEmptyFamilySetup } from '../src/storage';
import { StoryLiveController } from '../src/live/liveSession';
import type { StorySession } from '../src/types';
import { buildAllSessionsMarkdown } from '../src/markdownExport';

const setup = { ...createEmptyFamilySetup(), preferredName: 'סבתא דוגמה', genderForm: 'female' as const };

test('greeting uses the chosen language, gender, name and optional focus', () => {
  const prompt = buildSystemInstruction({ ...setup, startLanguage: 'ru-RU', sessionFocus: 'הפרדס' }, []);
  assert.match(prompt, /Russian/);
  assert.match(prompt, /תספרי/);
  assert.match(prompt, /הפרדס/);
  assert.match(prompt, /Greet סבתא דוגמה/);
  assert.doesNotMatch(prompt, /תספר,/);
});

function mockInterview(t: TestContext) {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
  }});
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
  let saved!: StorySession;
  const controller = new StoryLiveController(setup, [], {
    onSessionUpdate: s => { saved = s; },
    onSessionEnded() {}, onFatalError() {}, onSessionDiscarded() {},
  });
  const receive = controller['handleServerMessage'].bind(controller);
  return { controller, receive, last: () => saved };
}

test('privacy tool can arrive before transcription and even before the first word', t => {
  const { controller, receive, last } = mockInterview(t);
  receive({ type: 'toolCall', calls: [{ name: 'mark_private' }] });
  receive({ type: 'inputTranscription', text: 'סיפור' });
  receive({ type: 'inputTranscription', text: ' ' });
  receive({ type: 'inputTranscription', text: 'סודי' });
  receive({ type: 'outputTranscription', text: 'סודי?' });
  receive({ type: 'toolCall', calls: [{ name: 'note_topic', args: { topic: 'סודי' } }] });
  const saved = last();
  assert.equal(saved.transcript[0].text, 'סיפור סודי');
  assert.equal(controller.getCaption(), 'סודי?');
  assert.doesNotMatch(buildAllSessionsMarkdown([saved], setup), /סודי/);
  assert.equal(saved.topics.length, 0);
  receive({ type: 'interrupted' });
  assert.equal(controller.getCaption(), '');
});

test('resumed captions respect finished segments and privacy remains sticky', t => {
  const { controller, receive, last } = mockInterview(t);
  receive({ type: 'outputTranscription', text: 'שלום', finished: true });
  receive({ type: 'outputTranscription', text: 'מה שלומך?' });
  assert.equal(controller.getCaption(), 'מה שלומך?');
  receive({ type: 'inputTranscription', text: 'אל', finished: true });
  receive({ type: 'inputTranscription', text: 'תכתוב את זה' });
  receive({ type: 'turnComplete' });
  receive({ type: 'inputTranscription', text: 'סוד' });
  assert.equal(last().transcript.at(-1)?.isPrivate, true);
  assert.doesNotMatch(controller['recapForFreshConnection'](), /סוד/);
});
