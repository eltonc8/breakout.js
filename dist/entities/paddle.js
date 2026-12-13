import { CONFIG } from '../game/config.js';
import { RectElement } from './rectangle.js';
import { movementSecondsForStep } from '../game/utils.js';
export class Paddle extends RectElement {
    field;
    ball = null;
    thrust;
    baseWidth;
    extendedUntil;
    mouseTarget = 0;
    constructor(field, input = {}) {
        const options = {
            x: (field.width - 30) * 0.5,
            y: field.height * 0.9,
            color: '#00F',
            dx: 0,
            width: CONFIG.paddle.widthPx,
            height: CONFIG.paddle.heightPx,
            ...input,
        };
        super(options);
        this.field = field;
        this.thrust = 0;
        this.baseWidth = this.width;
        this.extendedUntil = null;
    }
    checkWallCollision() {
        if ((this.dx < 0 && this.x <= 0) || (this.dx > 0 && this.x + this.width >= this.field.width)) {
            this.dx = 0;
        }
    }
    updateLoadedBallPositionAndAim(elapsed) {
        if (!this.ball)
            return;
        this.ball.x = this.x + this.width / 2;
        this.ball.y = this.y - this.ball.radius * 2;
        let rad = (elapsed * Math.PI) / 2000;
        rad = (Math.cos(rad) * Math.PI) / 4;
        this.ball.dx = -Math.sin(rad);
        this.ball.dy = -Math.cos(rad);
    }
    refreshPaddleExtension(elapsed) {
        // Refresh the existing effect rather than stack overlapping timers.
        this.extendedUntil = elapsed + CONFIG.powerUp.paddleExtensionDurationMs;
    }
    updateExtension(runtimeOptions) {
        const extended = this.extendedUntil !== null &&
            runtimeOptions.elapsedSimulationMs + 1e-7 < this.extendedUntil;
        const target = this.baseWidth * (extended ? CONFIG.paddle.extensionWidthMultiplier : 1);
        const delta = target - this.width;
        const change = Math.sign(delta) *
            Math.min(Math.abs(delta), (runtimeOptions.stepDurationMs * CONFIG.paddle.extensionRatePxPerSecond) / 1000);
        this.width += change;
        this.x -= change / 2;
        if (!extended && Math.abs(this.width - this.baseWidth) < 1e-7) {
            this.width = this.baseWidth;
            this.extendedUntil = null;
        }
    }
    steer(direction) {
        this.clearPointerTarget();
        this.thrust = direction;
    }
    stopSteering() {
        this.thrust = 0;
    }
    clearPointerTarget() {
        this.mouseTarget = 0;
    }
    move(runtimeOptions) {
        const movementSeconds = movementSecondsForStep(runtimeOptions);
        this.updateExtension(runtimeOptions);
        this.integratePaddleMotion(runtimeOptions, movementSeconds);
        if (this.ball)
            this.updateLoadedBallPositionAndAim(runtimeOptions.elapsedSimulationMs);
    }
    // Keep the original small integration steps for the position-dependent
    // mouse braking controller. Only paddle motion is subdivided; the more
    // expensive swept ball collision search runs once per physics step.
    integratePaddleMotion(runtimeOptions, movementSeconds) {
        const substeps = Math.max(1, Math.ceil((runtimeOptions.stepDurationMs * CONFIG.physics.paddleIntegrationRateHz) / 1000 - 1e-9));
        const secondsPerSubstep = movementSeconds / substeps;
        for (let step = 0; step < substeps; step++) {
            this.integratePaddleVelocity(secondsPerSubstep);
            this.x += this.dx * secondsPerSubstep;
            this.x = Math.max(0, Math.min(this.field.width - this.width, this.x));
            this.checkWallCollision();
        }
    }
    releaseControls() {
        this.stopSteering();
        this.clearPointerTarget();
    }
    targetPosition(relativeX) {
        this.mouseTarget = Math.max(0.1, relativeX);
    }
    integratePaddleVelocity(movementSeconds) {
        let dragCoefficient = CONFIG.paddle.dragCoefficient;
        if (this.mouseTarget) {
            const delta = this.mouseTarget - (this.x + this.width / 2);
            this.thrust = Math.max(-1, Math.min(1, delta / this.width));
            if (0.0 < this.thrust * this.dx) {
                dragCoefficient = Math.abs((this.dx * this.dx) / (2 * delta));
            }
        }
        this.dx += this.thrust * movementSeconds * CONFIG.paddle.thrustCoefficient;
        this.dx = Math.max(-CONFIG.paddle.maxSpeedPxPerSecond, Math.min(CONFIG.paddle.maxSpeedPxPerSecond, this.dx));
        this.dx =
            (this.dx > 0 ? 1 : -1) *
                Math.max(0, Math.abs(this.dx) - dragCoefficient * movementSeconds);
    }
}
