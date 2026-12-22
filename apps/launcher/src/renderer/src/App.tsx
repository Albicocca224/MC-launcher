import { useEffect, useState } from 'react';
import type { LauncherSettings, Profile } from '../../preload/api';
import { I18nProvider } from './i18n';
import { LoginScreen } from './LoginScreen';
import { MainScreen } from './MainScreen';
import { TitleBar } from './TitleBar';

export function App() {
  const [settings, setSettings] = useState<LauncherSettings | null>(null);
  // undefined = still checking the saved login, null = must log in
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);

  useEffect(() => {
    void window.launcher.getSettings().then(setSettings);
    window.launcher
      .getSession()
      .then(setProfile)
      .catch(() => setProfile(null));
  }, []);

  return (
    <>
      <TitleBar />
      {settings && (
        <I18nProvider initial={settings.language}>
          {profile ? (
            <MainScreen
              profile={profile}
              initialSettings={settings}
              onLogout={() => setProfile(null)}
            />
          ) : (
            <LoginScreen checking={profile === undefined} onLogin={setProfile} />
          )}
        </I18nProvider>
      )}
    </>
  );
}
