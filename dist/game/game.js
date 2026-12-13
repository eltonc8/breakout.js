import { canvas, ctx } from '../browser/canvas.js';
import { CONFIG } from './config.js';
import { CircularElement } from '../entities/circle.js';
import { Paddle } from '../entities/paddle.js';
import { createBrickField } from '../entities/brick.js';
import { shuffle, movementSecondsForStep } from './utils.js';
import { advanceBallWithCollisions, powerUpTouchesPaddle, } from '../physics/collisions.js';
const { physics, game: rules, powerUp } = CONFIG;
// Simulation time is measured in milliseconds; physical velocities
// use pixels per movement second, scaled by difficulty and speed.
export class Game {
    lives;
    paddle;
    bricks;
    balls;
    powerUps;
    score;
    continuousCollisions;
    runtimeOptions;
    renderHistory = new Map();
    running = false;
    scheduler = null;
    lastTimestamp = null;
    accumulator = 0;
    animationAccumulator = 0;
    result = null;
    pendingLaunch = null;
    onEnd;
    onFrame;
    constructor(options = {}) {
        this.lives = options.lives ?? rules.initialLives;
        this.paddle = options.paddle ?? new Paddle();
        this.bricks = options.bricks ?? createBrickField();
        this.balls = options.balls ?? [];
        this.powerUps = options.powerUps ?? [];
        this.score = options.score ?? 0;
        this.continuousCollisions = options.continuousCollisions ?? true;
        const requestedHz = options.physicsHz ?? physics.updateRateHz;
        const physicsHz = requestedHz >= 10 && requestedHz <= 1000 && Number.isFinite(requestedHz)
            ? requestedHz
            : physics.updateRateHz;
        this.runtimeOptions = {
            stepDurationMs: 1000 / physicsHz,
            elapsedSimulationMs: 0,
            speedMultiplier: rules.minSpeedMultiplier,
            difficulty: options.difficulty || rules.initialDifficulty,
        };
        this.onEnd = options.onEnd || (() => { });
        this.onFrame = this.frame.bind(this);
        this.addPowerUps();
        this.update();
        this.resumeSimulation();
    }
    addPowerUps() {
        this.bricks = shuffle(this.bricks);
        for (let i = 0; i < this.bricks.length / rules.bricksPerPowerUp; i++) {
            const selectedBrick = this.bricks.pop();
            if (!selectedBrick)
                break;
            selectedBrick.addPowerUps({ degree: 120 * (i % 4) });
            this.bricks.unshift(selectedBrick);
        }
    }
    launchLoadedBall() {
        if (!this.paddle.ball)
            return;
        this.paddle.ball.normalizeSpeed();
        this.renderHistory.delete(this.paddle.ball);
        this.balls.push(this.paddle.ball);
        this.paddle.ball = null;
        this.pendingLaunch = null;
    }
    prepareBallForLaunch() {
        this.paddle.ball = new CircularElement();
        this.paddle.updateLoadedBallPositionAndAim(this.runtimeOptions.elapsedSimulationMs);
    }
    scheduleExtraBall() {
        // Repeated pickups keep the existing loaded ball and refresh its deadline.
        if (!this.paddle.ball)
            this.prepareBallForLaunch();
        this.pendingLaunch =
            this.runtimeOptions.elapsedSimulationMs + powerUp.extraBallLaunchDelayMs;
    }
    finish(won) {
        this.result = won;
        this.pendingLaunch = null;
        this.pauseSimulation();
        this.onEnd(won);
    }
    recordBrickHits(bricks) {
        if (!bricks.length)
            return;
        for (const brick of bricks) {
            if (brick.powerUp) {
                brick.powerUp.initializeReleaseVelocity(this.runtimeOptions.difficulty);
                this.powerUps.push(brick.powerUp);
            }
        }
        this.score += bricks.length;
        if (this.runtimeOptions.difficulty < rules.difficultyIncreaseThreshold) {
            this.runtimeOptions.difficulty *= rules.difficultyIncreaseFactor;
        }
        this.removeItemsFrom(bricks, this.bricks);
    }
    /**
     * Resolves legacy ball overlaps, then applies collected drop effects.
     *
     * Preserve the existing gameplay order: ball scoring, scheduled
     * launches and color animation precede collection effects.
     */
    resolveCollisionsAndPowerUpEffects(activePowerUps, caughtPowerUps) {
        if (!this.continuousCollisions) {
            this.resolveDiscreteBallCollisions();
        }
        for (const powerUp of activePowerUps) {
            const caught = this.continuousCollisions
                ? caughtPowerUps.has(powerUp)
                : this.paddle.checkCollision(powerUp);
            if (caught) {
                powerUp.applyEffect(this);
                this.removeItemsFrom([powerUp], this.powerUps);
            }
        }
    }
    // Retain the old overlap-based ball solver as a comparison mode.
    resolveDiscreteBallCollisions() {
        for (const ball of this.balls) {
            this.paddle.checkCollision(ball);
            const hitBricks = this.bricks.filter(brick => brick.checkCollision(ball));
            this.recordBrickHits(hitBricks);
        }
    }
    resolveLostObjectsAndLives() {
        this.powerUps = this.powerUps.filter(powerUp => powerUp.y <= canvas.height + powerUp.radius);
        if (this.balls.length || this.paddle.ball) {
            const deadBalls = this.balls.filter(ball => ball.y > canvas.height);
            this.removeItemsFrom(deadBalls, this.balls);
        }
        else if (this.lives) {
            this.runtimeOptions.speedMultiplier = rules.minSpeedMultiplier;
            this.lives--;
            this.prepareBallForLaunch();
        }
        else {
            return false;
        }
        return true;
    }
    // Store only moving objects. Static bricks and removed objects do not
    // need render history. A new object is drawn at its actual position.
    captureRenderHistory() {
        this.renderHistory.clear();
        const paddle = this.paddle;
        this.renderHistory.set(paddle, { x: paddle.x, y: paddle.y, width: paddle.width });
        if (paddle.ball) {
            const { x, y, dx, dy } = paddle.ball;
            this.renderHistory.set(paddle.ball, { x, y, dx, dy });
        }
        for (const object of this.getActiveBallsAndPowerUps()) {
            this.renderHistory.set(object, { x: object.x, y: object.y });
        }
    }
    // Interpolate only presentation coordinates, never the physical state.
    interpolatedPose(object, fraction) {
        const previous = this.renderHistory.get(object);
        if (!previous || fraction === 1)
            return object;
        if (previous.path && previous.duration !== undefined) {
            return this.positionAlongPath(previous.path, fraction * previous.duration);
        }
        const blend = (start, end) => start + (end - start) * fraction;
        const pose = { x: blend(previous.x, object.x), y: blend(previous.y, object.y) };
        if ('width' in object && previous.width !== undefined)
            pose.width = blend(previous.width, object.width);
        if ('dy' in object && previous.dx !== undefined && previous.dy !== undefined) {
            pose.dx = blend(previous.dx, object.dx);
            pose.dy = blend(previous.dy, object.dy);
        }
        return pose;
    }
    // Use the segment containing the display time to preserve intermediate bounces.
    positionAlongPath(path, time) {
        for (let i = 1; i < path.length; i++) {
            if (time <= path[i].time) {
                const start = path[i - 1], end = path[i];
                const ratio = end.time === start.time ? 1 : (time - start.time) / (end.time - start.time);
                return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio };
            }
        }
        return path[path.length - 1];
    }
    draw(fraction = 1) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (const brick of this.bricks)
            brick.draw();
        const paddle = this.paddle;
        const { x, y, width = paddle.width } = this.interpolatedPose(paddle, fraction);
        const paddlePose = { x, y, width };
        // Derive the loaded ball's position from the displayed paddle so it
        // stays attached even when a new ball appears or the paddle grows.
        const loadedBall = paddle.ball;
        const aim = loadedBall && this.interpolatedPose(loadedBall, fraction);
        const launchPose = loadedBall && aim
            ? {
                dx: aim.dx ?? loadedBall.dx,
                dy: aim.dy ?? loadedBall.dy,
                x: paddlePose.x + paddlePose.width / 2,
                y: paddlePose.y - loadedBall.radius * 2,
            }
            : null;
        paddle.draw(paddlePose, launchPose);
        for (const object of this.getActiveBallsAndPowerUps()) {
            object.draw(this.interpolatedPose(object, fraction));
        }
        this.drawStats();
        if (this.result !== null)
            this.gameEnd(this.result);
    }
    drawStats() {
        ctx.font = '16px Arial';
        ctx.fillStyle = '#FF0';
        ctx.fillText('Score: ' + this.score, 8, 20);
        ctx.fillText('Lives: ' + this.lives, 100, 20);
        if (this.runtimeOptions.speedMultiplier !== 1) {
            const factor = this.runtimeOptions.speedMultiplier.toFixed(2);
            ctx.fillText('Accelerated by: ' + factor + 'x', 225, 20);
        }
    }
    // Advance by one fixed physics step, independent of display refresh.
    update() {
        if (this.result !== null)
            return;
        if (!this.bricks.length) {
            this.finish(true);
            return;
        }
        if (!this.resolveLostObjectsAndLives()) {
            this.finish(false);
            return;
        }
        this.captureRenderHistory();
        this.runtimeOptions.elapsedSimulationMs += this.runtimeOptions.stepDurationMs;
        // Snapshot the active drops. Bricks broken this step release power-ups
        // that start falling and can be collected on the next step.
        const activePowerUps = this.powerUps.slice();
        const caughtPowerUps = this.advanceActiveObjects(activePowerUps);
        this.updateScheduledBallLaunch();
        this.advanceColorAnimation();
        this.resolveCollisionsAndPowerUpEffects(activePowerUps, caughtPowerUps);
    }
    updateScheduledBallLaunch() {
        if (this.pendingLaunch !== null &&
            this.runtimeOptions.elapsedSimulationMs + 1e-7 >= this.pendingLaunch) {
            this.launchLoadedBall();
        }
    }
    // Color animation follows active game time, not movement time.
    advanceColorAnimation() {
        this.animationAccumulator += this.runtimeOptions.stepDurationMs;
        while (this.animationAccumulator + 1e-7 >= 1000 / physics.colorAnimationRateHz) {
            this.animationAccumulator -= 1000 / physics.colorAnimationRateHz;
            this.bricks.forEach(brick => brick.animate());
        }
    }
    frame(timestamp) {
        if (!this.running)
            return;
        this.scheduler = null;
        if (this.lastTimestamp === null) {
            this.lastTimestamp = timestamp;
        }
        else {
            // Bound catch-up to 100 ms after a stall.
            const elapsed = Math.max(0, Math.min(physics.maxCatchUpMs, timestamp - this.lastTimestamp));
            this.lastTimestamp = timestamp;
            this.accumulator += elapsed;
            const step = this.runtimeOptions.stepDurationMs;
            while (this.accumulator + 1e-7 >= step && this.result === null) {
                this.update();
                this.accumulator = Math.max(0, this.accumulator - step);
            }
        }
        // The accumulator is the fraction of the next physics step. Render
        // between the two completed states, one step behind real time.
        const fraction = this.result !== null
            ? 1
            : Math.max(0, Math.min(1, this.accumulator / this.runtimeOptions.stepDurationMs));
        this.draw(fraction);
        if (this.running)
            this.scheduler = requestAnimationFrame(this.onFrame);
    }
    gameEnd(won) {
        ctx.font = '16px Arial';
        ctx.fillStyle = won ? '#0F0' : '#F00';
        if (won) {
            ctx.fillText('YOU WON!', 260, 300);
        }
        else {
            ctx.fillText('GAME OVER', 250, 300);
        }
    }
    keyDownCodeHandler(keyCode) {
        if (keyCode === 68 || keyCode === 70) {
            //D or F
            this.adjustGameSpeedMultiplier(keyCode - 69);
        }
        else if (keyCode === 32 && this.paddle.ball) {
            this.launchLoadedBall();
        }
        else {
            this.paddle.keyDownCodeHandler(keyCode);
        }
    }
    keyUpCodeHandler(keyCode) {
        this.paddle.keyUpCodeHandler(keyCode);
    }
    /**
     * Advances active objects with a shared movement budget.
     *
     * Capture the paddle's motion before sweeping the drops and balls.
     * Brick hits may raise difficulty, but that must not change the
     * movement budget already assigned to this step.
     */
    advanceActiveObjects(activePowerUps) {
        const movementSeconds = movementSecondsForStep(this.runtimeOptions);
        const paddleMotion = this.advancePaddleAndMeasureMotion(movementSeconds);
        const caughtPowerUps = this.advancePowerUps(activePowerUps, movementSeconds, paddleMotion);
        this.advanceBalls(movementSeconds, paddleMotion);
        return caughtPowerUps;
    }
    // A catch consumes the drop; it does not reflect or transfer momentum.
    advancePowerUps(activePowerUps, movementSeconds, paddleMotion) {
        const caughtPowerUps = new Set();
        for (const powerUp of activePowerUps) {
            if (this.continuousCollisions &&
                powerUpTouchesPaddle(powerUp, movementSeconds, paddleMotion)) {
                caughtPowerUps.add(powerUp);
            }
            powerUp.move(this.runtimeOptions);
        }
        return caughtPowerUps;
    }
    advanceBalls(movementSeconds, paddleMotion) {
        for (const ball of this.balls) {
            if (this.continuousCollisions) {
                const hitBricks = advanceBallWithCollisions(ball, this.bricks, canvas.width, movementSeconds, paddleMotion, this.renderHistory.get(ball));
                this.recordBrickHits(hitBricks);
            }
            else {
                ball.move(this.runtimeOptions);
            }
        }
    }
    // Capture both paddle edges before and after movement. The collision
    // solver interpolates the edges independently so it can also detect a
    // hit as the paddle grows, shrinks, or reaches a wall during the step.
    advancePaddleAndMeasureMotion(movementSeconds) {
        const paddle = this.paddle;
        const startLeft = paddle.x;
        const startRight = startLeft + paddle.width;
        paddle.move(this.runtimeOptions);
        if (movementSeconds <= 0)
            return null;
        return {
            left: startLeft,
            right: startRight,
            top: paddle.y,
            bottom: paddle.y + paddle.height,
            leftSpeed: (paddle.x - startLeft) / movementSeconds,
            rightSpeed: (paddle.x + paddle.width - startRight) / movementSeconds,
        };
    }
    mouseMoveHandler(relativeX) {
        this.paddle.mouseMoveHandler(relativeX);
    }
    removeItemsFrom(items, collection) {
        for (const item of items) {
            const index = collection.indexOf(item);
            if (index >= 0) {
                collection.splice(index, 1);
            }
        }
    }
    /** Discards stale display time and interpolation history. */
    resetSimulationClock() {
        this.lastTimestamp = null;
        this.accumulator = 0;
        this.renderHistory.clear();
    }
    /** Releases held keyboard and pointer controls on focus loss. */
    releasePlayerControls() {
        this.paddle.releaseControls();
    }
    resumeSimulation() {
        if (this.running || this.result !== null)
            return;
        this.running = true;
        this.resetSimulationClock();
        this.scheduler = requestAnimationFrame(this.onFrame);
    }
    pauseSimulation() {
        this.running = false;
        if (this.scheduler !== null)
            cancelAnimationFrame(this.scheduler);
        this.scheduler = null;
        this.resetSimulationClock();
        if (this.result === null)
            this.draw(); // Freeze at the authoritative state when paused.
    }
    adjustGameSpeedMultiplier(direction) {
        const modification = direction * rules.speedMultiplierIncrement;
        this.runtimeOptions.speedMultiplier = this.runtimeOptions.speedMultiplier + modification;
        this.runtimeOptions.speedMultiplier = Math.max(rules.minSpeedMultiplier, Math.min(rules.maxSpeedMultiplier, this.runtimeOptions.speedMultiplier));
    }
    getActiveBallsAndPowerUps() {
        return this.balls.concat(this.powerUps);
    }
}
