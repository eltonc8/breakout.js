import type {GameRenderState, CircleView, PaddleView, RenderSampleView} from '../game/render-state.js';
import type {PaddlePose, Position, RenderSample, TimedPosition} from '../game/types.js';
import {hex} from '../game/utils.js';

/** Draws the game at a fraction between its two most recent simulation states. */
export function drawGame(ctx: CanvasRenderingContext2D, game: GameRenderState, fraction = 1) {
  ctx.clearRect(0, 0, game.field.width, game.field.height);
  for (const brick of game.bricks) drawRectangle(ctx, brick, brick.height, brick.color);

  const paddle = game.paddle;
  const {x, y, width = paddle.width} = interpolatedPose(game, paddle, fraction);
  drawRectangle(ctx, {x, y, width}, paddle.height, paddle.color);
  const loadedBall = paddle.ball;
  if (loadedBall) {
    const aim = interpolatedPose(game, loadedBall, fraction);
    // Derive position from the displayed paddle so a new ball or a
    // changing paddle width keeps the loaded ball centered.
    const center = {x: x + width / 2, y: y - loadedBall.radius * 2};
    drawCircle(ctx, center, loadedBall.radius, loadedBall.color);
    const dx = aim.dx ?? loadedBall.dx;
    const dy = aim.dy ?? loadedBall.dy;
    for (let i = 2; i < 5; i++) {
      const dot = {x: center.x + dx * 15 * i, y: center.y + dy * 15 * i};
      drawCircle(ctx, dot, i, '#00' + hex(360 - 50 * i) + '00');
    }
  }

  for (const object of game.getActiveBallsAndPowerUps()) {
    drawCircle(ctx, interpolatedPose(game, object, fraction), object.radius, object.color);
  }
  drawStats(ctx, game);
  if (game.result !== null) drawResult(ctx, game.result);
}

function drawRectangle(ctx: CanvasRenderingContext2D, pose: PaddlePose, height: number, color: string) {
  ctx.beginPath();
  ctx.rect(pose.x, pose.y, pose.width, height);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.closePath();
}

function drawCircle(ctx: CanvasRenderingContext2D, pose: Position, radius: number, color: string) {
  ctx.beginPath();
  ctx.arc(pose.x, pose.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.closePath();
}

function drawStats(ctx: CanvasRenderingContext2D, game: GameRenderState) {
  ctx.font = '16px Arial';
  ctx.fillStyle = '#FF0';
  ctx.fillText('Score: ' + game.score, 8, 20);
  ctx.fillText('Lives: ' + game.lives, 100, 20);
  if (game.runtimeOptions.speedMultiplier !== 1) {
    const factor = game.runtimeOptions.speedMultiplier.toFixed(2);
    ctx.fillText('Accelerated by: ' + factor + 'x', 225, 20);
  }
}

function drawResult(ctx: CanvasRenderingContext2D, won: boolean) {
  ctx.font = '16px Arial';
  ctx.fillStyle = won ? '#0F0' : '#F00';
  if (won) ctx.fillText('YOU WON!', 260, 300);
  else ctx.fillText('GAME OVER', 250, 300);
}

function interpolatedPose(game: GameRenderState, object: PaddleView | CircleView, fraction: number): RenderSampleView {
  const previous = game.getRenderSample(object);
  if (!previous || fraction === 1) return object;
  if (previous.path && previous.duration !== undefined) {
    return positionAlongPath(previous.path, fraction * previous.duration);
  }
  const blend = (start: number, end: number) => start + (end - start) * fraction;
  const pose: RenderSample = {x: blend(previous.x, object.x), y: blend(previous.y, object.y)};
  if ('width' in object && previous.width !== undefined) {
    pose.width = blend(previous.width, object.width);
  }
  if ('dy' in object && previous.dx !== undefined && previous.dy !== undefined) {
    pose.dx = blend(previous.dx, object.dx);
    pose.dy = blend(previous.dy, object.dy);
  }
  return pose;
}

// Follow the actual swept path so a bounce appears at its contact point.
function positionAlongPath(path: readonly TimedPosition[], time: number): Position {
  for (let i = 1; i < path.length; i++) {
    if (time <= path[i].time) {
      const start = path[i - 1];
      const end = path[i];
      const ratio = end.time === start.time ? 1 : (time - start.time) / (end.time - start.time);
      return {x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio};
    }
  }
  return path[path.length - 1];
}
