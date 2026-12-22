/**
 * Launcher translations, used by both the main process and the UI.
 *
 * The main process never sends finished sentences to the UI. It sends a LocalizedText (a key
 * plus values), and the UI translates it, so switching language updates everything at once.
 *
 * To add a language: copy en.ts, translate it, then add it to `languages` below.
 */
import { en } from './en';
import { ru } from './ru';

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
export type MessageParams = Record<string, string | number>;

export interface LocalizedText {
  key: MessageKey;
  params?: MessageParams;
}

export const languages = {
  ru: { name: 'Русский', messages: ru },
  en: { name: 'English', messages: en },
} satisfies Record<string, { name: string; messages: Messages }>;

export type Language = keyof typeof languages;
export const LANGUAGES = Object.keys(languages) as Language[];

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/** Picks the first system language we support, e.g. ["de-DE", "ru-RU"] -> "ru". */
export function detectLanguage(systemLanguages: string[]): Language {
  for (const tag of systemLanguages) {
    const code = tag.toLowerCase().split('-')[0];
    if (isLanguage(code)) return code;
  }
  return 'en';
}

export function translate(language: Language, { key, params = {} }: LocalizedText): string {
  const template: string = languages[language].messages[key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
}
