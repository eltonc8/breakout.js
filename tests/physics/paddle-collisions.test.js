import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { near } from '../helpers/assertions.js';

test('paddle reflects a descending ball upward', async () => {
  const { CircularElement, game } = await createGame();
  const paddle = game.paddle;
  paddle.ball = null;

  // Send a ball straight toward the middle of a stationary paddle.
  const ball = new CircularElement({
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 5.1,
    dx: 0,
    dy: 200
  });
  game.balls.push(ball);
  game.update();

  // The paddle saves the ball by sending it back toward the bricks.
  assert.ok(ball.dy < 0);
});

test('the moving paddle intercepts a fast ball between step endpoints', async () => {
  const { CircularElement, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  const paddle = game.paddle;
  paddle.x = 200;
  paddle.move = () => { paddle.x += 30; };

  // Initially the ball is outside the paddle's horizontal span. By the
  // time it reaches y=355, the right edge has moved under it. Without a
  // bounce the ball would end at y=380, already below the entire paddle.
  const ball = new CircularElement({ x: 265, y: 340, dx: 0, dy: 2400, speed: 2400 });
  game.balls.push(ball);
  game.update();

  assert.equal(paddle.x, 230);
  assert.ok(ball.y < 355, 'The ball uses the remaining time to travel upward');
  assert.ok(ball.dy < 0);
  assert.ok(ball.dx > 0, 'The moving paddle adds rightward momentum');
  near(Math.hypot(ball.dx, ball.dy), ball.speed);
});

test('the moving paddle can clear the trajectory before the ball arrives', async () => {
  const { CircularElement, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };

  // The ball is inside the paddle's original horizontal span, but the
  // paddle slides clear before the ball reaches the top-left corner.
  const ball = new CircularElement({ x: 203, y: 340, dx: 0, dy: 2400, speed: 2400 });
  game.balls.push(ball);
  game.update();

  near(ball.x, 203);
  near(ball.y, 380);
  near(ball.dy, 2400);
});

test('an extending paddle can catch a ball with its growing edge', async () => {
  const { CircularElement, game } = await createGame();
  const paddle = game.paddle;
  const right = paddle.x + paddle.width;
  paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);

  // The stationary ball initially clears the edge by 0.03 pixels.
  // Extension advances the right edge even though the center stays put.
  const ball = new CircularElement({
    x: right + 5.03, y: paddle.y + paddle.height / 2, dx: 0, dy: 0
  });
  game.balls.push(ball);
  game.update();

  assert.ok(paddle.x + paddle.width > right);
  assert.ok(ball.dx > 0);
  near(ball.dy, 0);
  assert.ok(ball.x - ball.radius > paddle.x + paddle.width);
});

test('a paddle hit and a subsequent brick hit can share one step', async () => {
  const { Brick, CircularElement, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  const x = game.paddle.x + game.paddle.width / 2;
  const brick = new Brick({ x: x - 10, y: 310, width: 20, height: 10 });
  game.bricks = [brick, new Brick({ x: 30, y: 30 })];
  const ball = new CircularElement({ x, y: 345, dx: 0, dy: 3600, speed: 3600 });
  game.balls.push(ball);

  // The descending ball covers 60 pixels. It travels 10 down to
  // the paddle, 30 up to the brick, then 20 down after the second hit.
  game.update();

  near(ball.y, 345);
  near(ball.dy, 3600);
  assert.equal(game.bricks.includes(brick), false);
  assert.equal(game.score, 1);
});
