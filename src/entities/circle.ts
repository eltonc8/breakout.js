import {canvas, ctx} from '../browser/canvas.js';
import {CONFIG} from '../game/config.js';
import type {RuntimeOptions, Position} from '../game/types.js';
import {movementSecondsForStep} from '../game/utils.js';

export interface CircleOptions {
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  radius?: number;
  speed?: number;
  color?: string;
}
export class CircularElement {
  x: number;
  y: number;
  dx: number;
  dy: number;
  radius: number;
  speed: number;
  color: string;

  constructor(input: CircleOptions = {}) {
    const options = {
      x: canvas.width / 2,
      y: canvas.height * 0.8,
      dx: 141,
      dy: 141,
      radius: 5,
      color: '#F00',
      ...input,
    };

    this.x = options.x;
    this.y = options.y;
    this.dx = options.dx; //dx, dy are pixels per second
    this.dy = options.dy;
    this.color = options.color;
    this.radius = options.radius;

    this.speed = options.speed || CONFIG.ball.speedPxPerSecond;
  }

  draw(pose: Position = this) {
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.closePath();
  }

  checkWallCollision() {
    if (this.x - this.radius < 0) {
      this.dx = Math.abs(this.dx);
    } else if (this.x + this.radius > canvas.width) {
      this.dx = -Math.abs(this.dx);
    }

    if (this.y - this.radius < 0) {
      this.dy = Math.abs(this.dy);
    }
  }

  // Legacy overlap solver. Push out along the surface normal, then reflect
  // only incoming velocity and apply the moving surface's momentum.
  collide(offsetX: number, offsetY: number, surfaceX: number, surfaceY: number) {
    const distance = Math.sqrt(offsetX * offsetX + offsetY * offsetY);
    const normalX = offsetX / distance || 0;
    const normalY = offsetY / distance || 0;
    this.x += normalX * (this.radius - distance);
    this.y += normalY * (this.radius - distance);
    const projection = normalX * this.dx + normalY * this.dy;
    if (projection > 0) return;
    this.dx -= 2 * normalX * projection;
    this.dy -= 2 * normalY * projection;
    if (surfaceX || surfaceY) {
      this.dx += surfaceX * CONFIG.ball.paddleMomentumTransfer;
      this.dy += surfaceY * CONFIG.ball.paddleMomentumTransfer;
    }
    this.normalizeSpeed();
  }

  move(runtimeOptions: RuntimeOptions) {
    const movementSeconds = movementSecondsForStep(runtimeOptions);
    this.x += this.dx * movementSeconds;
    this.y += this.dy * movementSeconds;
    this.checkWallCollision();
  }

  normalizeSpeed() {
    const magnitude = Math.hypot(this.dx, this.dy);
    if (magnitude === 0) return;
    const factor = this.speed / magnitude;
    this.dx = this.dx * factor;
    this.dy = this.dy * factor;
  }
}
