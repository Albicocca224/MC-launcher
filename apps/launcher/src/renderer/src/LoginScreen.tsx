import { useState, type FormEvent } from 'react';
import { launcherConfig } from '../../../launcher.config';
import type { LocalizedText } from '../../i18n';
import type { Profile } from '../../preload/api';
import { LanguageSwitch, useI18n } from './i18n';
import { SceneCanvas } from './scene/SceneCanvas';

interface Props {
  /** True while the saved login is being checked: the form is not shown yet. */
  checking: boolean;
  onLogin: (p: Profile) => void;
}

export function LoginScreen({ checking, onLogin }: Props) {
  const { t, tText } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<LocalizedText | null>(null);
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(
        registering
          ? await window.launcher.register(username, password, inviteCode)
          : await window.launcher.login(username, password),
      );
    } catch (err) {
      setError(err as LocalizedText);
      setBusy(false);
    }
  }

  const canSubmit = username && password && (!registering || inviteCode);

  return (
    <main className="screen">
      <SceneCanvas mood={busy || checking ? 'catching' : 'idle'} ballX={88} />
      <header className="topbar">
        <span className="spacer" />
        <LanguageSwitch />
      </header>
      <h1 className="logo login-logo">{launcherConfig.serverName}</h1>

      {checking ? (
        <p className="panel login-loading">{t('app.loading')}</p>
      ) : (
        <form className="panel login" onSubmit={submit}>
          <h2>{t(registering ? 'register.title' : 'login.title')}</h2>
          <label>
            <span>
              {t('field.username')}
              {registering && <small>{t('field.usernameHint')}</small>}
            </span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              spellCheck={false}
              autoFocus
            />
          </label>
          <label>
            <span>
              {t('field.password')}
              {registering && <small>{t('field.passwordHint')}</small>}
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={registering ? 'new-password' : 'current-password'}
            />
          </label>
          {registering && (
            <label>
              {t('field.inviteCode')}
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                spellCheck={false}
              />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {tText(error)}
            </p>
          )}
          <button className="button primary" disabled={busy || !canSubmit}>
            {busy ? t('form.busy') : t(registering ? 'register.submit' : 'login.submit')}
          </button>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              setMode(registering ? 'login' : 'register');
              setError(null);
            }}
          >
            {t(registering ? 'register.toLogin' : 'login.toRegister')}
          </button>
        </form>
      )}
    </main>
  );
}
