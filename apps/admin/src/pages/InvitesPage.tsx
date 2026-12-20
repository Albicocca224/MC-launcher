import { useState, type FormEvent } from 'react';
import { api, type Invite } from '../api';
import { formatDate, inviteStatus } from '../format';
import { useLoad } from '../useLoad';

const loadInvites = () => api<Invite[]>('GET', '/invites');

export function InvitesPage() {
  const { data: invites, error, reload } = useLoad(loadInvites);
  const [days, setDays] = useState('7');
  const [note, setNote] = useState('');
  const [created, setCreated] = useState('');
  const [actionError, setActionError] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    try {
      const invite = await api<{ code: string }>('POST', '/invites', {
        expiresInDays: days ? Number(days) : null,
        note: note || null,
      });
      setCreated(invite.code);
      setNote('');
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  async function revoke(invite: Invite) {
    setActionError('');
    try {
      await api('POST', `/invites/${invite.id}/revoke`);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  if (error) return <p className="error">{error}</p>;

  return (
    <section>
      <h2>Invite codes</h2>
      <form className="card inline" onSubmit={create}>
        <label>
          Valid for
          <select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="">Never expires</option>
          </select>
        </label>
        <label className="grow">
          Note (who is it for?)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} />
        </label>
        <button className="primary">Create invite</button>
      </form>
      {created && (
        <p className="notice">
          New invite code: <code className="big">{created}</code>{' '}
          <button onClick={() => navigator.clipboard.writeText(created)}>Copy</button>
        </p>
      )}
      {actionError && <p className="error">{actionError}</p>}
      {!invites ? (
        <p className="muted">Loading…</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Note</th>
              <th>Status</th>
              <th>Created</th>
              <th>Expires</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {invites.map((i) => (
              <tr key={i.id} className={i.usable ? '' : 'dim'}>
                <td>
                  <code>{i.code}</code>
                </td>
                <td>{i.note}</td>
                <td>{inviteStatus(i)}</td>
                <td>{formatDate(i.createdAt)}</td>
                <td>{i.expiresAt ? formatDate(i.expiresAt) : 'Never'}</td>
                <td className="actions">
                  {i.usable && <button onClick={() => revoke(i)}>Revoke</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
