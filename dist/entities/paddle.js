import { CONFIG } from '../game/config.js';
import { RectElement } from './rectangle.js';
import { CircularElement } from './circle.js';
import { hex, movementSecondsForStep } from '../game/utils.js';
import { canvas } from '../browser/canvas.js';
export class Paddle extends RectElement {
    ball = null;
    thrust;
    baseWidth;
    extendedUntil;
    mouseTarget = 0;
    constructor(input = {}) {
        const options = {
            x: (canvas.width - 30) * 0.5,
            y: canvas.height * 0.9,
            color: '#00F',
            dx: 0,
            width: CONFIG.paddle.widthPx,
            height: CONFIG.paddle.heightPx,
            ...input,
        };
        super(options);
        this.thrust = 0;
        this.baseWidth = this.width;
        this.extendedUntil = null;
    }
    checkWallCollision() {
        if ((this.dx < 0 && this.x <= 0) || (this.dx > 0 && this.x + this.width >= canvas.width)) {
            this.dx = 0;
        }
    }
    drawLaunchGuide(pose) {
        if (!this.ball)
            return;
        this.ball.draw(pose);
        for (let i = 2; i < 5; i++) {
            new CircularElement({
                color: '#00' + hex(360 - 50 * i) + '00',
                radius: i,
                x: pose.x + pose.dx * 15 * i,
                y: pose.y + pose.dy * 15 * i,
            }).draw();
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
    draw(pose = this, launchPose = this.ball) {
        super.draw(pose);
        if (launchPose)
            this.drawLaunchGuide(launchPose);
    }
    keyDownCodeHandler(keyCode) {
        // left keyCode === 37; right keyCode === 39
        this.mouseTarget = 0;
        if (keyCode === 37 || keyCode === 39) {
            this.thrust = keyCode - 38;
        }
    }
    keyUpCodeHandler(keyCode) {
        this.thrust = 0;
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
            this.x = Math.max(0, Math.min(canvas.width - this.width, this.x));
            this.checkWallCollision();
        }
    }
    releaseControls() {
        this.thrust = 0;
        this.mouseTarget = 0;
    }
    mouseMoveHandler(relativeX) {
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
