import {ctx} from '../browser/canvas.js';
import type {CircularElement} from './circle.js';
import type {PaddlePose} from '../game/types.js';
export interface RectOptions {
  x?: number;
  y?: number;
  dx?: number;
  width?: number;
  height?: number;
  color?: string;
}
export class RectElement {
  x: number;
  y: number;
  dx: number;
  width: number;
  height: number;
  color: string;

  constructor(input: RectOptions = {}) {
    const options = {x: 0, y: 0, dx: 0, width: 60, height: 5, color: '#FFF', ...input};

    this.x = options.x;
    this.y = options.y;
    this.dx = options.dx;
    this.height = options.height;
    this.width = options.width;
    this.color = options.color;
  }

  // The legacy solver measures penetration from the closest point.
  checkCollision(ball: CircularElement) {
    const dx = ball.x - Math.max(this.x, Math.min(ball.x, this.x + this.width));
    const dy = ball.y - Math.max(this.y, Math.min(ball.y, this.y + this.height));
    if (Math.sqrt(dx * dx + dy * dy) >= ball.radius) return false;
    // Preserve the upward impulse when the center lies inside the rectangle.
    ball.collide(dx, dy, this.dx, dx === 0 && dy === 0 ? -10 : 0);
    return true;
  }

  draw(pose: PaddlePose = this) {
    ctx.beginPath();
    ctx.rect(pose.x, pose.y, pose.width, this.height);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.closePath();
  }
}
