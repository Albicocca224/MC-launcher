import { useEffect, useRef } from 'react';
import type { LauncherSettings } from '../../preload/api';
import { useI18n } from './i18n';

interface Props {
  settings: LauncherSettings;
  /** Memory can't change while the game is starting or running. */
  locked: boolean;
  onRamChange: (ramMb: number) => void;
  onClose: () => void;
}

export function SettingsDialog({ settings, locked, onRamChange, onClose }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  // showModal() gives us the Escape key and keeps the keyboard focus inside for free.
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="panel settings"
      onCancel={onClose}
      aria-labelledby="settings-title"
    >
      <h2 id="settings-title">{t('settings.title')}</h2>
      <label>
        <span className="row">
          {t('settings.memory')}
          <strong>{t('settings.memoryValue', { gb: (settings.ramMb / 1024).toFixed(1) })}</strong>
        </span>
        <input
          type="range"
          min={settings.minRamMb}
          max={settings.maxRamMb}
          step={512}
          value={settings.ramMb}
          disabled={locked}
          onChange={(e) => onRamChange(Number(e.target.value))}
        />
        <small>{t('settings.memoryHint')}</small>
      </label>
      <div className="row">
        <small>{t('settings.version', { version: settings.version })}</small>
        <button className="button primary" onClick={onClose}>
          {t('settings.close')}
        </button>
      </div>
    </dialog>
  );
}
