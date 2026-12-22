import { describe, expect, it } from 'vitest';
import { translate } from '../i18n';
import { serverErrorText, toLocalizedText, UserError } from './errors';

describe('serverErrorText', () => {
  // The exact texts from apps/backend. If you change one there, update errors.ts too.
  it.each([
    ['Invalid credentials. Invalid username or password.', 'Неверный ник или пароль.'],
    ['This account is banned.', 'Этот аккаунт заблокирован.'],
    ['This account is banned: griefing', 'Этот аккаунт заблокирован: griefing'],
    ['That username is already taken.', 'Этот ник уже занят.'],
    ['Password must be at least 8 characters.', 'Пароль должен быть не короче 8 символов.'],
    [
      'This invite code is invalid, expired or already used.',
      'Код приглашения неверный, истёк или уже использован.',
    ],
    [
      'Too many attempts. Try again in 1 minute.',
      'Слишком много попыток. Подожди несколько минут и попробуй снова.',
    ],
  ])('translates "%s"', (message, russian) => {
    expect(translate('ru', serverErrorText(400, message))).toBe(russian);
  });

  it('shows unknown messages as they are, and hides server crashes', () => {
    expect(translate('ru', serverErrorText(400, 'Something new.'))).toBe('Something new.');
    expect(serverErrorText(500, 'Something went wrong.').key).toBe('error.serverStatus');
    expect(serverErrorText(502).key).toBe('error.serverStatus');
  });
});

describe('toLocalizedText', () => {
  it('keeps known errors, detects being offline and wraps the rest', () => {
    expect(toLocalizedText(new UserError('error.notLoggedIn')).key).toBe('error.notLoggedIn');
    expect(toLocalizedText(new TypeError('fetch failed')).key).toBe('error.offline');
    expect(toLocalizedText(new Error('disk full'))).toEqual({
      key: 'error.unexpected',
      params: { details: 'disk full' },
    });
  });
});
