import { CONFIG } from './config.js';
/** Runs fixed simulation steps on a display clock and presents completed states. */
export class GameLoop {
    game;
    scheduler;
    draw;
    onEnd;
    running = false;
    scheduledFrame = null;
    lastTimestamp = null;
    accumulator = 0;
    reportedEnd = false;
    constructor(game, scheduler, draw, onEnd = () => { }) {
        this.game = game;
        this.scheduler = scheduler;
        this.draw = draw;
        this.onEnd = onEnd;
    }
    resume() {
        if (this.running)
            return;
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
        if (this.game.result === null)
            this.draw(this.game, 1);
    }
    /** Drops time accumulated before a visibility change or pause. */
    resetClock() {
        this.lastTimestamp = null;
        this.accumulator = 0;
        this.game.clearRenderHistory();
    }
    stop() {
        this.running = false;
        if (this.scheduledFrame !== null)
            this.scheduler.cancel(this.scheduledFrame);
        this.scheduledFrame = null;
        this.resetClock();
    }
    reportResult(won) {
        if (this.reportedEnd)
            return;
        this.reportedEnd = true;
        this.onEnd(won);
    }
    frame = (timestamp) => {
        if (!this.running)
            return;
        this.scheduledFrame = null;
        const step = this.game.runtimeOptions.stepDurationMs;
        if (this.lastTimestamp !== null) {
            const elapsed = Math.max(0, Math.min(CONFIG.physics.maxCatchUpMs, timestamp - this.lastTimestamp));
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
        if (this.running)
            this.scheduledFrame = this.scheduler.request(this.frame);
    };
}
