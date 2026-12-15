import { createContext, FormEvent, ReactNode, useContext, useEffect, useState } from 'react';
import { LoaderCircle, LockKeyhole, LogIn } from 'lucide-react';

type AuthValue = { username: string; logout: () => Promise<void> };
const AuthContext = createContext<AuthValue | null>(null);
export const useAuth = () => { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used inside AuthGate.'); return value; };

export function AuthGate({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true); const [configured, setConfigured] = useState(true); const [setupTokenRequired, setSetupTokenRequired] = useState(false); const [username, setUsername] = useState('');
  const [userId, setUserId] = useState(''); const [password, setPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState(''); const [setupToken, setSetupToken] = useState(''); const [error, setError] = useState(''); const [submitting, setSubmitting] = useState(false);
  useEffect(() => { void (async () => { try { const status = await fetch('/api/auth/status').then(response => response.json()); setConfigured(status.configured); setSetupTokenRequired(Boolean(status.setupTokenRequired)); if (status.configured) { const response = await fetch('/api/auth/me'); if (response.ok) setUsername((await response.json()).user.username); } } catch { setError('Could not connect to the application server.'); } finally { setLoading(false); } })(); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!configured && password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setSubmitting(true);
    try {
      if (!configured) { const setup = await fetch('/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: userId, password, setupToken }) }); const body = await setup.json(); if (!setup.ok) throw new Error(body.error); setConfigured(true); }
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: userId, password }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error); setUsername(body.user.username); setPassword(''); setConfirmPassword('');
    } catch (error) { setError(error instanceof Error ? error.message : 'Sign in failed.'); } finally { setSubmitting(false); }
  }
  async function logout() { try { const response = await fetch('/api/auth/logout', { method: 'POST' }); if (!response.ok) throw new Error(); setUsername(''); setPassword(''); } catch { window.alert('Could not sign out. Check your connection and try again.'); } }
  if (loading) return <div className="auth-screen"><div className="auth-loading" role="status"><LoaderCircle className="spin" /><span>Loading secure workspace…</span></div></div>;
  if (!username) return <div className="auth-screen"><main className="auth-card"><div className="auth-brand"><span><img src="/icons/xbook-login-logo-1024.png" alt="Xbook logo" /></span><div><strong>Xbook</strong><p>Secure invoicing workspace</p></div></div><div className="auth-heading"><LockKeyhole size={24} /><h1>{configured ? 'Sign in' : 'Create the owner account'}</h1><p>{configured ? 'Enter your user ID and password to continue.' : 'First-time setup. This creates the owner account for this workspace.'}</p></div><form onSubmit={submit} className="auth-form"><label className="field"><span>User ID</span><input autoFocus required minLength={3} autoComplete="username" value={userId} onChange={event => setUserId(event.target.value)} /></label><label className="field"><span>Password</span><input required minLength={10} type="password" autoComplete={configured ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>{!configured && <label className="field"><span>Confirm password</span><input required minLength={10} type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} /></label>}{!configured && setupTokenRequired && <label className="field"><span>Setup token</span><input required type="password" autoComplete="off" value={setupToken} onChange={event => setSetupToken(event.target.value)} /></label>}{error && <p className="auth-error" role="alert">{error}</p>}<button className="primary-button auth-submit" disabled={submitting}>{submitting ? <LoaderCircle size={17} className="spin" /> : <LogIn size={17} />}{submitting ? 'Please wait…' : configured ? 'Sign in' : 'Create account & sign in'}</button></form></main></div>;
  return <AuthContext.Provider value={{ username, logout }}>{children}</AuthContext.Provider>;
}
