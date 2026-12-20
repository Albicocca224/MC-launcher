import { useState, type FormEvent } from 'react';
import { launcherConfig } from '../../../launcher.config';
import type { Profile } from '../../preload/api';

export function LoginScreen({ onLogin }: { onLogin: (p: Profile) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(
        mode === 'login'
          ? await window.launcher.login(username, password)
          : await window.launcher.register(username, password, inviteCode),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = username && password && (mode === 'login' || inviteCode);

  return (
    <div className="screen center">
      <form className="card login" onSubmit={submit}>
        <h1>{launcherConfig.serverName}</h1>
        <p className="muted">{mode === 'login' ? 'Log in to play' : 'Create your account'}</p>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === 'register' && (
          <label>
            Invite code
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX"
            />
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy || !canSubmit}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError('');
          }}
        >
          {mode === 'login'
            ? 'Have an invite code? Create an account'
            : 'Already have an account? Log in'}
        </button>
      </form>
    </div>
  );
}
