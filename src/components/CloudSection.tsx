import React, { useState } from 'react';
import type { FamilyCloud } from '../cloud/useFamilyCloud';

interface CloudSectionProps {
  cloud: FamilyCloud;
  grandparentName: string;
  onDeleteEverything: () => Promise<void>;
}

/** Where the family chooses to save online, sees that it works, and can delete everything. */
export function CloudSection({ cloud, grandparentName, onDeleteEverything }: CloudSectionProps) {
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'closed' | 'confirm' | 'deleting' | 'failed'>(
    'closed'
  );

  const signedIn = cloud.email !== null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    await cloud.sendLink(email);
    setSending(false);
  };

  const handleDelete = async () => {
    setDeleteStep('deleting');
    try {
      await onDeleteEverything();
      setDeleteStep('closed');
    } catch (err) {
      console.error('[SabaSavtaStories] Deleting everything failed:', err);
      setDeleteStep('failed');
    }
  };

  return (
    <section className="mt-10 grid gap-x-12 gap-y-6 border-t border-rule pt-10 lg:grid-cols-[15rem_1fr]">
      <h2 className="text-2xl font-bold">איפה הכול נשמר</h2>
      <div className="max-w-[62ch] space-y-6">
        {signedIn ? (
          <>
            <p>
              נשמר במכשיר הזה ובחשבון <bdi dir="ltr">{cloud.email}</bdi>.{' '}
              <span role="status" className="font-semibold text-done">
                {cloud.status === 'saving' && 'שומרים עכשיו.'}
                {cloud.status === 'saved' && 'הכול מעודכן.'}
              </span>
            </p>
            <button
              type="button"
              onClick={() => void cloud.signOut()}
              className="min-h-12 font-semibold text-cloth underline decoration-1 underline-offset-6 hover:decoration-2"
            >
              להתנתק מהחשבון
            </button>
          </>
        ) : cloud.status === 'link-sent' ? (
          <p role="status">
            שלחנו קישור אל <bdi dir="ltr">{email}</bdi>. פתחו אותו במכשיר הזה כדי לסיים.
          </p>
        ) : (
          <form onSubmit={handleSend} className="space-y-5">
            <p>
              כרגע הכול נשמר רק במכשיר הזה. אם הוא יאבד, גם השיחות יאבדו. אפשר לשמור עותק בענן,
              שרק אתם יכולים לפתוח.
            </p>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 h-6 w-6 shrink-0"
              />
              <span>
                {grandparentName} והמשפחה יודעים שהשיחות מוקלטות, מתומללות ונשמרות, ומסכימים לזה.
                בתקופת הניסיון השיחות עוברות דרך Google, שעשויה לקרוא אותן ולהשתמש בהן לשיפור
                המוצרים שלה.
              </span>
            </label>
            <div className="flex flex-wrap items-end gap-4">
              <div className="min-w-64 flex-1 space-y-2">
                <label htmlFor="cloud-email" className="block font-semibold">
                  המייל שלכם
                </label>
                <input
                  id="cloud-email"
                  type="email"
                  dir="ltr"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-13 w-full rounded-lg border border-field-line bg-page px-4 py-3"
                />
              </div>
              <button
                type="submit"
                disabled={sending || cloud.status === 'starting'}
                className="min-h-13 rounded-xl border-2 border-cloth px-6 font-bold text-cloth hover:bg-page-tint"
              >
                {sending ? 'שולחים' : 'לשלוח לי קישור כניסה'}
              </button>
            </div>
          </form>
        )}

        {cloud.problem && (
          <p role="alert" className="font-semibold text-alert">
            {cloud.problem}
          </p>
        )}

        <div className="border-t border-rule pt-6">
          {deleteStep === 'closed' ? (
            <button
              type="button"
              onClick={() => setDeleteStep('confirm')}
              className="min-h-12 font-semibold text-alert underline decoration-1 underline-offset-6 hover:decoration-2"
            >
              למחוק את כל מה ששמור על המשפחה
            </button>
          ) : (
            <div className="space-y-4">
              <p>
                {signedIn
                  ? 'הפרטים, השיחות וההקלטות יימחקו מהמכשיר ומהענן. אי אפשר לשחזר אותם.'
                  : 'הפרטים, השיחות וההקלטות יימחקו מהמכשיר הזה. אי אפשר לשחזר אותם. עותק שנשמר בענן יימחק רק אחרי כניסה לחשבון.'}
              </p>
              {deleteStep === 'failed' && (
                <p role="alert" className="font-semibold text-alert">
                  המחיקה לא הושלמה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.
                </p>
              )}
              <div className="flex flex-wrap gap-4">
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={deleteStep === 'deleting'}
                  className="min-h-13 rounded-xl bg-alert px-6 font-bold text-white"
                >
                  {deleteStep === 'deleting' ? 'מוחקים' : 'למחוק הכול'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteStep('closed')}
                  className="min-h-13 rounded-xl px-6 font-semibold hover:bg-page-tint"
                >
                  לא למחוק
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
