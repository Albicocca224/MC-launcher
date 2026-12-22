import { describe, expect, it } from 'vitest';
import { detectLanguage, languages, translate, type MessageKey } from './index';

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('translations', () => {
  it('use the same {placeholders} in every language', () => {
    const { en } = languages;
    for (const { messages } of Object.values(languages)) {
      for (const key of Object.keys(en.messages) as MessageKey[]) {
        expect(placeholders(messages[key]), key).toEqual(placeholders(en.messages[key]));
      }
    }
  });

  it('fill in the values', () => {
    const text = { key: 'progress.updatingModpack', params: { done: 0, total: 30 } } as const;
    expect(translate('en', text)).toBe('Updating modpack (0/30)');
    expect(translate('ru', text)).toBe('Обновляем сборку (0/30)');
  });
});

describe('detectLanguage', () => {
  it('picks the first supported system language, or English', () => {
    expect(detectLanguage(['ru-RU', 'en-US'])).toBe('ru');
    expect(detectLanguage(['de-DE', 'ru'])).toBe('ru');
    expect(detectLanguage(['de-DE'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});
