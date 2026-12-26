import { useEffect, useMemo, useState } from 'react';
import { buildAllSessionsMarkdown, sanitizeFilenamePart, triggerTextDownload } from '../markdownExport';
import type { FamilySetup, StorySession } from '../types';

/** The optional proof and the download share one redacted source. Edits are only for this copy. */
export function BookDownload({ setup, sessions }: { setup: FamilySetup; sessions: StorySession[] }) {
  const original = useMemo(() => buildAllSessionsMarkdown(sessions, setup), [sessions, setup]);
  const [draft, setDraft] = useState<{ source: string; text: string } | null>(null);
  useEffect(() => {
    setDraft(null);
  }, [original]);
  const name = sanitizeFilenamePart(setup.preferredName || setup.fullName || 'stories');
  // A deletion, new privacy flag or incoming sync invalidates any older proof.
  const edited = draft?.source === original ? draft.text : null;
  const text = edited ?? original;
  return (
    <>
      <p className="max-w-[60ch] text-ink-soft">
        כל השיחות בקובץ אחד, לפי הסדר. קטעים שסומנו כפרטיים נשארים מחוץ לספר.
        כדאי לבדוק שמות, תאריכים ובקשות פרטיות לפני שמעבירים את הקובץ הלאה.
      </p>
      <details className="group">
        <summary className="inline-flex min-h-12 items-center font-semibold text-cloth underline underline-offset-6">
          <span className="group-open:hidden">לבדוק ולערוך עותק לפני ההורדה</span>
          <span className="hidden group-open:inline">לסגור את התצוגה</span>
        </summary>
        <p id="proof-help" className="mb-3 text-base">
          השינויים חלים רק על הקובץ שיורד כאן. הם לא משנים את השיחות וייעלמו ביציאה מהמסך או בעדכון השיחות.
        </p>
        <textarea className="w-full rounded-lg border border-field-line bg-[var(--paper)] p-4"
          value={text} rows={14} aria-label="עותק לספר" aria-describedby="proof-help"
          onChange={e => setDraft({ source: original, text: e.target.value })} />
      </details>
      <button type="button" className="primary-action disabled:opacity-60" disabled={!text.trim()}
        onClick={() => triggerTextDownload(`stories-${name}.md`, text)}>
        {edited === null ? 'להוריד את הקובץ לספר' : 'להוריד את העותק הערוך'}
      </button>
    </>
  );
}
