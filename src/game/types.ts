/** Logical playfield dimensions in pixels. */
export interface Playfield {
  readonly width: number;
  readonly height: number;
}
export interface RuntimeOptions {
  stepDurationMs: number;
  elapsedSimulationMs: number;
  speedMultiplier: number;
  difficulty: number;
}
export interface Position {
  x: number;
  y: number;
}
export interface Aim extends Position {
  dx: number;
  dy: number;
}
export interface PaddlePose extends Position {
  width: number;
}
export interface TimedPosition extends Position {
  time: number;
}
// Only swept balls record a path. Loaded balls retain aim and paddles retain width.
export interface RenderSample extends Position {
  width?: number;
  dx?: number;
  dy?: number;
  path?: TimedPosition[];
  duration?: number;
}
