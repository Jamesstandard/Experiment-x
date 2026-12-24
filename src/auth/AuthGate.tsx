import React, { useEffect, useState } from 'react';
import { readSession, clearSession, type Session } from './session';
import { SignIn } from './SignIn';

/** Shows sign-in until a valid session exists. Expired sessions return to sign-in. */
export function AuthGate({ children }: { children: (s: Session, signOut: () => void) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => readSession());

  useEffect(() => {
    if (!session) return;
    const ms = session.expiresAt - Date.now();
    const t = setTimeout(() => setSession(null), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [session]);

  if (!session) return <SignIn onSignedIn={setSession} />;
  return <>{children(session, () => { clearSession(); setSession(null); })}</>;
}
