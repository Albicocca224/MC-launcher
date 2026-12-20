import { describe, expect, it } from 'vitest';
import { isValidUsername } from './username.js';

describe('isValidUsername', () => {
  it.each(['Ash', 'Misty_99', 'abcdefghijklmnop'])('accepts %s', (name) => {
    expect(isValidUsername(name)).toBe(true);
  });

  it.each(['ab', 'abcdefghijklmnopq', 'has space', 'émile', 'dash-name', ''])(
    'rejects %j',
    (name) => {
      expect(isValidUsername(name)).toBe(false);
    },
  );
});
