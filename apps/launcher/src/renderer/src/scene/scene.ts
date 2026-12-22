/**
 * The pixel-art meadow behind the UI. It is drawn in code on a 320x190 canvas and scaled up
 * 3x, so there are no image files to manage. The colours follow the player's local time.
 */
import { ballPixel, type Rgb } from './ball';

export const SCENE_WIDTH = 320;
export const SCENE_HEIGHT = 190;

export type TimeOfDay = 'day' | 'evening' | 'night';
export type BallMood = 'idle' | 'catching' | 'caught' | 'broken';

export interface SceneState {
  time: TimeOfDay;
  mood: BallMood;
  /** Centre of the ball, in scene pixels. */
  ballX: number;
}

export function timeOfDay(hour: number): TimeOfDay {
  if (hour >= 22 || hour < 6) return 'night';
  return hour >= 18 ? 'evening' : 'day';
}

interface Palette {
  sky: [string, string, string, string];
  sun: string;
  sunGlow: string;
  cloud: string;
  cloudShade: string;
  farHills: string;
  farHillsShade: string;
  midHills: string;
  midHillsTop: string;
  leaves: [string, string, string];
  trunk: string;
  wall: string;
  wallShade: string;
  roof: string;
  roofShade: string;
  window: string;
  grass: [string, string, string, string];
  platform: string;
  platformEdge: string;
}

const PALETTES: Record<TimeOfDay, Palette> = {
  day: {
    sky: ['#58b4ec', '#86cdf3', '#b4e3f5', '#e2f5ee'],
    sun: '#fff6c2',
    sunGlow: '#d3eef2',
    cloud: '#ffffff',
    cloudShade: '#d5e9f6',
    farHills: '#8cc3d6',
    farHillsShade: '#7ab3cb',
    midHills: '#5fae8d',
    midHillsTop: '#7cc596',
    leaves: ['#5dbb58', '#3f9a50', '#2b7748'],
    trunk: '#7a5238',
    wall: '#fbf3df',
    wallShade: '#dccdb4',
    roof: '#e8554a',
    roofShade: '#b93a45',
    window: '#6fc3e6',
    grass: ['#93d86a', '#74c65c', '#55ac53', '#35874a'],
    platform: '#b5e67e',
    platformEdge: '#62b356',
  },
  evening: {
    sky: ['#4d4a92', '#a75f9f', '#f08a7c', '#ffd08a'],
    sun: '#fff0b0',
    sunGlow: '#ffb27c',
    cloud: '#ffc4a8',
    cloudShade: '#d98a9c',
    farHills: '#9a628f',
    farHillsShade: '#855383',
    midHills: '#5f5a80',
    midHillsTop: '#7f6e88',
    leaves: ['#8d9a55', '#5f7a50', '#3f5a4c'],
    trunk: '#5b3c3c',
    wall: '#f6d5b4',
    wallShade: '#c99e93',
    roof: '#d24a4c',
    roofShade: '#96304a',
    window: '#ffe07a',
    grass: ['#b9bf62', '#8fa858', '#668a50', '#416a4a'],
    platform: '#d3cf78',
    platformEdge: '#7a9450',
  },
  night: {
    sky: ['#141a3e', '#1d2858', '#2c3c76', '#466092'],
    sun: '#f4f3dc',
    sunGlow: '#26356a',
    cloud: '#3c4d86',
    cloudShade: '#304075',
    farHills: '#2b3d70',
    farHillsShade: '#243463',
    midHills: '#214560',
    midHillsTop: '#2c5a6c',
    leaves: ['#2f7060', '#22564f', '#183f42'],
    trunk: '#33283c',
    wall: '#8f93b4',
    wallShade: '#6b6f98',
    roof: '#9c3850',
    roofShade: '#6f2745',
    window: '#ffd769',
    grass: ['#3f8a68', '#30735c', '#235a50', '#174044'],
    platform: '#4f9c70',
    platformEdge: '#2a6656',
  },
};

const HORIZON = 98;
const BALL_RADIUS = 19;
const PLATFORM_Y = 120;

/** Repeatable "random" number from 0 to 1, so the meadow looks the same every time. */
function noise(x: number, y = 0): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// 4x4 ordered dithering: blends two sky colours like old handheld games did.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Ctx = CanvasRenderingContext2D;

function rect(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawSky(ctx: Ctx, p: Palette, time: TimeOfDay) {
  for (let y = 0; y < HORIZON; y++) {
    const position = (y / HORIZON) * (p.sky.length - 1);
    const band = Math.floor(position);
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16;
      rect(ctx, p.sky[position - band > threshold ? band + 1 : band]!, x, y, 1, 1);
    }
  }
  if (time === 'night') {
    for (let i = 0; i < 70; i++) {
      const x = noise(i, 1) * SCENE_WIDTH;
      rect(ctx, i % 5 ? '#8ea2d6' : '#ffffff', x, noise(i, 2) * 70, 1, 1);
    }
  }
  // Square sun and moon: this is still Minecraft.
  const [x, y] = time === 'evening' ? [116, 64] : [204, 26];
  rect(ctx, p.sunGlow, x - 3, y - 3, 24, 24);
  rect(ctx, p.sun, x, y, 18, 18);
  if (time === 'night') {
    rect(ctx, '#cfd0c4', x + 10, y + 3, 5, 5);
    rect(ctx, '#cfd0c4', x + 3, y + 10, 4, 4);
  }
}

function drawHills(ctx: Ctx, p: Palette) {
  for (let x = 0; x < SCENE_WIDTH; x += 4) {
    const height = 24 + 14 * Math.sin(x / 31 + 1) + 9 * Math.sin(x / 13);
    const top = HORIZON - Math.round(height / 4) * 4;
    rect(ctx, p.farHills, x, top, 4, HORIZON - top);
    if (noise(x, 5) > 0.5) rect(ctx, p.farHillsShade, x, top + 8, 4, HORIZON - top - 8);
  }
  for (let x = 0; x < SCENE_WIDTH; x += 8) {
    const height = 12 + 8 * Math.sin(x / 40 + 4) + 4 * Math.sin(x / 17);
    const top = HORIZON - Math.round(height / 4) * 4;
    rect(ctx, p.midHills, x, top, 8, HORIZON - top + 2);
    rect(ctx, p.midHillsTop, x, top, 8, 2);
  }
}

function drawTree(ctx: Ctx, p: Palette, x: number, ground: number, size: number) {
  const block = 4;
  rect(ctx, p.trunk, x - 2, ground - size, 5, size);
  const half = Math.round(size / 2 / block) * block;
  const rows = Math.round(size / block);
  for (let row = 0; row < rows; row++) {
    const inset = row === 0 ? block * 2 : row === 1 || row === rows - 1 ? block : 0;
    for (let bx = -half + inset; bx < half - inset; bx += block) {
      const y = ground - size - half + row * block;
      const light = noise(x + bx, y) * 0.8 + row / rows + (bx / half) * 0.35;
      rect(ctx, p.leaves[light < 0.55 ? 0 : light < 1.05 ? 1 : 2]!, x + bx, y, block, block);
    }
  }
}

/** A little healing house with a red roof on the edge of the meadow. */
function drawHouse(ctx: Ctx, p: Palette, x: number, ground: number) {
  rect(ctx, p.wall, x, ground - 16, 38, 16);
  rect(ctx, p.wallShade, x + 30, ground - 16, 8, 16);
  rect(ctx, p.roof, x - 3, ground - 24, 44, 9);
  rect(ctx, p.roof, x + 1, ground - 28, 36, 4);
  rect(ctx, p.roofShade, x - 3, ground - 17, 44, 2);
  rect(ctx, p.window, x + 4, ground - 11, 7, 5);
  rect(ctx, p.window, x + 27, ground - 11, 7, 5);
  rect(ctx, p.roofShade, x + 15, ground - 12, 8, 12);
  rect(ctx, p.window, x + 16, ground - 11, 6, 11);
  rect(ctx, p.wall, x + 16, ground - 24, 6, 5);
  rect(ctx, p.roofShade, x + 18, ground - 24, 2, 5);
  rect(ctx, p.roofShade, x + 16, ground - 22, 6, 1);
}

function drawMeadow(ctx: Ctx, p: Palette) {
  rect(ctx, p.grass[1], 0, HORIZON, SCENE_WIDTH, SCENE_HEIGHT - HORIZON);
  rect(ctx, p.grass[0], 0, HORIZON, SCENE_WIDTH, 3);
  for (let i = 0; i < 420; i++) {
    const y = HORIZON + 4 + noise(i, 7) * (SCENE_HEIGHT - HORIZON - 6);
    const x = noise(i, 8) * SCENE_WIDTH;
    rect(ctx, p.grass[i % 3 ? 2 : 0]!, x, y, 2 + noise(i, 9) * 4, 1);
  }
}

function drawPlatform(ctx: Ctx, p: Palette, cx: number) {
  const rx = 48;
  const ry = 11;
  // The same ellipse twice: the darker one, slightly lower, becomes the rim.
  for (const [color, offset] of [
    [p.platformEdge, 2],
    [p.platform, 0],
  ] as const) {
    for (let dy = -ry; dy <= ry; dy++) {
      const w = Math.round(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
      rect(ctx, color, cx - w, PLATFORM_Y + offset + dy, w * 2, 1);
    }
  }
}

/** One tuft of tall grass; `sway` bends the tips by a pixel. */
function drawTuft(ctx: Ctx, p: Palette, x: number, y: number, sway: number) {
  rect(ctx, p.grass[3], x - 5, y - 4, 11, 4);
  for (const [dx, height, shade] of [
    [-5, 7, 3],
    [-3, 10, 2],
    [-1, 8, 3],
    [1, 12, 2],
    [3, 8, 3],
    [5, 9, 2],
  ] as const) {
    rect(ctx, p.grass[shade], x + dx, y - height + 3, 2, height - 3);
    rect(ctx, p.grass[shade === 2 ? 1 : 2], x + dx + sway, y - height, 1, 3);
  }
}

/** Tall grass patches on both sides, leaving the middle free for the ball. */
function tufts(ballX: number): { x: number; y: number }[] {
  const list: { x: number; y: number }[] = [];
  for (let row = 0; row < 9; row++) {
    const y = 110 + row * 9;
    for (let x = (row % 2) * 6 - 4; x < SCENE_WIDTH + 6; x += 12) {
      const fromBall = Math.abs(x - ballX);
      const clearing = row < 5 ? 66 - row * 2 + noise(x, row) * 26 : -1;
      if (fromBall > clearing && noise(x, row + 20) > 0.12) list.push({ x, y });
    }
  }
  return list;
}

function drawCloud(ctx: Ctx, p: Palette, x: number, y: number, w: number) {
  rect(ctx, p.cloudShade, x, y + 4, w, 5);
  rect(ctx, p.cloud, x, y + 3, w, 4);
  rect(ctx, p.cloud, x + 6, y, w - 18, 4);
}

function drawShadow(ctx: Ctx, cx: number) {
  ctx.globalAlpha = 0.28;
  rect(ctx, '#1d2140', cx - 15, PLATFORM_Y - 1, 30, 4);
  rect(ctx, '#1d2140', cx - 11, PLATFORM_Y + 3, 22, 1);
  ctx.globalAlpha = 1;
}

function drawBall(ctx: Ctx, cx: number, cy: number, angle: number, lit: boolean) {
  for (let dy = -BALL_RADIUS; dy <= BALL_RADIUS; dy++) {
    for (let dx = -BALL_RADIUS; dx <= BALL_RADIUS; dx++) {
      const color: Rgb | null = ballPixel(dx, dy, BALL_RADIUS, angle, lit);
      if (color) rect(ctx, `rgb(${color.join()})`, cx + dx, cy + dy, 1, 1);
    }
  }
}

function drawStar(ctx: Ctx, x: number, y: number, size: number) {
  rect(ctx, '#ffe27a', x - size, y, size * 2 + 1, 1);
  rect(ctx, '#ffe27a', x, y - size, 1, size * 2 + 1);
  rect(ctx, '#ffffff', x, y, 1, 1);
}

/** Something shy lives in the grass: two eyes that peek out and blink. */
function drawEyes(ctx: Ctx, frame: number, tuft: { x: number; y: number }) {
  const step = frame % 90;
  if (step > 34 || step === 14 || step === 15) return;
  const { x, y } = tuft;
  rect(ctx, '#1d2140', x - 5, y - 11, 11, 1); // a dark round head...
  rect(ctx, '#1d2140', x - 7, y - 10, 15, 8);
  rect(ctx, '#1d2140', x - 6, y - 13, 2, 2); // ...with two little ears
  rect(ctx, '#1d2140', x + 5, y - 13, 2, 2);
  rect(ctx, '#ffffff', x - 4, y - 8, 2, 3);
  rect(ctx, '#ffffff', x + 3, y - 8, 2, 3);
}

/** Tilt of the ball: three wobbles and a pause, like after a throw. */
function wobble(frame: number): number {
  const step = frame % 40;
  if (step >= 30) return 0;
  return Math.sin((step / 10) * Math.PI * 2) * 0.42;
}

/** Draws the parts that never move once, and returns a function that draws one frame. */
export function createScene(ctx: Ctx, { time, mood, ballX }: SceneState) {
  const palette = PALETTES[time];
  const sky = document.createElement('canvas');
  const land = document.createElement('canvas');
  for (const canvas of [sky, land]) {
    canvas.width = SCENE_WIDTH;
    canvas.height = SCENE_HEIGHT;
  }
  drawSky(sky.getContext('2d')!, palette, time);

  const landCtx = land.getContext('2d')!;
  drawHills(landCtx, palette);
  drawMeadow(landCtx, palette);
  for (const [x, size] of [
    [8, 26],
    [34, 20],
    [292, 24],
    [314, 30],
  ] as const) {
    drawTree(landCtx, palette, x, HORIZON + 5, size);
  }
  drawHouse(landCtx, palette, ballX < 120 ? 28 : 62, HORIZON + 5);
  drawPlatform(landCtx, palette, ballX);

  const grass = tufts(ballX);
  // Hide the visitor in the back rows, where the UI never covers it.
  const homes = grass.filter((t) => t.y > 112 && t.y < 130 && t.x > 12 && t.x < 100);

  return (frame: number) => {
    ctx.drawImage(sky, 0, 0);
    for (const [start, y, w, speed] of [
      [40, 24, 54, 0.12],
      [180, 40, 40, 0.08],
      [330, 14, 62, 0.15],
    ] as const) {
      drawCloud(ctx, palette, ((start + frame * speed) % (SCENE_WIDTH + 80)) - 70, y, w);
    }
    ctx.drawImage(land, 0, 0);

    const angle = mood === 'catching' ? wobble(frame) : mood === 'broken' ? 0.5 : 0;
    const cx = ballX + Math.round(angle * 7);
    const cy = PLATFORM_Y - BALL_RADIUS + 1;
    const home = homes[Math.floor(frame / 90) % homes.length];

    drawShadow(ctx, cx);
    drawBall(ctx, cx, cy, angle, mood === 'caught' || (mood === 'catching' && angle !== 0));
    if (mood === 'caught') {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * (0.1 + i * 0.2);
        const distance = 27 + ((frame + i * 3) % 8);
        drawStar(ctx, cx + Math.cos(a) * distance, cy + Math.sin(a) * distance, 1 + (i % 2));
      }
    }

    for (const tuft of grass) {
      const isHome = tuft === home;
      const wind = Math.sin(frame / 7 - tuft.x / 28) > 0.55 ? 1 : 0;
      drawTuft(ctx, palette, tuft.x, tuft.y, isHome && frame % 90 < 40 ? frame % 2 : wind);
      if (isHome) drawEyes(ctx, frame, tuft);
    }

    if (time === 'night') {
      for (let i = 0; i < 14; i++) {
        if (Math.sin(frame / 6 + i * 2) < 0) continue;
        const x = noise(i, 30) * SCENE_WIDTH + Math.sin(frame / 25 + i) * 8;
        const y = 104 + noise(i, 31) * 60 + Math.cos(frame / 19 + i) * 5;
        rect(ctx, '#f7f39a', x, y, 1, 1);
      }
    }
  };
}
