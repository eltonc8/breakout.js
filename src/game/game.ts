import {CONFIG} from './config.js';
import {CircularElement} from '../entities/circle.js';
import {Paddle} from '../entities/paddle.js';
import {createBrickField, type Brick} from '../entities/brick.js';
import type {PowerUp, PowerUpOptions} from '../entities/power-up.js';
import {shuffle, movementSecondsForStep} from './utils.js';
import type {Playfield, RuntimeOptions, RenderSample} from './types.js';
import type {GameRenderState, PaddleView, CircleView, RenderSampleView} from './render-state.js';
import {
  advanceBallWithCollisions,
  powerUpTouchesPaddle,
  type PaddleMotion,
} from '../physics/collisions.js';

interface GameOptions {
  lives: number;
  paddle: Paddle;
  bricks: Brick[];
  balls: CircularElement[];
  powerUps: PowerUp[];
  score: number;
  continuousCollisions: boolean;
  physicsHz: number;
  difficulty: number;
  random: () => number;
}
const {physics, game: rules, powerUp} = CONFIG;

// Simulation time is measured in milliseconds; physical velocities
// use pixels per movement second, scaled by difficulty and speed.

/** Advances gameplay in fixed steps when called by its host. */
export class Game implements GameRenderState {
  lives: number;
  paddle: Paddle;
  bricks: Brick[];
  balls: CircularElement[];
  powerUps: PowerUp[];
  score: number;
  continuousCollisions: boolean;
  readonly runtimeOptions: RuntimeOptions;
  private readonly renderHistory = new Map<PaddleView | CircleView, RenderSample>();
  private animationAccumulator = 0;
  result: boolean | null = null;
  pendingLaunch: number | null = null;
  private readonly random: () => number;

  constructor(readonly field: Playfield, options: Partial<GameOptions> = {}) {
    this.random = options.random ?? Math.random;
    this.lives = options.lives ?? rules.initialLives;
    this.paddle = options.paddle ?? new Paddle(field);
    this.bricks = options.bricks ?? createBrickField(field);
    this.balls = options.balls ?? [];
    this.powerUps = options.powerUps ?? [];
    this.score = options.score ?? 0;
    this.continuousCollisions = options.continuousCollisions ?? true;
    const requestedHz = options.physicsHz ?? physics.updateRateHz;
    const physicsHz =
      requestedHz >= 10 && requestedHz <= 1000 && Number.isFinite(requestedHz)
        ? requestedHz
        : physics.updateRateHz;
    this.runtimeOptions = {
      stepDurationMs: 1000 / physicsHz,
      elapsedSimulationMs: 0,
      speedMultiplier: rules.minSpeedMultiplier,
      difficulty: options.difficulty || rules.initialDifficulty,
    };

    this.addPowerUps();
    this.update();
  }

  addPowerUps() {
    this.bricks = shuffle(this.bricks, this.random);
    for (let i = 0; i < this.bricks.length / rules.bricksPerPowerUp; i++) {
      const selectedBrick = this.bricks.pop();
      if (!selectedBrick) break;
      this.attachPowerUp(selectedBrick, {degree: 120 * (i % 4)});
      this.bricks.unshift(selectedBrick);
    }
  }

  attachPowerUp(brick: Brick, options: PowerUpOptions) {
    brick.attachPowerUp(this.field, options, this.random);
  }

  requestLaunch() {
    if (this.paddle.ball) this.launchLoadedBall();
    else this.paddle.clearPointerTarget();
  }

  launchLoadedBall() {
    if (!this.paddle.ball) return;
    this.paddle.ball.normalizeSpeed();
    this.renderHistory.delete(this.paddle.ball);
    this.balls.push(this.paddle.ball);
    this.paddle.ball = null;
    this.pendingLaunch = null;
  }

  prepareBallForLaunch() {
    this.paddle.ball = new CircularElement(this.field);
    this.paddle.updateLoadedBallPositionAndAim(this.runtimeOptions.elapsedSimulationMs);
  }

  scheduleExtraBall() {
    // Repeated pickups keep the existing loaded ball and refresh its deadline.
    if (!this.paddle.ball) this.prepareBallForLaunch();
    this.pendingLaunch =
      this.runtimeOptions.elapsedSimulationMs + powerUp.extraBallLaunchDelayMs;
  }

  finish(won: boolean) {
    this.result = won;
    this.pendingLaunch = null;
    this.clearRenderHistory();
  }

  recordBrickHits(bricks: Brick[]) {
    if (!bricks.length) return;
    for (const brick of bricks) {
      if (brick.powerUp) {
        brick.powerUp.initializeReleaseVelocity(this.runtimeOptions.difficulty, this.random);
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
  resolveCollisionsAndPowerUpEffects(activePowerUps: PowerUp[], caughtPowerUps: Set<PowerUp>) {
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
    this.powerUps = this.powerUps.filter(
      powerUp => powerUp.y <= this.field.height + powerUp.radius,
    );
    if (this.balls.length || this.paddle.ball) {
      const deadBalls = this.balls.filter(ball => ball.y > this.field.height);
      this.removeItemsFrom(deadBalls, this.balls);
    } else if (this.lives) {
      this.runtimeOptions.speedMultiplier = rules.minSpeedMultiplier;
      this.lives--;
      this.prepareBallForLaunch();
    } else {
      return false;
    }

    return true;
  }

  // Store only moving objects. Static bricks and removed objects do not
  // need render history. A new object is drawn at its actual position.
  private captureRenderHistory() {
    this.renderHistory.clear();
    const paddle = this.paddle;
    this.renderHistory.set(paddle, {x: paddle.x, y: paddle.y, width: paddle.width});
    if (paddle.ball) {
      const {x, y, dx, dy} = paddle.ball;
      this.renderHistory.set(paddle.ball, {x, y, dx, dy});
    }
    for (const object of this.getActiveBallsAndPowerUps()) {
      this.renderHistory.set(object, {x: object.x, y: object.y});
    }
  }

  getRenderSample(object: PaddleView | CircleView): RenderSampleView | undefined {
    return this.renderHistory.get(object);
  }

  // Advance by one fixed physics step, independent of display refresh.
  update() {
    if (this.result !== null) return;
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
    if (
      this.pendingLaunch !== null &&
      this.runtimeOptions.elapsedSimulationMs + 1e-7 >= this.pendingLaunch
    ) {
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

  /**
   * Advances active objects with a shared movement budget.
   *
   * Capture the paddle's motion before sweeping the drops and balls.
   * Brick hits may raise difficulty, but that must not change the
   * movement budget already assigned to this step.
   */
  advanceActiveObjects(activePowerUps: PowerUp[]) {
    const movementSeconds = movementSecondsForStep(this.runtimeOptions);
    const paddleMotion = this.advancePaddleAndMeasureMotion(movementSeconds);
    const caughtPowerUps = this.advancePowerUps(activePowerUps, movementSeconds, paddleMotion);
    this.advanceBalls(movementSeconds, paddleMotion);
    return caughtPowerUps;
  }

  // A catch consumes the drop; it does not reflect or transfer momentum.
  advancePowerUps(
    activePowerUps: PowerUp[],
    movementSeconds: number,
    paddleMotion: PaddleMotion | null,
  ) {
    const caughtPowerUps = new Set<PowerUp>();
    for (const powerUp of activePowerUps) {
      if (
        this.continuousCollisions &&
        powerUpTouchesPaddle(powerUp, movementSeconds, paddleMotion)
      ) {
        caughtPowerUps.add(powerUp);
      }
      powerUp.move(this.runtimeOptions);
    }
    return caughtPowerUps;
  }

  advanceBalls(movementSeconds: number, paddleMotion: PaddleMotion | null) {
    for (const ball of this.balls) {
      if (this.continuousCollisions) {
        const hitBricks = advanceBallWithCollisions(
          ball,
          this.bricks,
          this.field.width,
          movementSeconds,
          paddleMotion,
          this.renderHistory.get(ball),
        );
        this.recordBrickHits(hitBricks);
      } else {
        ball.move(this.runtimeOptions);
      }
    }
  }

  // Capture both paddle edges before and after movement. The collision
  // solver interpolates the edges independently so it can also detect a
  // hit as the paddle grows, shrinks, or reaches a wall during the step.
  advancePaddleAndMeasureMotion(movementSeconds: number) {
    const paddle = this.paddle;
    const startLeft = paddle.x;
    const startRight = startLeft + paddle.width;
    paddle.move(this.runtimeOptions);
    if (movementSeconds <= 0) return null;

    return {
      left: startLeft,
      right: startRight,
      top: paddle.y,
      bottom: paddle.y + paddle.height,
      leftSpeed: (paddle.x - startLeft) / movementSeconds,
      rightSpeed: (paddle.x + paddle.width - startRight) / movementSeconds,
    };
  }

  steerPaddle(direction: -1 | 1) {
    this.paddle.steer(direction);
  }

  stopSteeringPaddle() {
    this.paddle.stopSteering();
  }

  targetPaddle(relativeX: number) {
    this.paddle.targetPosition(relativeX);
  }

  removeItemsFrom<T>(items: T[], collection: T[]) {
    for (const item of items) {
      const index = collection.indexOf(item);
      if (index >= 0) {
        collection.splice(index, 1);
      }
    }
  }

  /** Discards interpolation history when the host's display clock resets. */
  clearRenderHistory() {
    this.renderHistory.clear();
  }

  /** Releases held keyboard and pointer controls on focus loss. */
  releasePlayerControls() {
    this.paddle.releaseControls();
  }

  adjustGameSpeedMultiplier(direction: number) {
    const modification = direction * rules.speedMultiplierIncrement;
    this.runtimeOptions.speedMultiplier = this.runtimeOptions.speedMultiplier + modification;
    this.runtimeOptions.speedMultiplier = Math.max(
      rules.minSpeedMultiplier,
      Math.min(rules.maxSpeedMultiplier, this.runtimeOptions.speedMultiplier),
    );
  }

  getActiveBallsAndPowerUps() {
    return this.balls.concat(this.powerUps);
  }
}
