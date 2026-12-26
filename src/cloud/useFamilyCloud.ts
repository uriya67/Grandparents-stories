import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAudioBlob, saveAudioBlob } from '../storage';
import type { StorySession } from '../types';
import { emptyMeta, loadMeta, saveMeta } from './meta';

export type CloudStatus = 'starting' | 'signed-out' | 'link-sent' | 'saving' | 'saved' | 'error';

export interface FamilyCloud {
  status: CloudStatus;
  email: string | null;
  /** What went wrong and what to do, in Hebrew, for the family. */
  problem: string | null;
  sendLink: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Saves soon. Repeated calls close together become one save. */
  saveSoon: () => void;
  /** Remembers a deletion until it is also done online. */
  noteDeleted: (sessionId: string) => void;
  deleteOnline: () => Promise<void>;
  getRecording: (session: StorySession) => Promise<Blob | null>;
}

function signInProblem(code: string | undefined): string {
  if (code === 'email_address_not_authorized') {
    return 'המערכת עוד לא יכולה לשלוח מייל לכתובת הזאת. צריך לחבר לה שירות מיילים.';
  }
  if (code === 'over_email_send_rate_limit') {
    return 'נשלחו יותר מדי מיילים. אפשר לנסות שוב בעוד שעה.';
  }
  if (code === 'email_address_invalid' || code === 'validation_failed') {
    return 'הכתובת לא תקינה. כדאי לבדוק אותה ולנסות שוב.';
  }
  return 'המייל לא נשלח. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.';
}

/**
 * Saves the family's conversations to Supabase once a family member signs in. Without sign-in the
 * app works as before and keeps everything on the device. `paused` is true during a conversation.
 */
export function useFamilyCloud(paused: boolean, onDeviceChanged: () => void): FamilyCloud {
  const [status, setStatus] = useState<CloudStatus>('starting');
  const [email, setEmail] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const dbRef = useRef<SupabaseClient | null>(null);
  const userIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const againRef = useRef(false);
  const pausedRef = useRef(paused);
  const onDeviceChangedRef = useRef(onDeviceChanged);
  onDeviceChangedRef.current = onDeviceChanged;

  const run = useCallback(async () => {
    const db = dbRef.current;
    const userId = userIdRef.current;
    if (!db || !userId || pausedRef.current) return;
    if (runningRef.current) {
      againRef.current = true;
      return;
    }
    runningRef.current = true;
    setStatus('saving');
    const { syncFamily, OtherAccountError, DeletedElsewhereError } = await import('./sync');
    try {
      await syncFamily(db, userId);
      onDeviceChangedRef.current();
      if (userIdRef.current) {
        setStatus('saved');
        setProblem(null);
      }
    } catch (err) {
      if (err instanceof OtherAccountError) {
        await db.auth.signOut({ scope: 'local' });
        setProblem('במכשיר הזה שמורות שיחות של חשבון אחר, ולכן לא התחברנו.');
      } else if (err instanceof DeletedElsewhereError) {
        saveMeta(emptyMeta());
        await db.auth.signOut({ scope: 'local' });
        setProblem('מה שנשמר בענן נמחק ממכשיר אחר. מה שמופיע כאן שמור רק במכשיר הזה.');
      } else {
        console.error('[SabaSavtaStories] Saving online failed:', err);
        setStatus('error');
        setProblem('השמירה בענן לא הצליחה. הכול שמור במכשיר, וננסה שוב.');
      }
    } finally {
      runningRef.current = false;
      if (againRef.current) {
        againRef.current = false;
        void run();
      }
    }
  }, []);

  const saveSoon = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => void run(), 1500);
  }, [run]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) saveSoon();
  }, [paused, saveSoon]);

  useEffect(() => {
    let stopped = false;
    let unsubscribe = () => {};
    const linkFailed = window.location.hash.includes('error_code=');
    void import('./client').then(({ getSupabase }) => {
      if (stopped) return;
      const db = getSupabase();
      dbRef.current = db;
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        const userId = session?.user.id ?? null;
        const isNew = userId !== userIdRef.current;
        userIdRef.current = userId;
        setEmail(session?.user.email ?? null);
        if (!userId) setStatus('signed-out');
        else if (isNew) {
          setProblem(null);
          // Supabase holds a lock during this callback, so the first save starts after it.
          window.setTimeout(() => void run(), 0);
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
      if (linkFailed) {
        setProblem('הקישור מהמייל כבר לא בתוקף. אפשר לשלוח קישור חדש.');
        window.history.replaceState(null, '', window.location.pathname);
      }
    });
    const retry = () => saveSoon();
    window.addEventListener('online', retry);
    return () => {
      stopped = true;
      unsubscribe();
      window.removeEventListener('online', retry);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [run, saveSoon]);

  const sendLink = async (address: string) => {
    if (!dbRef.current) return;
    setProblem(null);
    saveMeta({ ...loadMeta(), consentAt: new Date().toISOString() });
    const { error } = await dbRef.current.auth.signInWithOtp({
      email: address.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      console.error('[SabaSavtaStories] Sign-in email failed:', error.message);
      setProblem(signInProblem(error.code));
      return;
    }
    setStatus('link-sent');
  };

  const signOut = async () => {
    await dbRef.current?.auth.signOut({ scope: 'local' });
  };

  const noteDeleted = (sessionId: string) => {
    const meta = loadMeta();
    // Also when it was never marked as saved: an interrupted save may have left part of it online.
    if (!meta.userId) return;
    delete meta.synced[sessionId];
    delete meta.audioSizes[sessionId];
    saveMeta({ ...meta, pendingDeletes: [...meta.pendingDeletes, sessionId] });
    saveSoon();
  };

  const deleteOnline = async () => {
    const db = dbRef.current;
    const userId = userIdRef.current;
    if (db && userId) {
      const { deleteFamilyOnline } = await import('./sync');
      await deleteFamilyOnline(db, userId);
      await db.auth.signOut({ scope: 'local' });
    }
    saveMeta(emptyMeta());
  };

  const getRecording = async (session: StorySession): Promise<Blob | null> => {
    // A blocked cache should not prevent using an existing cloud recording.
    const local = await getAudioBlob(session.id).catch(() => null);
    if (local && local.size > 0) return local;
    const db = dbRef.current;
    const userId = userIdRef.current;
    if (!db || !userId || !session.hasAudio) return null;
    const { downloadRecording } = await import('./sync');
    const blob = await downloadRecording(db, userId, session);
    if (blob) await saveAudioBlob(session.id, blob).catch(() => undefined);
    return blob;
  };

  return {
    status,
    email,
    problem,
    sendLink,
    signOut,
    saveSoon,
    noteDeleted,
    deleteOnline,
    getRecording,
  };
}
