import { useEffect, useRef, useState } from 'react';
import {
  createScene,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  timeOfDay,
  type BallMood,
  type SceneState,
} from './scene';

const FRAME_MS = 100;

const currentTime = () => timeOfDay(new Date().getHours());

export function SceneCanvas({ mood, ballX }: { mood: BallMood; ballX: SceneState['ballX'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(0); // survives a mood change, so the clouds don't jump
  const [time, setTime] = useState(currentTime);

  useEffect(() => {
    const timer = setInterval(() => setTime(currentTime()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const draw = createScene(canvasRef.current!.getContext('2d')!, { time, mood, ballX });
    draw(frameRef.current);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      // Don't take CPU time from the game while the launcher is minimized.
      if (!document.hidden) draw(++frameRef.current);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [time, mood, ballX]);

  return (
    <canvas
      ref={canvasRef}
      className="scene"
      width={SCENE_WIDTH}
      height={SCENE_HEIGHT}
      aria-hidden="true"
    />
  );
}
