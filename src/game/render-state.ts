import type {Aim, PaddlePose, Playfield, RenderSample, TimedPosition} from './types.js';

export interface CircleView extends Readonly<Aim> {
  readonly radius: number;
  readonly color: string;
}

export interface RectangleView extends Readonly<PaddlePose> {
  readonly height: number;
  readonly color: string;
}

export interface PaddleView extends RectangleView {
  readonly ball: CircleView | null;
}

export type RenderSampleView = Readonly<Omit<RenderSample, 'path'>> & {
  readonly path?: readonly Readonly<TimedPosition>[];
};

/** The simulation data available to a renderer. */
export interface GameRenderState {
  readonly field: Playfield;
  readonly bricks: readonly RectangleView[];
  readonly paddle: PaddleView;
  readonly score: number;
  readonly lives: number;
  readonly runtimeOptions: {readonly speedMultiplier: number};
  readonly result: boolean | null;

  getActiveBallsAndPowerUps(): readonly CircleView[];
  getRenderSample(object: PaddleView | CircleView): RenderSampleView | undefined;
}
