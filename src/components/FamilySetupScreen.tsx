import { Check, Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { LANGUAGE_OPTIONS, VOICE_OPTIONS } from '../config';
import type { FamilySetup, GenderForm } from '../types';

interface FamilySetupScreenProps {
  initialSetup: FamilySetup;
  onSave: (setup: FamilySetup) => void;
}

export function FamilySetupScreen({ initialSetup, onSave }: FamilySetupScreenProps) {
  const [form, setForm] = useState<FamilySetup>(() => ({
    ...initialSetup,
    keyPeople: initialSetup.keyPeople.length > 0 ? initialSetup.keyPeople : [{ name: '', relation: '' }],
    sensitiveTopics:
      initialSetup.sensitiveTopics.length > 0
        ? initialSetup.sensitiveTopics
        : [{ topic: '', handlingNote: '' }],
  }));
  const [savedVisible, setSavedVisible] = useState(false);

  const updateField = <K extends keyof FamilySetup>(key: K, value: FamilySetup[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (savedVisible) setSavedVisible(false);
  };

  const handlePersonChange = (idx: number, field: 'name' | 'relation', value: string) => {
    const next = form.keyPeople.map((p, i) => (i === idx ? { ...p, [field]: value } : p));
    updateField('keyPeople', next);
  };

  const addPerson = () => {
    updateField('keyPeople', [...form.keyPeople, { name: '', relation: '' }]);
  };

  const removePerson = (idx: number) => {
    const next = form.keyPeople.filter((_, i) => i !== idx);
    updateField('keyPeople', next.length > 0 ? next : [{ name: '', relation: '' }]);
  };

  const handleSensitiveChange = (idx: number, field: 'topic' | 'handlingNote', value: string) => {
    const next = form.sensitiveTopics.map((t, i) => (i === idx ? { ...t, [field]: value } : t));
    updateField('sensitiveTopics', next);
  };

  const addSensitiveTopic = () => {
    updateField('sensitiveTopics', [...form.sensitiveTopics, { topic: '', handlingNote: '' }]);
  };

  const removeSensitiveTopic = (idx: number) => {
    const next = form.sensitiveTopics.filter((_, i) => i !== idx);
    updateField('sensitiveTopics', next.length > 0 ? next : [{ topic: '', handlingNote: '' }]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: FamilySetup = {
      ...form,
      fullName: form.fullName.trim(),
      preferredName: form.preferredName.trim(),
      keyPeople: form.keyPeople.filter((p) => p.name.trim() || p.relation.trim()),
      sensitiveTopics: form.sensitiveTopics.filter((t) => t.topic.trim() || t.handlingNote.trim()),
    };
    onSave(cleaned);
    setSavedVisible(true);
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-surface)',
    borderColor: 'var(--border-hairline)',
    color: 'var(--text-primary)',
  };

  return (
    <div className="max-w-3xl mx-auto px-5 py-8 md:py-12">
      <div className="mb-10 pb-6 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <h1 className="text-3xl md:text-4xl font-bold mb-2">הגדרות משפחה</h1>
        <p className="text-lg" style={{ color: 'var(--text-secondary)' }}>
          הפרטים כאן מיועדים לבן או בת המשפחה, כדי לעזור למראיין להכיר את הרקע ברכות ובעדינות. הכול נשמר מקומית במכשיר הזה.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-10">
        {/* Section 1: Basic profile */}
        <section className="space-y-6">
          <h2 className="text-2xl font-bold">פרטי יסוד</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="fullName" className="block text-base font-semibold mb-2">
                שם מלא של סבא / סבתא
              </label>
              <input
                id="fullName"
                type="text"
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                placeholder="למשל: אברהם כהן"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
                required
              />
            </div>

            <div>
              <label htmlFor="preferredName" className="block text-base font-semibold mb-2">
                שם מועדף לפנייה
              </label>
              <input
                id="preferredName"
                type="text"
                value={form.preferredName}
                onChange={(e) => updateField('preferredName', e.target.value)}
                placeholder="למשל: סבא אבי / מרים"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label htmlFor="genderForm" className="block text-base font-semibold mb-2">
                לשון פנייה בעברית
              </label>
              <select
                id="genderForm"
                value={form.genderForm}
                onChange={(e) => updateField('genderForm', e.target.value as GenderForm)}
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              >
                <option value="male">זכר (סבא)</option>
                <option value="female">נקבה (סבתא)</option>
              </select>
            </div>

            <div>
              <label htmlFor="birthYear" className="block text-base font-semibold mb-2">
                שנת לידה
              </label>
              <input
                id="birthYear"
                type="text"
                inputMode="numeric"
                value={form.birthYear}
                onChange={(e) => updateField('birthYear', e.target.value)}
                placeholder="למשל: 1942"
                className="w-full px-4 py-3 rounded-lg border text-lg tabular-nums"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="birthplace" className="block text-base font-semibold mb-2">
                מקום לידה
              </label>
              <input
                id="birthplace"
                type="text"
                value={form.birthplace}
                onChange={(e) => updateField('birthplace', e.target.value)}
                placeholder="למשל: ירושלים / ורשה"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Languages */}
        <section
          className="space-y-6 pt-8 border-t"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <h2 className="text-2xl font-bold">שפות</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="languages" className="block text-base font-semibold mb-2">
                שפות שהם מדברים
              </label>
              <input
                id="languages"
                type="text"
                value={form.languages}
                onChange={(e) => updateField('languages', e.target.value)}
                placeholder="למשל: עברית, יידיש, אנגלית"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="startLanguage" className="block text-base font-semibold mb-2">
                שפת פתיחת השיחה
              </label>
              <select
                id="startLanguage"
                value={form.startLanguage}
                onChange={(e) => updateField('startLanguage', e.target.value)}
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset>
            <legend className="text-base font-semibold mb-2">האם הם מערבבים שפות?</legend>
            <div className="flex items-center gap-6">
              <label className="inline-flex items-center gap-2 text-lg cursor-pointer">
                <input
                  type="radio"
                  name="mixesLanguages"
                  checked={form.mixesLanguages === true}
                  onChange={() => updateField('mixesLanguages', true)}
                  className="w-5 h-5"
                />
                <span>כן</span>
              </label>
              <label className="inline-flex items-center gap-2 text-lg cursor-pointer">
                <input
                  type="radio"
                  name="mixesLanguages"
                  checked={form.mixesLanguages === false}
                  onChange={() => updateField('mixesLanguages', false)}
                  className="w-5 h-5"
                />
                <span>לא</span>
              </label>
            </div>
          </fieldset>
        </section>

        {/* Section 3: Key people */}
        <section
          className="space-y-4 pt-8 border-t"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-2xl font-bold">אנשים מרכזיים בחייהם</h2>
            <button
              type="button"
              onClick={addPerson}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-base font-semibold cursor-pointer whitespace-nowrap shrink-0"
              style={inputStyle}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>הוספת אדם</span>
            </button>
          </div>

          <div className="space-y-3">
            {form.keyPeople.map((person, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <input
                  type="text"
                  value={person.name}
                  onChange={(e) => handlePersonChange(idx, 'name', e.target.value)}
                  placeholder="שם (למשל: רחל)"
                  aria-label="שם האדם"
                  className="flex-1 px-4 py-2.5 rounded-lg border text-base"
                  style={inputStyle}
                />
                <input
                  type="text"
                  value={person.relation}
                  onChange={(e) => handlePersonChange(idx, 'relation', e.target.value)}
                  placeholder="קשר (למשל: אישה / אח / חבר ילדות)"
                  aria-label="קשר משפחתי או אישי"
                  className="flex-1 px-4 py-2.5 rounded-lg border text-base"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => removePerson(idx)}
                  aria-label="הסרת שורה"
                  className="p-2.5 rounded-lg border cursor-pointer shrink-0 flex items-center justify-center"
                  style={inputStyle}
                >
                  <Trash2 className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Story context */}
        <section
          className="space-y-6 pt-8 border-t"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <h2 className="text-2xl font-bold">רקע לשיחות</h2>

          <div>
            <label htmlFor="keyPlacesAndDates" className="block text-base font-semibold mb-2">
              מקומות ותאריכים מרכזיים
            </label>
            <textarea
              id="keyPlacesAndDates"
              rows={2}
              value={form.keyPlacesAndDates}
              onChange={(e) => updateField('keyPlacesAndDates', e.target.value)}
              placeholder="למשל: עלייה לארץ ב-1951, מעבר לחיפה ב-1968, פתיחת המאפייה ב-1975"
              className="w-full px-4 py-3 rounded-lg border text-base"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="lovesToTalkAbout" className="block text-base font-semibold mb-2">
              נושאים שהם אוהבים לדבר עליהם
            </label>
            <textarea
              id="lovesToTalkAbout"
              rows={2}
              value={form.lovesToTalkAbout}
              onChange={(e) => updateField('lovesToTalkAbout', e.target.value)}
              placeholder="למשל: הבישולים של אמא, הים, מוסיקה של פעם, העבודה בנגרייה"
              className="w-full px-4 py-3 rounded-lg border text-base"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="familyHopes" className="block text-base font-semibold mb-2">
              מה המשפחה מקווה לשמר בספר
            </label>
            <textarea
              id="familyHopes"
              rows={2}
              value={form.familyHopes}
              onChange={(e) => updateField('familyHopes', e.target.value)}
              placeholder="למשל: איך הם הכירו, סיפורי הילדות, הערכים והעצות לנכדים"
              className="w-full px-4 py-3 rounded-lg border text-base"
              style={inputStyle}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <label className="text-base font-semibold">
                נושאים רגישים ואיך להתייחס לכל אחד
              </label>
              <button
                type="button"
                onClick={addSensitiveTopic}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-base font-semibold cursor-pointer whitespace-nowrap shrink-0"
                style={inputStyle}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>הוספת נושא</span>
              </button>
            </div>
            {form.sensitiveTopics.map((item, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <input
                  type="text"
                  value={item.topic}
                  onChange={(e) => handleSensitiveChange(idx, 'topic', e.target.value)}
                  placeholder="הנושא הרגיש"
                  aria-label="נושא רגיש"
                  className="flex-1 px-4 py-2.5 rounded-lg border text-base"
                  style={inputStyle}
                />
                <input
                  type="text"
                  value={item.handlingNote}
                  onChange={(e) => handleSensitiveChange(idx, 'handlingNote', e.target.value)}
                  placeholder="איך להתייחס (למשל: לא ללחוץ, לעבור הלאה אם קשה)"
                  aria-label="הערת התייחסות לנושא הרגיש"
                  className="flex-[1.4] px-4 py-2.5 rounded-lg border text-base"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => removeSensitiveTopic(idx)}
                  aria-label="הסרת נושא"
                  className="p-2.5 rounded-lg border cursor-pointer shrink-0 flex items-center justify-center"
                  style={inputStyle}
                >
                  <Trash2 className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label htmlFor="notes" className="block text-base font-semibold mb-2">
              הערות על שמיעה, קצב דיבור ומצב רוח
            </label>
            <textarea
              id="notes"
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              placeholder="למשל: שמיעה טובה יותר בצד ימין, חושבים בשקט לפני שעונים, אוהבים שיחות רגועות בבוקר"
              className="w-full px-4 py-3 rounded-lg border text-base"
              style={inputStyle}
            />
          </div>
        </section>

        {/* Section 5: Family member & interviewer style */}
        <section
          className="space-y-6 pt-8 border-t"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <h2 className="text-2xl font-bold">המשפחה והמראיין</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="familyMemberName" className="block text-base font-semibold mb-2">
                שם בן/בת המשפחה המארגן
              </label>
              <input
                id="familyMemberName"
                type="text"
                value={form.familyMemberName}
                onChange={(e) => updateField('familyMemberName', e.target.value)}
                placeholder="למשל: דנה"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="familyMemberRelation" className="block text-base font-semibold mb-2">
                הקשר לסבא / לסבתא
              </label>
              <input
                id="familyMemberRelation"
                type="text"
                value={form.familyMemberRelation}
                onChange={(e) => updateField('familyMemberRelation', e.target.value)}
                placeholder="למשל: הנכדה / הבן"
                className="w-full px-4 py-3 rounded-lg border text-lg"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label htmlFor="sessionFocus" className="block text-base font-semibold mb-2">
              מוקד לשיחה הבאה (אופציונלי)
            </label>
            <input
              id="sessionFocus"
              type="text"
              value={form.sessionFocus}
              onChange={(e) => updateField('sessionFocus', e.target.value)}
              placeholder="למשל: בית הילדות והשכונה, או איך הכירו"
              className="w-full px-4 py-3 rounded-lg border text-lg"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="voiceName" className="block text-base font-semibold mb-2">
              קול המראיין
            </label>
            <select
              id="voiceName"
              value={form.voiceName}
              onChange={(e) => updateField('voiceName', e.target.value)}
              className="w-full px-4 py-3 rounded-lg border text-lg"
              style={inputStyle}
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="personality" className="block text-base font-semibold mb-2">
              אישיות המראיין (אופציונלי)
            </label>
            <textarea
              id="personality"
              rows={3}
              value={form.personality}
              onChange={(e) => updateField('personality', e.target.value)}
              placeholder="אם משאירים ריק: רגוע, אדיב, סקרן באמת, כמו קרוב משפחה צעיר ומכבד. לעולם לא מתקתק ולא רשמי מדי."
              className="w-full px-4 py-3 rounded-lg border text-base"
              style={inputStyle}
            />
          </div>
        </section>

        {/* Save action */}
        <div
          className="pt-6 border-t flex flex-wrap items-center gap-4"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="submit"
            className="px-10 py-3.5 rounded-xl text-xl font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
            }}
          >
            שמירה
          </button>

          {savedVisible && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-lg font-semibold"
              style={{ color: 'var(--success-text)' }}
            >
              <Check className="w-5 h-5" aria-hidden="true" />
              <span>נשמר</span>
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
