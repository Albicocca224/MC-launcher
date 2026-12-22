import { useState } from 'react';
import { api, uploadBlob, type ModpackFile, type PublishResult } from '../api';
import { formatBytes } from '../format';
import {
  isInsidePackFolder,
  makePlan,
  sortFiles,
  type Plan,
  type PlannedFile,
} from '../modpackPlan';

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Uploads a whole prepared modpack folder. Only new and changed files are sent, and players get
 * them all at once as a single new version.
 */
export function FolderUpload(props: {
  current: ModpackFile[];
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [plan, setPlan] = useState<Plan<File> | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState('');

  async function choose(list: FileList | null) {
    setPlan(null);
    setSkipped([]);
    props.onError('');
    if (!list?.length) return;
    try {
      const sorted = sortFiles(
        Array.from(list, (file) => ({ relativePath: file.webkitRelativePath, file })),
      );
      const files: PlannedFile<File>[] = [];
      for (const [i, { path, file }] of sorted.accepted.entries()) {
        setBusy(`Checking ${i + 1}/${sorted.accepted.length}: ${path}`);
        files.push({ path, file, sha256: await sha256(file) });
      }
      // Choosing only e.g. "mods" must not remove everything else by default.
      setReplace(!isInsidePackFolder(list[0]!.webkitRelativePath));
      setPlan(makePlan(files, props.current));
      setSkipped(sorted.skipped);
    } catch (err) {
      props.onError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function publish(plan: Plan<File>) {
    props.onError('');
    try {
      for (const [i, { path, file, sha256 }] of plan.changed.entries()) {
        setBusy(`Uploading ${i + 1}/${plan.changed.length}: ${path}`);
        const stored = await uploadBlob(file);
        if (stored.sha256 !== sha256)
          throw new Error(`${path} changed while uploading. Try again.`);
      }
      setBusy('Publishing…');
      const result = await api<PublishResult>('POST', '/modpack/publish', {
        files: plan.files.map(({ path, sha256 }) => ({ path, sha256 })),
        replace,
      });
      setPlan(null);
      setSkipped([]);
      props.onDone(
        `Published version ${result.version}: ${result.changed} new or changed, ${result.removed} removed.`,
      );
    } catch (err) {
      props.onError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  const removing = replace && plan ? plan.missing.length : 0;
  const uploadSize = plan?.changed.reduce((sum, f) => sum + f.file.size, 0) ?? 0;

  return (
    <div className="card stack">
      <label>
        Upload a whole modpack folder (with mods, config, … inside)
        <input
          type="file"
          webkitdirectory="" // must be a string: React leaves out `true` here
          disabled={!!busy}
          onChange={(e) => void choose(e.target.files)}
        />
      </label>
      {busy && <p className="muted">{busy}</p>}
      {plan && !busy && (
        <>
          <p>
            {plan.files.length} files in the folder. {plan.changed.length} new or changed (
            {formatBytes(uploadSize)} to upload), {removing} to remove.
          </p>
          {skipped.length > 0 && (
            <details className="error">
              <summary>{skipped.length} files will be skipped (wrong folder or file name)</summary>
              <ul>
                {skipped.map((path) => (
                  <li key={path}>{path}</li>
                ))}
              </ul>
            </details>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => setReplace(e.target.checked)}
            />
            Remove modpack files that are not in this folder
          </label>
          {removing > 0 && (
            <details className="muted">
              <summary>{removing} files will be removed</summary>
              <ul>
                {plan.missing.map((path) => (
                  <li key={path}>{path}</li>
                ))}
              </ul>
            </details>
          )}
          <button
            className="primary"
            disabled={plan.files.length === 0 || plan.changed.length + removing === 0}
            onClick={() => void publish(plan)}
          >
            Publish to players
          </button>
        </>
      )}
    </div>
  );
}
