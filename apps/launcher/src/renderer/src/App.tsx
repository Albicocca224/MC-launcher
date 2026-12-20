import { launcherConfig } from '../../../launcher.config';

// Placeholder screen. Login, Play button and progress bar arrive in step 4.
export function App() {
  return (
    <main
      style={{
        fontFamily: 'system-ui',
        color: '#e6e6e6',
        background: '#111318',
        height: '100vh',
        display: 'grid',
        placeItems: 'center',
        margin: 0,
      }}
    >
      <h1>{launcherConfig.serverName}</h1>
    </main>
  );
}
