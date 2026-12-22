/** Pixel-art Poké Ball, drawn in code so it can tilt without blurring. */

export type Rgb = readonly [number, number, number];

const INK: Rgb = [29, 33, 64];
const RED: Rgb[] = [
  [255, 122, 104],
  [231, 62, 58],
  [172, 34, 58],
];
const WHITE: Rgb[] = [
  [255, 255, 255],
  [226, 230, 240],
  [160, 170, 200],
];
const LIT: Rgb = [255, 214, 90];

/**
 * Colour of one pixel of the ball, or null outside of it.
 * (dx, dy) is the offset from the centre, `angle` the tilt in radians.
 */
export function ballPixel(
  dx: number,
  dy: number,
  radius: number,
  angle: number,
  lit: boolean,
): Rgb | null {
  const distance = Math.hypot(dx, dy);
  if (distance > radius + 0.4) return null; // +0.4 avoids single pixels sticking out
  if (distance > radius - 1.2) return INK;

  // Turn the pattern (band and button), but keep the light coming from the top left.
  const x = dx * Math.cos(angle) + dy * Math.sin(angle);
  const y = -dx * Math.sin(angle) + dy * Math.cos(angle);
  const button = Math.hypot(x, y);
  if (button < radius * 0.17) return lit ? LIT : WHITE[0]!;
  if (button < radius * 0.25) return lit ? WHITE[0]! : WHITE[2]!;
  if (button < radius * 0.38) return INK;
  if (Math.abs(y) < radius * 0.11) return INK;

  const light = Math.hypot(dx + radius * 0.35, dy + radius * 0.4) / radius;
  const shade = light < 0.3 ? 0 : light < 1.02 ? 1 : 2;
  return (y < 0 ? RED : WHITE)[shade]!;
}
