import { Orchard } from './Album';
import React, { useId, useState } from 'react';
import type { FamilyCloud } from '../cloud/useFamilyCloud';
import { LANGUAGE_OPTIONS, VOICE_OPTIONS } from '../config';
import type { FamilySetup, GenderForm } from '../types';
import { CloudSection } from './CloudSection';

interface FamilySetupScreenProps {
  initialSetup: FamilySetup;
  onSave: (setup: FamilySetup) => boolean;
  cloud: FamilyCloud;
  onContinue: () => void;
  onDeleteEverything: () => Promise<void>;
}

const INPUT =
  'w-full min-h-13 rounded-lg border border-field-line bg-[var(--paper)] px-4 py-3 text-ink focus-visible:outline-offset-0';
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
    <details className="prep-section">
      <summary className="flex items-center justify-between gap-4">
        <h3 className="text-xl font-semibold">{title}</h3>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 12h16" /><path className="vertical" d="M12 4v16" />
        </svg>
      </summary>
      <div className="space-y-5 pb-8">
        {note && <p className="text-ink-soft">{note}</p>}
        {children}
      </div>
    </details>
  );
}

type TextKey = {
  [K in keyof FamilySetup]: FamilySetup[K] extends string ? K : never;
}[keyof FamilySetup];

export function FamilySetupScreen({
  initialSetup,
  onSave,
  onContinue,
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
  const [missing, setMissing] = useState(false);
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
    return ok;
  };

  const field = (
    key: TextKey,
    label: string,
    options: {
      example?: string;
      placeholder?: string;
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
      placeholder: options.placeholder,
      'aria-invalid': missing && options.required && !form[key].trim(),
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
          <input {...common} type="text" pattern={options.required ? ".*\\S.*" : undefined} inputMode={options.numeric ? 'numeric' : undefined} />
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
    <main tabIndex={-1} className="album-width pb-16">
      <form noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.fullName.trim() || !form.preferredName.trim()) {
            setMissing(true);
            const key = form.fullName.trim() ? 'preferredName' : 'fullName';
            document.getElementById(`${baseId}-${key}`)?.focus();
            return;
          }
          if (save()) onContinue();
        }}
        onBlur={() => dirty && save()}
      >
        <div className="frontispiece">
          <div className="prep-intro">
            <h1 className="album-heading">על מי הספר?</h1>
            <p className="mt-3 text-ink-soft">
              להתחלה מספיקים שם מלא, כינוי ולשון פנייה. את השאר אפשר להשלים בהמשך.
            </p>
          </div>
          <Orchard />
          <div className="prep-fields space-y-6">
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {field('fullName', 'שם מלא', { required: true, placeholder: 'למשל, רחל ברוש' })}
              {field('preferredName', 'איך לקרוא בשיחה?', {
                required: true, placeholder: 'למשל, סבתא רחל',
              })}
            </div>
            {missing && (!form.fullName.trim() || !form.preferredName.trim()) && (
              <p role="alert" className="text-alert">כדי להמשיך צריך למלא את שני השמות.</p>
            )}
            <fieldset>
              <legend className="mb-2 font-semibold">לשון פנייה</legend>
              <div className="grid grid-cols-2 gap-5">
                {(['male', 'female'] as GenderForm[]).map(gender => (
                  <label key={gender} className="gender-option">
                    <input type="radio" name="gender" value={gender} className="size-5 shrink-0"
                      checked={form.genderForm === gender}
                      onChange={() => updateField('genderForm', gender)} />
                    {gender === 'male' ? 'זכר' : 'נקבה'}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2">
              <button type="submit" className="primary-action">
                לשמור ולעבור לשיחה
                <svg aria-hidden="true" viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12H3m8-8-8 8 8 8" />
                </svg>
              </button>
              <span role="status" className="text-base text-done">{saved && 'נשמר במכשיר'}</span>
            </div>
            {failed && <p role="alert" className="text-alert">השמירה לא הצליחה. כדאי לפנות מקום ולנסות שוב.</p>}
          </div>
        </div>

        <div className="prep-notes">
          <div>
            <h2 className="font-cover text-4xl text-cloth">לקראת השיחה</h2>
            <p className="mt-3 max-w-[32ch] text-ink-soft">
              כאן אפשר לספר למראיין מה כדאי לשאול ועל מה עדיף לדלג.
            </p>
            <p className="mt-4 max-w-[36ch] text-base text-ink-soft">
              חשוב לוודא שיש הסכמה להקלטה ולתמלול דרך Google. קטעים פרטיים נשארים בהקלטה המשפחתית.
            </p>
          </div>
          <div>
            <Section title="שנת לידה ומקום לידה">
              <div className="grid gap-6 sm:grid-cols-2">
                {field('birthYear', 'שנת לידה', { numeric: true })}
                {field('birthplace', 'מקום לידה')}
              </div>
            </Section>
            <Section title="שפות ושפת פתיחה">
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

            <Section title="נושאים וזיכרונות לשיחה">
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

            <Section title="קול המראיין וקצב הדיבור">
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

            <div className="mt-5 flex flex-wrap items-center gap-4">
              <button type="button" className={QUIET_BUTTON} onClick={save}>לשמור פרטים</button>
              <span role="status" className={failed ? 'text-alert' : 'text-done'}>
                {failed ? 'השמירה לא הצליחה' : saved && 'נשמר במכשיר'}
              </span>
            </div>
          </div>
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
