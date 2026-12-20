import { api, type AuditEntry } from '../api';
import { formatDate } from '../format';
import { useLoad } from '../useLoad';

const loadLog = () => api<AuditEntry[]>('GET', '/audit-log');

/** Shows the last 200 admin actions, newest first. */
export function AuditLogPage() {
  const { data: entries, error } = useLoad(loadLog);

  if (error) return <p className="error">{error}</p>;
  if (!entries) return <p className="muted">Loading…</p>;

  return (
    <section>
      <h2>Audit log</h2>
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>Who</th>
            <th>Action</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td>{formatDate(e.createdAt)}</td>
              <td>{e.actor ?? 'system'}</td>
              <td>
                <code>{e.action}</code>
              </td>
              <td className="muted">{e.details ? JSON.stringify(e.details) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
