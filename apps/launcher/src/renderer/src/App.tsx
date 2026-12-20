import { useEffect, useState } from 'react';
import type { Profile } from '../../preload/api';
import { LoginScreen } from './LoginScreen';
import { MainScreen } from './MainScreen';

export function App() {
  // undefined = still checking the saved login, null = must log in
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);

  useEffect(() => {
    window.launcher
      .getSession()
      .then(setProfile)
      .catch(() => setProfile(null));
  }, []);

  if (profile === undefined) return <div className="screen center muted">Loading…</div>;
  if (profile === null) return <LoginScreen onLogin={setProfile} />;
  return <MainScreen profile={profile} onLogout={() => setProfile(null)} />;
}
