import {CONFIG} from './config.js';
import type {Game} from './game.js';
import type {GameRenderState} from './render-state.js';

/** Frame scheduling supplied by the browser or a test clock. */
export interface FrameScheduler {
  request(callback: (timestamp: number) => void): number;
  cancel(handle: number): void;
}

/** Runs fixed simulation steps on a display clock and presents completed states. */
export class GameLoop {
  running = false;
  private scheduledFrame: number | null = null;
  private lastTimestamp: number | null = null;
  private accumulator = 0;
  private reportedEnd = false;

  constructor(
    readonly game: Game,
    private readonly scheduler: FrameScheduler,
    private readonly draw: (game: GameRenderState, fraction: number) => void,
    private readonly onEnd: (won: boolean) => void = () => {},
  ) {}

  resume() {
    if (this.running) return;
    if (this.game.result !== null) {
      this.reportResult(this.game.result);
      return;
    }
    this.running = true;
    this.resetClock();
    this.scheduledFrame = this.scheduler.request(this.frame);
  }

  pause() {
    this.stop();
    if (this.game.result === null) this.draw(this.game, 1);
  }

  /** Drops time accumulated before a visibility change or pause. */
  resetClock() {
    this.lastTimestamp = null;
    this.accumulator = 0;
    this.game.clearRenderHistory();
  }

  private stop() {
    this.running = false;
    if (this.scheduledFrame !== null) this.scheduler.cancel(this.scheduledFrame);
    this.scheduledFrame = null;
    this.resetClock();
  }

  private reportResult(won: boolean) {
    if (this.reportedEnd) return;
    this.reportedEnd = true;
    this.onEnd(won);
  }

  private readonly frame = (timestamp: number) => {
    if (!this.running) return;
    this.scheduledFrame = null;
    const step = this.game.runtimeOptions.stepDurationMs;
    if (this.lastTimestamp !== null) {
      const elapsed = Math.max(0, Math.min(
        CONFIG.physics.maxCatchUpMs,
        timestamp - this.lastTimestamp,
      ));
      this.accumulator += elapsed;
      while (this.accumulator + 1e-7 >= step && this.game.result === null) {
        this.game.update();
        this.accumulator = Math.max(0, this.accumulator - step);
      }
    }
    this.lastTimestamp = timestamp;

    if (this.game.result !== null) {
      this.stop();
      this.reportResult(this.game.result);
      this.draw(this.game, 1);
      return;
    }

    // The accumulator is the fraction of the next physics step. Draw
    // between the two completed states, one step behind real time.
    const fraction = Math.max(0, Math.min(1, this.accumulator / step));
    this.draw(this.game, fraction);
    if (this.running) this.scheduledFrame = this.scheduler.request(this.frame);
  };
}
