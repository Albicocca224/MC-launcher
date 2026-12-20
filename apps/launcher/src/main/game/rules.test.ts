import { describe, expect, it } from 'vitest';
import { linux, windows } from './fixtures';
import { resolveArguments, rulesAllow } from './rules';

describe('rulesAllow', () => {
  it('allows when there are no rules', () => {
    expect(rulesAllow(undefined, windows)).toBe(true);
    expect(rulesAllow([], windows)).toBe(true);
  });

  it('matches the operating system', () => {
    const rules = [{ action: 'allow' as const, os: { name: 'windows' } }];
    expect(rulesAllow(rules, windows)).toBe(true);
    expect(rulesAllow(rules, linux)).toBe(false);
  });

  it('lets the last matching rule win', () => {
    const rules = [
      { action: 'allow' as const },
      { action: 'disallow' as const, os: { name: 'linux' } },
    ];
    expect(rulesAllow(rules, windows)).toBe(true);
    expect(rulesAllow(rules, linux)).toBe(false);
  });

  it('treats missing features as false', () => {
    const rules = [{ action: 'allow' as const, features: { is_demo_user: true } }];
    expect(rulesAllow(rules, windows)).toBe(false);
    expect(rulesAllow(rules, { ...windows, features: { is_demo_user: true } })).toBe(true);
  });
});

describe('resolveArguments', () => {
  it('filters by rules and fills in variables', () => {
    const args = resolveArguments(
      [
        '--name',
        '${auth_player_name}',
        { rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-X' },
      ],
      windows,
      { auth_player_name: 'Ash' },
    );
    expect(args).toEqual(['--name', 'Ash']);
  });

  it('leaves unknown variables untouched', () => {
    expect(resolveArguments(['${nope}'], windows, {})).toEqual(['${nope}']);
  });
});
