import {CONFIG} from '../game/config.js';
import type {Playfield, RuntimeOptions} from '../game/types.js';
import {hex, movementSecondsForStep} from '../game/utils.js';
import {CircularElement, type CircleOptions} from './circle.js';
import type {Game} from '../game/game.js';
import type {Brick} from './brick.js';
export interface PowerUpOptions extends CircleOptions {
  degree?: number;
  gravity?: number;
  initialSpeedVariation?: number;
}
export class PowerUp extends CircularElement {
  fixedAngleRadians: number;
  colorAnimationTick: number;
  degree: number;
  gravity: number;
  initialSpeedVariation: number;

  constructor(field: Playfield, input: PowerUpOptions = {}, random = Math.random) {
    const fixedAngleRadians = ((input.degree ?? 0) * Math.PI) / 180;
    const options = {
      degree: Math.floor(random() * 360),
      dx: 0,
      dy: CONFIG.powerUp.initialDownwardSpeedPxPerSecond, // Base downward release speed, in pixels per second.
      gravity: CONFIG.powerUp.gravityPxPerSecondSquared, // Downward acceleration, in pixels per second squared.
      initialSpeedVariation: CONFIG.powerUp.releaseVariationPxPerSecond,
      radius: 5,
      ...input,
    };
    super(field, options);
    this.fixedAngleRadians = fixedAngleRadians;
    this.colorAnimationTick = -1;
    this.degree = options.degree;
    this.gravity = options.gravity;
    this.initialSpeedVariation = options.initialSpeedVariation;
  }

  /**
   * Randomizes the initial vertical velocity at brick release.
   *
   * The release difficulty determines the width of the uniform
   * distribution, not its midpoint. The existing movement clock
   * separately scales travel by difficulty.
   */
  initializeReleaseVelocity(difficulty: number, random: () => number) {
    const randomFraction = 2 * random() - 1;
    const velocityOffset = randomFraction * this.initialSpeedVariation * difficulty;
    this.dy += velocityOffset;
  }

  /**
   * Advances the drop under constant downward acceleration.
   *
   * Canvas y increases downward. Velocity is measured in px/s and
   * gravity in px/s², both relative to the scaled movement clock.
   * Using the exact kinematic equations avoids Euler integration error.
   */
  override move(runtimeOptions: RuntimeOptions) {
    const movementSeconds = movementSecondsForStep(runtimeOptions);
    const nextPosition = this.positionAfter(movementSeconds);
    this.x = nextPosition.x;
    this.y = nextPosition.y;
    this.dy += this.gravity * movementSeconds;

    this.checkWallCollision();
  }

  /**
   * Predicts the free-flight position without changing the drop.
   * Wall interactions are handled separately by move().
   */
  positionAfter(movementSeconds: number) {
    return {
      x: this.x + this.dx * movementSeconds,
      y: this.y + this.dy * movementSeconds + 0.5 * this.gravity * movementSeconds ** 2,
    };
  }

  /**
   * Applies the currently selected effect to the game.
   *
   * Fixed-color drops keep their assigned effect. Wildcard drops
   * select an effect from their current animated hue, as before.
   */
  applyEffect(game: Game) {
    const effectAngleDegrees = (this.fixedAngleRadians / Math.PI) * 180 || this.degree || 0;
    const effectIndex = Math.floor(((effectAngleDegrees + 60) / 120) % 3);

    switch (effectIndex) {
      case 0:
        game.scheduleExtraBall();
        break;
      case 1:
        game.lives += 1;
        break;
      default:
        game.paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);
    }
  }

  isPowerUp = true;

  /**
   * Advances the hue and updates the brick and drop colors together.
   * Color conversion is intentionally performed only every fourth tick.
   */
  updateAttachedBrickColor(brick: Brick) {
    this.degree = (this.degree + 1) % 360;
    this.colorAnimationTick = (this.colorAnimationTick + 1) % 4;
    if (this.colorAnimationTick) {
      return;
    }

    // Fixed-color power-ups oscillate around their assigned hue.
    // Wildcard power-ups cycle through the complete color spectrum.
    let hueRadians = (this.degree * Math.PI) / 180;
    if (this.fixedAngleRadians) {
      hueRadians = (Math.cos(hueRadians) * Math.PI) / 4 + this.fixedAngleRadians;
    }

    const red = (255 / 2) * (1 + Math.cos(hueRadians));
    const green = (255 / 2) * (1 + Math.cos(hueRadians + (Math.PI * 4) / 3));
    const blue = (255 / 2) * (1 + Math.cos(hueRadians + (Math.PI * 2) / 3));
    const color = '#' + hex(red) + hex(green) + hex(blue);
    brick.color = color;
    this.color = color;
  }
}
