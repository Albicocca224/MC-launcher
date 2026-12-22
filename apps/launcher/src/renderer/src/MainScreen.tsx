import { useEffect, useState } from 'react';
import { launcherConfig } from '../../../launcher.config';
import type { GameStatus, LauncherSettings, Profile, UpdateStatus } from '../../preload/api';
import { LanguageSwitch, useI18n } from './i18n';
import type { BallMood } from './scene/scene';
import { SceneCanvas } from './scene/SceneCanvas';
import { SettingsDialog } from './SettingsDialog';

interface Props {
  profile: Profile;
  initialSettings: LauncherSettings;
  onLogout: () => void;
}

const MOODS: Record<GameStatus['state'], BallMood> = {
  idle: 'idle',
  installing: 'catching',
  running: 'caught',
  error: 'broken',
};

export function MainScreen({ profile, initialSettings, onLogout }: Props) {
  const { t } = useI18n();
  const [status, setStatus] = useState<GameStatus>({ state: 'idle' });
  const [settings, setSettings] = useState(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'none' });

  useEffect(() => window.launcher.onStatus(setStatus), []);
  useEffect(() => window.launcher.onUpdate(setUpdate), []);
  // Memory may have been changed before the player logged out and in again.
  useEffect(() => {
    void window.launcher.getSettings().then(setSettings);
  }, []);

  const busy = status.state === 'installing' || status.state === 'running';

  async function play() {
    setStatus({ state: 'installing', message: { key: 'progress.preparing' }, fraction: 0 });
    // Errors are also sent through onStatus, so we only need to catch here.
    await window.launcher.play().catch(() => undefined);
  }

  async function changeRam(ramMb: number) {
    setSettings((s) => ({ ...s, ramMb }));
    await window.launcher.setRam(ramMb);
  }

  async function logout() {
    await window.launcher.logout();
    onLogout();
  }

  return (
    <main className="screen">
      <SceneCanvas mood={MOODS[status.state]} ballX={160} />

      <header className="topbar">
        <h1 className="logo">{launcherConfig.serverName}</h1>
        <span className="spacer" />
        <div className="trainer">
          <span>
            {t('trainer.label')} <strong>{profile.username}</strong>
          </span>
          <button onClick={logout} disabled={busy}>
            {t('trainer.logout')}
          </button>
        </div>
        <LanguageSwitch />
      </header>

      {update.state === 'ready' && (
        <div className="update" role="status">
          {t('update.ready', { version: update.version })}
          <button
            className="button gold"
            onClick={() => window.launcher.installUpdate()}
            disabled={busy}
          >
            {t('update.install')}
          </button>
        </div>
      )}

      <section className="battle">
        <StatusBox status={status} username={profile.username} />
        <nav className="panel menu">
          <button className="button primary play" onClick={play} disabled={busy}>
            {t(
              status.state === 'running'
                ? 'menu.playing'
                : status.state === 'installing'
                  ? 'menu.updating'
                  : 'menu.play',
            )}
          </button>
          <button className="item" onClick={() => setSettingsOpen(true)}>
            {t('menu.settings')}
          </button>
          <button className="item" onClick={() => window.launcher.openGameFolder()}>
            {t('menu.folder')}
          </button>
          <button className="item" onClick={() => window.launcher.openDiscord()}>
            {t('menu.discord')}
          </button>
        </nav>
      </section>

      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          locked={busy}
          onRamChange={(mb) => void changeRam(mb)}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}

/** The text box at the bottom left, like the one in the battles. */
function StatusBox({ status, username }: { status: GameStatus; username: string }) {
  const { t, tText } = useI18n();
  const percent = status.state === 'installing' ? Math.round(status.fraction * 100) : 0;
  return (
    <div className="dialog" aria-live="polite">
      {status.state === 'idle' && <p>{t('dialog.idle', { name: username })}</p>}
      {status.state === 'running' && <p>{t('dialog.running')}</p>}
      {status.state === 'installing' && (
        <>
          <p>{tText(status.message)}</p>
          <div className="exp">
            <span aria-hidden="true">EXP</span>
            <div
              className="exp-bar"
              role="progressbar"
              aria-label={tText(status.message)}
              aria-valuenow={percent}
            >
              <div style={{ width: `${percent}%` }} />
            </div>
            <span className="exp-value">{percent}%</span>
          </div>
        </>
      )}
      {status.state === 'error' && (
        <>
          <p>{t('dialog.error')}</p>
          <p className="details">{tText(status.message)}</p>
        </>
      )}
    </div>
  );
}
