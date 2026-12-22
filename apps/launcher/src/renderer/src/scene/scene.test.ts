import { describe, expect, it } from 'vitest';
import { ballPixel } from './ball';
import { timeOfDay } from './scene';

describe('scene', () => {
  it('follows the local time', () => {
    expect([5, 6, 17, 18, 21, 22].map(timeOfDay)).toEqual([
      'night',
      'day',
      'day',
      'evening',
      'evening',
      'night',
    ]);
  });

  it('draws a ball that is red on top, white below and empty around', () => {
    const [red, , blue] = ballPixel(0, -12, 19, 0, false)!;
    expect(red).toBeGreaterThan(blue);
    const [r, , b] = ballPixel(0, 12, 19, 0, false)!;
    expect(b).toBeGreaterThanOrEqual(r);
    expect(ballPixel(19, 19, 19, 0, false)).toBeNull();
  });
});
