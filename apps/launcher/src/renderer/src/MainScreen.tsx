import { useEffect, useState } from 'react';
import { launcherConfig } from '../../../launcher.config';
import type { GameStatus, Profile, RamSettings, UpdateStatus } from '../../preload/api';

export function MainScreen({ profile, onLogout }: { profile: Profile; onLogout: () => void }) {
  const [status, setStatus] = useState<GameStatus>({ state: 'idle' });
  const [ram, setRam] = useState<RamSettings | null>(null);
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'none' });

  useEffect(() => window.launcher.onStatus(setStatus), []);
  useEffect(() => window.launcher.onUpdate(setUpdate), []);
  useEffect(() => {
    void window.launcher.getSettings().then(setRam);
  }, []);

  const busy = status.state === 'installing' || status.state === 'running';

  async function play() {
    setStatus({ state: 'installing', message: 'Preparing', fraction: 0 });
    // Errors are also sent through onStatus, so we only need to catch here.
    await window.launcher.play().catch(() => undefined);
  }

  async function changeRam(mb: number) {
    if (!ram) return;
    setRam({ ...ram, ramMb: mb });
    const saved = await window.launcher.setRam(mb);
    setRam((r) => (r ? { ...r, ramMb: saved } : r));
  }

  async function logout() {
    await window.launcher.logout();
    onLogout();
  }

  return (
    <div className="screen main">
      <header className="topbar">
        <strong>{launcherConfig.serverName}</strong>
        <span className="spacer" />
        <span className="muted">
          Logged in as <strong className="text">{profile.username}</strong>
        </span>
        <button onClick={logout} disabled={busy}>
          Log out
        </button>
      </header>

      {update.state === 'ready' && (
        <div className="update-banner">
          Launcher version {update.version} is ready.
          <button
            className="primary"
            onClick={() => window.launcher.installUpdate()}
            disabled={busy}
          >
            Restart to update
          </button>
        </div>
      )}

      <section className="hero">
        <button className="play" onClick={play} disabled={busy}>
          {status.state === 'running'
            ? 'Playing'
            : status.state === 'installing'
              ? 'Updating…'
              : 'Play'}
        </button>
        <div className="status">
          {status.state === 'installing' && (
            <>
              <div className="progress">
                <div style={{ width: `${Math.round(status.fraction * 100)}%` }} />
              </div>
              <span className="muted">{status.message}</span>
            </>
          )}
          {status.state === 'running' && (
            <span className="muted">Have fun! The game is running.</span>
          )}
          {status.state === 'error' && <span className="error">{status.message}</span>}
        </div>
      </section>

      <footer className="bottombar">
        {ram && (
          <label className="ram">
            Memory: <strong className="text">{(ram.ramMb / 1024).toFixed(1)} GB</strong>
            <input
              type="range"
              min={ram.minRamMb}
              max={ram.maxRamMb}
              step={512}
              value={ram.ramMb}
              disabled={busy}
              onChange={(e) => void changeRam(Number(e.target.value))}
            />
          </label>
        )}
        <span className="spacer" />
        <button onClick={() => window.launcher.openGameFolder()}>Open game folder</button>
        <button className="discord" onClick={() => window.launcher.openDiscord()}>
          Discord
        </button>
      </footer>
    </div>
  );
}
