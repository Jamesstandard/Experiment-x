import React, { useState } from 'react';
import { devPasswordLogin, writeSession, IS_DEV_BUILD, type Session, type AuthMethod } from './session';
import { PROVIDERS, issueCode, checkCode, isEmail, isPhone } from './providers';

type Step =
  | { kind: 'choose' }
  | { kind: 'mock'; provider: 'google' | 'github'; name: string }
  | { kind: 'email' }
  | { kind: 'phone' }
  | { kind: 'code'; method: 'email' | 'phone'; target: string }
  | { kind: 'password' };

export function SignIn({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = (method: AuthMethod, displayName: string, email: string) => {
    const s = writeSession({ userId: `${method}:${email}`, displayName, email, method });
    onSignedIn(s);
  };

  const submitMock = (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'mock') return;
    const name = value.trim() || 'Adaeze Okafor';
    const email = `${name.toLowerCase().replace(/\s+/g, '.')}@${step.provider}.dev`;
    finish(step.provider, name, email);
  };

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmail(value)) return setError('Enter a valid email address.');
    setError(null);
    issueCode(value.trim().toLowerCase());
    setStep({ kind: 'code', method: 'email', target: value.trim().toLowerCase() });
    setValue('');
  };

  const submitPhone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhone(value)) return setError('Enter a phone number in international format, for example +2348012345678.');
    setError(null);
    const target = value.replace(/[\s-]/g, '');
    issueCode(target);
    setStep({ kind: 'code', method: 'phone', target });
    setValue('');
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'code') return;
    if (!checkCode(step.target, value)) return setError('That code is incorrect or has expired.');
    finish(step.method, step.method === 'email' ? step.target.split('@')[0] : 'Phone user', step.method === 'email' ? step.target : `${step.target}@phone`);
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    const user = (document.getElementById('dev-user') as HTMLInputElement)?.value ?? '';
    const pass = (document.getElementById('dev-pass') as HTMLInputElement)?.value ?? '';
    const s = devPasswordLogin(user, pass);
    if (!s) return setError('Username or password is incorrect.');
    onSignedIn(s);
  };

  const back = () => { setStep({ kind: 'choose' }); setError(null); setValue(''); };

  return (
    <div className="signin">
      <div className="signin-card">
        <h1 style={{ fontSize: 22 }}>Sign in to Astra</h1>
        {IS_DEV_BUILD && <p className="tiny" role="note">Development build: sign-in providers are mocked.</p>}

        {step.kind === 'choose' && (
          <div className="stack" role="group" aria-label="Sign-in options">
            {PROVIDERS.map((p) => (
              <button key={p.id} className="btn touch" disabled={!p.available} aria-describedby={`note-${p.id}`}
                onClick={() => setStep({ kind: 'mock', provider: p.id as 'google' | 'github', name: '' })}>
                {p.label}
              </button>
            ))}
            {PROVIDERS.map((p) => <p key={`n-${p.id}`} id={`note-${p.id}`} className="tiny" style={{ margin: 0 }}>{p.label.replace('Continue with ', '')}: {p.note}</p>)}
            <hr className="divider" />
            <button className="btn touch" onClick={() => { setStep({ kind: 'email' }); setError(null); }}>Continue with email</button>
            <button className="btn touch" onClick={() => { setStep({ kind: 'phone' }); setError(null); }}>Continue with phone number</button>
            {IS_DEV_BUILD && (
              <button className="btn touch" onClick={() => { setStep({ kind: 'password' }); setError(null); }}>Development login</button>
            )}
          </div>
        )}

        {step.kind === 'mock' && (
          <form className="stack" onSubmit={submitMock}>
            <p className="small">Development mock. Enter a display name to continue as that user.</p>
            <label htmlFor="mock-name">Display name</label>
            <input id="mock-name" className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Adaeze Okafor" autoFocus />
            <button className="btn primary touch" type="submit">Continue</button>
            <button type="button" className="btn ghost" onClick={back}>Back</button>
          </form>
        )}

        {step.kind === 'email' && (
          <form className="stack" onSubmit={submitEmail} noValidate>
            <label htmlFor="auth-email">Email address</label>
            <input id="auth-email" className="input" type="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
            {error && <p role="alert" className="small" style={{ color: 'var(--error)' }}>{error}</p>}
            <button className="btn primary touch" type="submit">Send code</button>
            <button type="button" className="btn ghost" onClick={back}>Back</button>
          </form>
        )}

        {step.kind === 'phone' && (
          <form className="stack" onSubmit={submitPhone} noValidate>
            <label htmlFor="auth-phone">Phone number</label>
            <input id="auth-phone" className="input" type="tel" autoComplete="tel" placeholder="+2348012345678" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
            {error && <p role="alert" className="small" style={{ color: 'var(--error)' }}>{error}</p>}
            <button className="btn primary touch" type="submit">Send code</button>
            <button type="button" className="btn ghost" onClick={back}>Back</button>
          </form>
        )}

        {step.kind === 'code' && (
          <form className="stack" onSubmit={submitCode} noValidate>
            <p className="small">Enter the 6-digit code sent to <strong>{step.target}</strong>. {IS_DEV_BUILD && 'In development, the code is printed to the browser console.'}</p>
            <label htmlFor="auth-code">Code</label>
            <input id="auth-code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
            {error && <p role="alert" className="small" style={{ color: 'var(--error)' }}>{error}</p>}
            <button className="btn primary touch" type="submit">Verify</button>
            <button type="button" className="btn ghost" onClick={back}>Start over</button>
          </form>
        )}

        {step.kind === 'password' && IS_DEV_BUILD && (
          <form className="stack" onSubmit={submitPassword}>
            <p className="tiny">Development only. This option does not appear in production builds.</p>
            <label htmlFor="dev-user">Username</label>
            <input id="dev-user" className="input" autoComplete="username" autoFocus />
            <label htmlFor="dev-pass">Password</label>
            <input id="dev-pass" className="input" type="password" autoComplete="current-password" />
            {error && <p role="alert" className="small" style={{ color: 'var(--error)' }}>{error}</p>}
            <button className="btn primary touch" type="submit">Sign in</button>
            <button type="button" className="btn ghost" onClick={back}>Back</button>
          </form>
        )}
      </div>
    </div>
  );
}
