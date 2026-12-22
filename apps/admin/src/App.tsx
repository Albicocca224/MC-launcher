import { useEffect, useState } from 'react';
import { api, LOGGED_OUT_EVENT, type AdminUser } from './api';
import { AuditLogPage } from './pages/AuditLogPage';
import { InvitesPage } from './pages/InvitesPage';
import { LoginPage } from './pages/LoginPage';
import { ModpackPage } from './pages/ModpackPage';
import { UsersPage } from './pages/UsersPage';

const TABS = {
  users: 'Users',
  invites: 'Invites',
  modpack: 'Modpack',
  audit: 'Audit log',
} as const;
type Tab = keyof typeof TABS;

export function App() {
  // undefined = still checking, null = not logged in
  const [me, setMe] = useState<AdminUser | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('users');

  // On load, ask the backend whether our session cookie is still valid.
  useEffect(() => {
    api<AdminUser>('GET', '/me')
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  // The session can expire while a page is open: go back to the login page then.
  useEffect(() => {
    const onLoggedOut = () => setMe(null);
    window.addEventListener(LOGGED_OUT_EVENT, onLoggedOut);
    return () => window.removeEventListener(LOGGED_OUT_EVENT, onLoggedOut);
  }, []);

  async function logout() {
    await api('DELETE', '/session');
    setMe(null);
  }

  if (me === undefined) return null;
  if (me === null) return <LoginPage onLogin={setMe} />;

  return (
    <div className="layout">
      <header className="topbar">
        <strong>Server Admin</strong>
        <nav>
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button key={t} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
              {TABS[t]}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <span className="muted">{me.username}</span>
        <button onClick={logout}>Log out</button>
      </header>
      <main className="content">
        {tab === 'users' && <UsersPage me={me} />}
        {tab === 'invites' && <InvitesPage />}
        {tab === 'modpack' && <ModpackPage />}
        {tab === 'audit' && <AuditLogPage />}
      </main>
    </div>
  );
}
