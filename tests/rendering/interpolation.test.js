import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisplayGame } from '../harness.js';
import { near } from '../helpers/assertions.js';

test('a display frame between physics updates interpolates without mutating the ball', () => {
  const { createBall, game, frame, drawnCircles } = createDisplayGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.ball = null;
  const ball = createBall({ x: 200, y: 200, dx: 120, dy: 0 });
  game.balls.push(ball);

  // At 120 Hz, the third frame completes a physics step and the fourth
  // frame falls halfway between completed states. No extra physics runs.
  frame(0);
  frame(1000 / 120);
  frame(1000 / 60);
  near(ball.x, 202);
  const elapsed = game.runtimeOptions.elapsedSimulationMs;
  frame(1000 / 40);

  near(drawnCircles[0][0], 201);
  near(ball.x, 202);
  near(game.runtimeOptions.elapsedSimulationMs, elapsed);
});

test('interpolation follows the actual wall bounce rather than the endpoint chord', () => {
  const { createBall, game, draw, drawnCircles } = createDisplayGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.ball = null;
  const ball = createBall({ x: 6, y: 200, dx: -120, dy: 0 });
  game.balls.push(ball);
  game.update();

  // The ball travels one pixel to the wall, then one pixel back. Both
  // endpoints are x=6, but the midpoint must show contact at x=5.
  near(ball.x, 6);
  draw(0.5);
  near(drawnCircles[0][0], 5);
  near(ball.x, 6);
  near(ball.dx, 120);
});

test('the displayed loaded ball stays centered on the interpolated paddle', () => {
  const { game, draw, drawnCircles, drawnRectangles } = createDisplayGame();
  game.steerPaddle(-1);
  game.paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);
  game.update();
  draw(0.5);

  // The last rectangle is the paddle; the first circle is its loaded ball.
  const [x, y, width] = drawnRectangles[drawnRectangles.length - 1];
  near(drawnCircles[0][0], x + width / 2);
  near(drawnCircles[0][1], y - game.paddle.ball.radius * 2);
});

test('pausing and resuming do not replay stale interpolation history', () => {
  const { createBall, game, loop, frame, drawnCircles } = createDisplayGame({ difficulty: 1 });
  game.paddle.ball = null;
  const ball = createBall({ x: 200, y: 200, dx: 120, dy: 0 });
  game.balls.push(ball);
  frame(0);
  frame(25);
  loop.pause();

  // Pause snaps to the latest authoritative state. The resume baseline
  // must not draw the previous step again or advance game time.
  near(drawnCircles[0][0], ball.x);
  const elapsed = game.runtimeOptions.elapsedSimulationMs;
  loop.resume();
  frame(10000);
  near(drawnCircles[0][0], ball.x);
  near(game.runtimeOptions.elapsedSimulationMs, elapsed);
});

test('newly released power-ups appear at their actual spawn location', () => {
  const { Brick, createBall, game, draw, drawnCircles } = createDisplayGame({ difficulty: 1 });
  game.paddle.ball = null;
  const brick = new Brick({ x: 250, y: 100, width: 40, height: 10 });
  game.attachPowerUp(brick, { degree: 120 });
  game.bricks = [brick, new Brick({ x: 30, y: 30 })];
  game.balls.push(createBall({ x: 270, y: 116, dx: 0, dy: -200 }));
  game.update();
  draw(0);

  assert.equal(game.powerUps.length, 1);
  const drop = drawnCircles[drawnCircles.length - 1];
  near(drop[0], 270);
  near(drop[1], 105);
});
