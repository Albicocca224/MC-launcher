import { MODPACK_FOLDERS } from '@mc/shared';
import { useState, type FormEvent } from 'react';
import { api, uploadModpackFile, type ModpackFile, type ModpackState } from '../api';
import { formatBytes, formatDate } from '../format';
import { useLoad } from '../useLoad';
import { FolderUpload } from './FolderUpload';

const loadModpack = () => api<{ state: ModpackState; files: ModpackFile[] }>('GET', '/modpack');

/**
 * Manage the files every launcher downloads. Files in mods/ are the only mods players get:
 * the launcher deletes any other jar from their mods folder.
 */
export function ModpackPage() {
  const { data, error, reload } = useLoad(loadModpack);
  const [folder, setFolder] = useState('mods');
  const [files, setFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState('');
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!files) return;
    setActionError('');
    setMessage('');
    const target = folder.replace(/^\/+|\/+$/g, '');
    try {
      for (const [i, file] of Array.from(files).entries()) {
        setUploading(`Uploading ${i + 1}/${files.length}: ${file.name}`);
        await uploadModpackFile(`${target}/${file.name}`, file);
      }
      setMessage(`Uploaded ${files.length} file(s). Players get them on their next launch.`);
      setFiles(null);
      (e.target as HTMLFormElement).reset();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setUploading('');
      reload();
    }
  }

  async function remove(file: ModpackFile) {
    if (!window.confirm(`Remove ${file.path} from the modpack?`)) return;
    setActionError('');
    try {
      await api('DELETE', `/modpack/files?path=${encodeURIComponent(file.path)}`);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const total = data.files.reduce((sum, f) => sum + f.size, 0);

  return (
    <section>
      <h2>
        Modpack <span className="muted">version {data.state.version}</span>
      </h2>

      {/* key: re-create the form (with fresh values) whenever the saved state changes */}
      <VersionsForm
        key={data.state.updatedAt}
        state={data.state}
        onSaved={() => {
          setMessage('Versions saved.');
          reload();
        }}
        onError={setActionError}
      />

      <FolderUpload
        current={data.files}
        onDone={(text) => {
          setMessage(text);
          reload();
        }}
        onError={(text) => {
          setMessage('');
          setActionError(text);
        }}
      />

      <form className="card inline" onSubmit={upload}>
        <label>
          Folder
          <input
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            list="folders"
            placeholder="mods"
          />
          <datalist id="folders">
            {MODPACK_FOLDERS.map((name) => (
              <option key={name} value={name} />
            ))}
            <option value="defaults/config" />
          </datalist>
        </label>
        <label className="grow">
          Files (uploading a file with the same name replaces it)
          <input type="file" multiple onChange={(e) => setFiles(e.target.files)} />
        </label>
        <button className="primary" disabled={!files || !!uploading}>
          Upload
        </button>
      </form>

      {uploading && <p className="muted">{uploading}</p>}
      {message && <p className="notice">{message}</p>}
      {actionError && <p className="error">{actionError}</p>}

      <p className="muted">
        {data.files.length} files, {formatBytes(total)} total
      </p>
      <table>
        <thead>
          <tr>
            <th>Path</th>
            <th>Size</th>
            <th>SHA-256</th>
            <th>Updated</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.files.map((f) => (
            <tr key={f.id}>
              <td>
                <code>{f.path}</code>
              </td>
              <td>{formatBytes(f.size)}</td>
              <td className="muted" title={f.sha256}>
                <code>{f.sha256.slice(0, 12)}…</code>
              </td>
              <td>{formatDate(f.updatedAt)}</td>
              <td className="actions">
                <button className="danger" onClick={() => remove(f)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function VersionsForm(props: {
  state: ModpackState;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const [mc, setMc] = useState(props.state.minecraftVersion);
  const [loader, setLoader] = useState(props.state.fabricLoaderVersion);

  async function save(e: FormEvent) {
    e.preventDefault();
    props.onError('');
    try {
      await api('PUT', '/modpack/versions', { minecraftVersion: mc, fabricLoaderVersion: loader });
      props.onSaved();
    } catch (err) {
      props.onError((err as Error).message);
    }
  }

  return (
    <form className="card inline" onSubmit={save}>
      <label>
        Minecraft version
        <input value={mc} onChange={(e) => setMc(e.target.value)} />
      </label>
      <label>
        Fabric loader version
        <input value={loader} onChange={(e) => setLoader(e.target.value)} />
      </label>
      <span className="grow" />
      <button>Save versions</button>
    </form>
  );
}
