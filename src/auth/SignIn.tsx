import React, { useState } from 'react';
import { Eye, EyeOff, Phone } from 'lucide-react';
import { devPasswordLogin, writeSession, IS_DEV_BUILD, type Session, type AuthMethod } from './session';
import { issueCode, checkCode, isEmail, isPhone } from './providers';

type Tab = 'login' | 'signup';
type Step =
  | { kind: 'form' }
  | { kind: 'mock'; provider: 'google' | 'github'; name: string }
  | { kind: 'phone' }
  | { kind: 'code'; target: string };

const shell: React.CSSProperties = {
  minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
  background: 'linear-gradient(180deg, #243247 0%, #1b2636 100%)',
};
const card: React.CSSProperties = {
  width: '100%', maxWidth: 360, borderRadius: 18, padding: '28px 26px 24px',
  background: 'linear-gradient(180deg, #2e3f57 0%, #1f2c3f 100%)',
  boxShadow: '0 20px 50px rgba(0,0,0,0.35)', color: '#e6edf5',
};
const field: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18,
};
const label: React.CSSProperties = { fontSize: 11, color: '#9fb0c4', letterSpacing: 0.2 };
const inputBase: React.CSSProperties = {
  background: 'transparent', border: 0, borderBottom: '1px solid #56697f', borderRadius: 0,
  color: '#e6edf5', fontSize: 14, padding: '6px 0 8px', outline: 'none', width: '100%',
};
const primary: React.CSSProperties = {
  width: '100%', height: 44, border: 0, borderRadius: 8, color: '#fff', fontSize: 15, fontWeight: 600,
  background: 'linear-gradient(90deg, #0a7d98 0%, #0b8fa8 100%)', cursor: 'pointer',
};
const social: React.CSSProperties = {
  width: 52, height: 52, borderRadius: 10, background: '#fff', display: 'flex', alignItems: 'center',
  justifyContent: 'center', border: 0, cursor: 'pointer', padding: 0,
};

export function SignIn({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [tab, setTab] = useState<Tab>('login');
  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const finish = (method: AuthMethod, displayName: string, mail: string) => {
    onSignedIn(writeSession({ userId: `${method}:${mail}`, displayName, email: mail, method }));
  };

  const switchTab = (t: Tab) => { setTab(t); setError(null); setStep({ kind: 'form' }); };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isEmail(email)) return setError('Enter a valid email address.');
    if (tab === 'signup' && !name.trim()) return setError('Enter your name.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (!IS_DEV_BUILD) return setError('Email and password sign-in is not configured in this build.');
    // Development mock: any valid email with an 8+ character password signs in.
    const mail = email.trim().toLowerCase();
    finish('password', tab === 'signup' ? name.trim() : mail.split('@')[0], mail);
  };

  const submitMock = (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'mock') return;
    const n = step.name.trim() || 'Adaeze Okafor';
    finish(step.provider, n, `${n.toLowerCase().replace(/\s+/g, '.')}@${step.provider}.dev`);
  };

  const submitPhone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhone(phone)) return setError('Enter a phone number in international format, for example +2348012345678.');
    const target = phone.replace(/[\s-]/g, '');
    issueCode(target);
    setError(null);
    setStep({ kind: 'code', target });
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'code') return;
    if (!checkCode(step.target, code)) return setError('That code is incorrect or has expired.');
    finish('phone', 'Phone user', `${step.target}@phone`);
  };

  const devLogin = () => {
    const s = devPasswordLogin('administrator', 'password');
    if (s) onSignedIn(s);
  };

  if (step.kind === 'mock') {
    return (
      <div style={shell}><div style={card}>
        <h1 style={{ fontSize: 18, textAlign: 'center', margin: '0 0 16px' }}>Continue with {step.provider === 'google' ? 'Google' : 'GitHub'}</h1>
        <form onSubmit={submitMock}>
          <p style={{ fontSize: 12, color: '#9fb0c4' }}>Development mock: enter a display name to continue.</p>
          <div style={field}><label style={label} htmlFor="mock-name">Display name</label>
            <input id="mock-name" style={inputBase} value={step.name} onChange={(e) => setStep({ ...step, name: e.target.value })} autoFocus /></div>
          <button style={primary} type="submit">Continue</button>
          <button type="button" onClick={() => setStep({ kind: 'form' })} style={{ ...primary, background: 'transparent', marginTop: 10, border: '1px solid #56697f' }}>Back</button>
        </form>
      </div></div>
    );
  }

  if (step.kind === 'phone') {
    return (
      <div style={shell}><div style={card}>
        <h1 style={{ fontSize: 18, textAlign: 'center', margin: '0 0 16px' }}>Sign in with phone</h1>
        <form onSubmit={submitPhone} noValidate>
          <div style={field}><label style={label} htmlFor="auth-phone">Phone number</label>
            <input id="auth-phone" style={inputBase} type="tel" autoComplete="tel" placeholder="+2348012345678" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus /></div>
          {error && <p role="alert" style={{ color: '#ff8a8a', fontSize: 12, marginTop: -8 }}>{error}</p>}
          <button style={primary} type="submit">Send code</button>
          <button type="button" onClick={() => { setStep({ kind: 'form' }); setError(null); }} style={{ ...primary, background: 'transparent', marginTop: 10, border: '1px solid #56697f' }}>Back</button>
        </form>
      </div></div>
    );
  }

  if (step.kind === 'code') {
    return (
      <div style={shell}><div style={card}>
        <h1 style={{ fontSize: 18, textAlign: 'center', margin: '0 0 16px' }}>Enter your code</h1>
        <form onSubmit={submitCode} noValidate>
          <p style={{ fontSize: 12, color: '#9fb0c4' }}>Sent to <strong>{step.target}</strong>. {IS_DEV_BUILD && 'In development the code is printed to the browser console.'}</p>
          <div style={field}><label style={label} htmlFor="auth-code">Code</label>
            <input id="auth-code" style={inputBase} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></div>
          {error && <p role="alert" style={{ color: '#ff8a8a', fontSize: 12, marginTop: -8 }}>{error}</p>}
          <button style={primary} type="submit">Verify</button>
        </form>
      </div></div>
    );
  }

  const isLogin = tab === 'login';
  const tabStyle = (active: boolean): React.CSSProperties => ({
    background: 'none', border: 0, padding: '0 0 6px', cursor: 'pointer', fontSize: 22, fontWeight: 400,
    color: active ? '#e6edf5' : '#7f91a7', borderBottom: active ? '2px solid #0b8fa8' : '2px solid transparent',
  });

  return (
    <div style={shell}>
      <div style={card}>
        <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 600, letterSpacing: 0.3, marginBottom: 26, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 20, height: 20, borderRadius: 5, background: '#0b8fa8', display: 'inline-block' }} aria-hidden="true" />
          Astra
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 14, marginBottom: 30 }} role="tablist" aria-label="Account">
          <button role="tab" aria-selected={isLogin} style={tabStyle(isLogin)} onClick={() => switchTab('login')}>Login</button>
          <span style={{ fontSize: 11, color: '#7f91a7' }}>OR</span>
          <button role="tab" aria-selected={!isLogin} style={tabStyle(!isLogin)} onClick={() => switchTab('signup')}>Sign up</button>
        </div>

        <form onSubmit={submitForm} noValidate>
          {!isLogin && (
            <div style={field}><label style={label} htmlFor="auth-name">Name</label>
              <input id="auth-name" style={inputBase} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          )}
          <div style={field}><label style={label} htmlFor="auth-email">Email ID</label>
            <input id="auth-email" style={inputBase} type="email" autoComplete="email" placeholder="example@email.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div style={field}><label style={label} htmlFor="auth-password">Password</label>
            <div style={{ position: 'relative' }}>
              <input id="auth-password" style={{ ...inputBase, paddingRight: 28 }} type={showPw ? 'text' : 'password'} autoComplete={isLogin ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}
                style={{ position: 'absolute', right: 0, bottom: 8, background: 'none', border: 0, color: '#9fb0c4', cursor: 'pointer', padding: 0 }}>
                {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {error && <p role="alert" style={{ color: '#ff8a8a', fontSize: 12, margin: '-6px 0 12px' }}>{error}</p>}
          <button style={primary} type="submit">{isLogin ? 'Login' : 'Sign up'}</button>
        </form>

        <p style={{ textAlign: 'center', fontSize: 11, color: '#7f91a7', margin: '20px 0 14px' }}>OR</p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }} role="group" aria-label="Other sign-in options">
          <button style={social} aria-label="Continue with Google" onClick={() => setStep({ kind: 'mock', provider: 'google', name: '' })}>
            <img src="/logos/google.svg" alt="" width={24} height={24} />
          </button>
          <button style={social} aria-label="Continue with GitHub" onClick={() => setStep({ kind: 'mock', provider: 'github', name: '' })}>
            <img src="/logos/github.svg" alt="" width={26} height={26} />
          </button>
          <button style={social} aria-label="Continue with phone number" onClick={() => { setStep({ kind: 'phone' }); setError(null); }}>
            <Phone size={22} color="#0b3b4a" aria-hidden="true" />
          </button>
        </div>

        {IS_DEV_BUILD && (
          <button onClick={devLogin} style={{ ...primary, background: 'transparent', border: '1px solid #56697f', marginTop: 18, fontSize: 13, height: 36 }}>
            Development login (administrator)
          </button>
        )}

        <p style={{ textAlign: 'center', fontSize: 12, color: '#9fb0c4', margin: '22px 0 0' }}>
          {isLogin ? "Don't have an account? " : 'Already have an account? '}
          <button onClick={() => switchTab(isLogin ? 'signup' : 'login')} style={{ background: 'none', border: 0, color: '#2fb3cc', cursor: 'pointer', fontSize: 12, padding: 0 }}>
            {isLogin ? 'Sign up' : 'Login'}
          </button>
        </p>
      </div>
    </div>
  );
}
