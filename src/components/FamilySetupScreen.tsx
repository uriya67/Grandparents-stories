import React, { useId, useState } from 'react';
import type { FamilyCloud } from '../cloud/useFamilyCloud';
import { LANGUAGE_OPTIONS, VOICE_OPTIONS } from '../config';
import type { FamilySetup, GenderForm } from '../types';
import { CloudSection } from './CloudSection';

interface FamilySetupScreenProps {
  initialSetup: FamilySetup;
  onSave: (setup: FamilySetup) => boolean;
  cloud: FamilyCloud;
  onDeleteEverything: () => Promise<void>;
}

const INPUT =
  'w-full min-h-13 rounded-lg border border-field-line bg-page px-4 py-3 text-ink focus-visible:outline-offset-0';
const QUIET_BUTTON =
  'min-h-12 font-semibold text-cloth underline decoration-1 underline-offset-6 hover:decoration-2';

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-x-12 gap-y-6 border-t border-rule py-10 lg:grid-cols-[15rem_1fr]">
      <div className="space-y-2">
        <h2 className="text-2xl font-bold">{title}</h2>
        {note && <p className="text-base text-ink-soft">{note}</p>}
      </div>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

type TextKey = {
  [K in keyof FamilySetup]: FamilySetup[K] extends string ? K : never;
}[keyof FamilySetup];

export function FamilySetupScreen({
  initialSetup,
  onSave,
  cloud,
  onDeleteEverything,
}: FamilySetupScreenProps) {
  const [form, setForm] = useState<FamilySetup>(() => ({
    ...initialSetup,
    keyPeople:
      initialSetup.keyPeople.length > 0 ? initialSetup.keyPeople : [{ name: '', relation: '' }],
    sensitiveTopics:
      initialSetup.sensitiveTopics.length > 0
        ? initialSetup.sensitiveTopics
        : [{ topic: '', handlingNote: '' }],
  }));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  const baseId = useId();

  const updateField = <K extends keyof FamilySetup>(key: K, value: FamilySetup[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setSaved(false);
  };

  const save = () => {
    const ok = onSave({
      ...form,
      fullName: form.fullName.trim(),
      preferredName: form.preferredName.trim(),
      keyPeople: form.keyPeople.filter((p) => p.name.trim() || p.relation.trim()),
      sensitiveTopics: form.sensitiveTopics.filter((t) => t.topic.trim() || t.handlingNote.trim()),
    });
    setDirty(!ok);
    setFailed(!ok);
    setSaved(ok);
  };

  const field = (
    key: TextKey,
    label: string,
    options: {
      example?: string;
      required?: boolean;
      rows?: number;
      numeric?: boolean;
      choices?: { value: string; label: string }[];
    } = {}
  ) => {
    const id = `${baseId}-${key}`;
    const common = {
      id,
      value: form[key],
      required: options.required,
      'aria-describedby': options.example ? `${id}-example` : undefined,
      className: INPUT,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
      ) => updateField(key, e.target.value as FamilySetup[typeof key]),
    };
    return (
      <div className="space-y-2">
        <label htmlFor={id} className="block font-semibold">
          {label}
        </label>
        {options.choices ? (
          <select {...common}>
            {options.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        ) : options.rows ? (
          <textarea {...common} rows={options.rows} />
        ) : (
          <input {...common} type="text" inputMode={options.numeric ? 'numeric' : undefined} />
        )}
        {options.example && (
          <p id={`${id}-example`} className="text-base text-ink-soft">
            {options.example}
          </p>
        )}
      </div>
    );
  };

  /** Rows of two short answers, used for people and for sensitive topics. */
  const pairs = <K extends 'keyPeople' | 'sensitiveTopics'>(
    key: K,
    parts: { field: string; label: string }[],
    addLabel: string,
    empty: FamilySetup[K][number]
  ) => {
    const rows = form[key] as unknown as Record<string, string>[];
    const update = (next: Record<string, string>[]) =>
      updateField(key, next as unknown as FamilySetup[K]);
    return (
      <div className="space-y-5">
        {rows.map((row, idx) => (
          <div key={idx} className="grid gap-x-4 gap-y-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            {parts.map((part) => {
              const id = `${baseId}-${key}-${idx}-${part.field}`;
              return (
                <div key={part.field} className="space-y-2">
                  <label htmlFor={id} className="block font-semibold">
                    {part.label}
                  </label>
                  <input
                    id={id}
                    type="text"
                    value={row[part.field]}
                    onChange={(e) =>
                      update(
                        rows.map((r, i) => (i === idx ? { ...r, [part.field]: e.target.value } : r))
                      )
                    }
                    className={INPUT}
                  />
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const next = rows.filter((_, i) => i !== idx);
                update(next.length > 0 ? next : [empty as unknown as Record<string, string>]);
              }}
              aria-label={`להסיר ${Object.values(row).find(Boolean) ?? 'שורה ריקה'}`}
              className={`${QUIET_BUTTON} justify-self-start px-2`}
            >
              להסיר
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => update([...rows, empty as unknown as Record<string, string>])}
          className={QUIET_BUTTON}
        >
          {addLabel}
        </button>
      </div>
    );
  };

  const isFemale = form.genderForm === 'female';

  return (
    <main className="mx-auto max-w-5xl px-5 pt-10 pb-16">
      <h1 className="text-4xl font-bold">הגדרות משפחה</h1>
      <p className="mt-3 mb-10 max-w-[62ch] text-ink-soft">
        ממלאים פעם אחת, וככה המראיין יודע מה לשאול. חובה למלא רק שני שמות.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        // Leaving a field keeps what was typed, also without pressing the button
        onBlur={() => dirty && save()}
      >
        <Section title="על מי הספר">
          <div className="grid gap-6 sm:grid-cols-2">
            {field('fullName', 'שם מלא (חובה)', { required: true })}
            {field('preferredName', 'איך פונים אליהם (חובה)', {
              required: true,
              example: 'למשל: סבא אבי',
            })}
            {field('genderForm', 'לשון פנייה', {
              choices: [
                { value: 'male' satisfies GenderForm, label: 'זכר' },
                { value: 'female' satisfies GenderForm, label: 'נקבה' },
              ],
            })}
            {field('birthYear', 'שנת לידה', { numeric: true })}
            {field('birthplace', 'מקום לידה')}
          </div>
        </Section>

        <Section title="שפות">
          <div className="grid gap-6 sm:grid-cols-2">
            {field('languages', 'שפות שהם מדברים', { example: 'למשל: עברית, יידיש' })}
            {field('startLanguage', 'באיזו שפה לפתוח', {
              choices: LANGUAGE_OPTIONS.map((l) => ({ value: l.code, label: l.label })),
            })}
          </div>
          <fieldset>
            <legend className="font-semibold">הם מערבבים שפות באמצע משפט?</legend>
            <div className="flex gap-8">
              {[
                { value: true, label: 'כן' },
                { value: false, label: 'לא' },
              ].map((option) => (
                <label key={option.label} className="flex min-h-12 cursor-pointer items-center gap-3">
                  <input
                    type="radio"
                    name="mixesLanguages"
                    checked={form.mixesLanguages === option.value}
                    onChange={() => updateField('mixesLanguages', option.value)}
                    className="h-6 w-6"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
        </Section>

        <Section title="אנשים חשובים" note="כדי שהמראיין יבין על מי מדברים.">
          {pairs(
            'keyPeople',
            [
              { field: 'name', label: 'שם' },
              { field: 'relation', label: 'מי זה בשבילם' },
            ],
            'להוסיף אדם',
            { name: '', relation: '' }
          )}
        </Section>

        <Section title="על מה לדבר">
          {field('keyPlacesAndDates', 'מקומות ושנים חשובים', {
            rows: 2,
            example: 'למשל: עלו לארץ ב-1951, עברו לחיפה ב-1968',
          })}
          {field('lovesToTalkAbout', 'על מה הם אוהבים לדבר', { rows: 2 })}
          {field('familyHopes', 'מה הכי חשוב לכם שיהיה בספר', { rows: 2 })}
          {field('sessionFocus', 'נושא לשיחה הבאה', {
            example: 'למשל: הבית שבו גדלו. אפשר להשאיר ריק.',
          })}
        </Section>

        <Section
          title="נושאים רגישים"
          note="המראיין מקבל את ההנחיות שלכם לכל נושא."
        >
          {pairs(
            'sensitiveTopics',
            [
              { field: 'topic', label: 'נושא' },
              { field: 'handlingNote', label: 'איך להתייחס' },
            ],
            'להוסיף נושא',
            { topic: '', handlingNote: '' }
          )}
        </Section>

        <Section title="המראיין">
          <div className="grid gap-6 sm:grid-cols-2">
            {field('voiceName', 'קול', {
              choices: VOICE_OPTIONS.map((v) => ({
                value: v.id,
                label: `${v.description} (${v.id})`,
              })),
            })}
          </div>
          {field('notes', 'שמיעה, קצב דיבור ומצב רוח', {
            rows: 2,
            example: 'למשל: שומעים טוב יותר לאט ובקול',
          })}
          {field('personality', 'אופי המראיין', {
            rows: 2,
            example: 'אם משאירים ריק: רגוע, סקרן ומכבד, כמו קרוב משפחה צעיר.',
          })}
        </Section>

        <Section title="מי מהמשפחה מארגן">
          <div className="grid gap-6 sm:grid-cols-2">
            {field('familyMemberName', 'שם')}
            {field('familyMemberRelation', isFemale ? 'מי זה בשביל סבתא' : 'מי זה בשביל סבא', {
              example: 'למשל: הנכדה',
            })}
          </div>
        </Section>

        <div className="sticky bottom-0 flex min-h-20 flex-wrap items-center gap-x-6 gap-y-2 border-t border-rule bg-page py-4">
          <button
            type="submit"
            className="min-h-13 rounded-xl bg-cloth px-10 text-xl font-bold text-on-cloth hover:bg-cloth-deep"
          >
            לשמור
          </button>
          <span role="status" className="font-semibold text-done">
            {saved && 'נשמר במכשיר'}
            {failed && <span className="text-alert">השמירה לא הצליחה. כדאי לפנות מקום ולנסות שוב.</span>}
          </span>
        </div>
      </form>

      <CloudSection
        cloud={cloud}
        grandparentName={form.preferredName.trim() || (isFemale ? 'סבתא' : 'סבא')}
        onDeleteEverything={onDeleteEverything}
      />
    </main>
  );
}
