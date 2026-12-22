import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  LANGUAGES,
  languages,
  translate,
  type Language,
  type LocalizedText,
  type MessageKey,
  type MessageParams,
} from '../../i18n';

interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
  /** Translates a text sent by the main process (progress or error). */
  tText: (text: LocalizedText) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ initial, children }: { initial: Language; children: ReactNode }) {
  const [language, setLanguage] = useState(initial);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage: (next) => {
        setLanguage(next);
        // If saving fails the choice still works until the launcher closes.
        void window.launcher.setLanguage(next).catch(console.error);
      },
      t: (key, params) => translate(language, { key, params }),
      tText: (text) => translate(language, text),
    }),
    [language],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error('useI18n must be used inside <I18nProvider>');
  return i18n;
}

export function LanguageSwitch() {
  const { language, setLanguage, t } = useI18n();
  return (
    <div className="languages" role="group" aria-label={t('language.label')}>
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          title={languages[code].name}
          aria-label={languages[code].name}
          aria-pressed={code === language}
          onClick={() => setLanguage(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
