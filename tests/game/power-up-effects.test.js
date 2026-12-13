import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { simulateDuration } from '../helpers/fixtures.js';
import { near } from '../helpers/assertions.js';

test('catching a green power-up adds a life', async () => {
  const { PowerUp, game } = await createGame();
  const paddle = game.paddle;
  const initialLives = game.lives;

  // Drop a green power-up immediately above the paddle so it will be caught.
  game.powerUps.push(new PowerUp({
    degree: 120,
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 5.1
  }));
  game.update();

  // Collecting it grants one life and removes the consumed item from play.
  assert.equal(game.lives, initialLives + 1);
  assert.equal(game.powerUps.length, 0);
});

test('missed power-ups are removed', async () => {
  const { PowerUp, game } = await createGame();

  // A missed power-up has fallen entirely below the visible game area.
  game.powerUps.push(new PowerUp({ y: 500 }));
  game.update();

  // It should no longer occupy the active power-up collection.
  assert.equal(game.powerUps.length, 0);
});

test('extra ball launches after two seconds of active simulation', async () => {
  const { game, advance, frame } = await createGame();
  game.scheduleExtraBall();
  const loadedBall = game.paddle.ball;

  // After one second, the automatic launch should still be pending.
  advance(1000);
  assert.equal(game.paddle.ball, loadedBall);

  // Pause for several seconds of wall-clock time. No game time should pass.
  const elapsedBeforePause = game.runtimeOptions.elapsedSimulationMs;
  game.pauseSimulation();
  frame(9000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforePause);

  // Resume and simulate the remaining second to reach the launch deadline.
  game.resumeSimulation();
  advance(1000, 60, 10000);
  assert.ok(game.balls.includes(loadedBall));
  assert.equal(game.pendingLaunch, null);
});

test('manual launch cancels pending automatic launch', async () => {
  const { game } = await createGame();
  game.scheduleExtraBall();

  // The player launches manually before the automatic deadline arrives.
  game.launchLoadedBall();

  // The old deadline must not accidentally launch a different ball later.
  assert.equal(game.pendingLaunch, null);
  assert.equal(game.balls.length, 1);
});

test('blue power-up doubles paddle width, refreshes and expires', async () => {
  const { PowerUp, game } = await createGame();
  const paddle = game.paddle;
  const originalWidth = paddle.width;

  // Catch a blue power-up and give the paddle time to grow gradually.
  game.powerUps.push(new PowerUp({
    degree: 240,
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 5.1
  }));
  game.update();
  assert.ok(paddle.extendedUntil !== null);

  simulateDuration(game, 10000 / 3);
  near(paddle.width, 2 * originalWidth);

  // Collect another extension. It should refresh the duration, not stack
  // another width multiplier on top of the already extended paddle.
  paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);
  const deadline = paddle.extendedUntil;

  // Stop one full step before expiration, without floating-point rounding
  // accidentally advancing across the deadline.
  simulateDuration(game, 60000 - game.runtimeOptions.stepDurationMs);
  assert.ok(game.runtimeOptions.elapsedSimulationMs < deadline);
  near(paddle.width, 2 * originalWidth);

  // Advance past expiration and allow the paddle to shrink to its base width.
  simulateDuration(game, 10000 / 3);
  near(paddle.width, originalWidth);
});
