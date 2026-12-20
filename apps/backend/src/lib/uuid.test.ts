import { describe, expect, it } from 'vitest';
import { toDashed, toUnsigned } from './uuid.js';

describe('uuid helpers', () => {
  const dashed = '069a79f4-44e9-4726-a5be-fca90e38aaf5';
  const unsigned = '069a79f444e94726a5befca90e38aaf5';

  it('converts both ways', () => {
    expect(toUnsigned(dashed)).toBe(unsigned);
    expect(toDashed(unsigned)).toBe(dashed);
    expect(toDashed(dashed)).toBe(dashed);
  });

  it('rejects garbage', () => {
    expect(toDashed('not-a-uuid')).toBeNull();
    expect(toDashed('')).toBeNull();
  });
});
