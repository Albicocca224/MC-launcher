import { useState } from 'react';
import { api, type AdminUser } from '../api';
import { formatDate } from '../format';
import { useLoad } from '../useLoad';

const loadUsers = () => api<AdminUser[]>('GET', '/users');

export function UsersPage({ me }: { me: AdminUser }) {
  const { data: users, error, reload } = useLoad(loadUsers);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');

  /** Runs an admin action, then refreshes the list. */
  async function run<T>(action: () => Promise<T>, success: string | ((result: T) => string)) {
    setActionError('');
    setMessage('');
    try {
      const result = await action();
      setMessage(typeof success === 'function' ? success(result) : success);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  function ban(user: AdminUser) {
    const reason = window.prompt(`Ban ${user.username}? Optional reason:`, '');
    if (reason === null) return; // cancelled
    void run(() => api('POST', `/users/${user.id}/ban`, { reason }), `${user.username} banned.`);
  }

  function resetPassword(user: AdminUser) {
    if (!window.confirm(`Reset the password of ${user.username}? They will be logged out.`)) return;
    void run(
      () => api<{ password: string }>('POST', `/users/${user.id}/reset-password`),
      // Shown once; the admin passes it to the player (e.g. by Discord DM).
      ({ password }) => `New password for ${user.username}: ${password}`,
    );
  }

  function remove(user: AdminUser) {
    if (!window.confirm(`Delete ${user.username} permanently? This cannot be undone.`)) return;
    void run(() => api('DELETE', `/users/${user.id}`), `${user.username} deleted.`);
  }

  if (error) return <p className="error">{error}</p>;
  if (!users) return <p className="muted">Loading…</p>;

  return (
    <section>
      <h2>Users ({users.length})</h2>
      {message && <p className="notice">{message}</p>}
      {actionError && <p className="error">{actionError}</p>}
      <table>
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
            <th>Status</th>
            <th>Joined</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.role === 'ADMIN' ? 'Admin' : 'Player'}</td>
              <td>
                {u.bannedAt ? (
                  <span className="badge danger" title={u.banReason ?? ''}>
                    Banned{u.banReason ? `: ${u.banReason}` : ''}
                  </span>
                ) : (
                  <span className="badge ok">Active</span>
                )}
              </td>
              <td>{formatDate(u.createdAt)}</td>
              <td className="actions">
                {u.id !== me.id &&
                  (u.bannedAt ? (
                    <button
                      onClick={() =>
                        run(() => api('POST', `/users/${u.id}/unban`), `${u.username} unbanned.`)
                      }
                    >
                      Unban
                    </button>
                  ) : (
                    <button onClick={() => ban(u)}>Ban</button>
                  ))}
                <button onClick={() => resetPassword(u)}>Reset password</button>
                {u.id !== me.id && (
                  <button className="danger" onClick={() => remove(u)}>
                    Delete
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
