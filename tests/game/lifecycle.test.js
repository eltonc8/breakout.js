import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { KEY, CANVAS_HEIGHT } from '../helpers/fixtures.js';
import { near } from '../helpers/assertions.js';

test('new game creates a full field and a loaded ball', async () => {
  const { game } = await createGame();

  // A fresh game presents a complete level and no accumulated score.
  assert.equal(game.bricks.length, 72);
  assert.equal(game.score, 0);
  assert.ok(game.bricks.some(brick => brick.powerUp), 'Some bricks contain power-ups');

  // The first ball is ready to launch but is not yet in free motion.
  assert.ok(game.paddle.ball);
  assert.equal(game.balls.length, 0);
});

test('launch releases one ball at the configured speed', async () => {
  const { game } = await createGame();
  const loadedBall = game.paddle.ball;

  game.keyDownCodeHandler(KEY.SPACE); // Launch the ball from the paddle.

  // The same ball should enter play, moving upward at its configured speed.
  assert.equal(game.paddle.ball, null);
  assert.equal(game.balls[0], loadedBall);
  near(Math.hypot(loadedBall.dx, loadedBall.dy), loadedBall.speed);
  assert.ok(loadedBall.dy < 0, 'Ball travels upward');

  // Launching again without a loaded ball must not create a duplicate.
  game.launchLoadedBall();
  assert.equal(game.balls.length, 1);
});

test('losing a ball consumes a life and reloads', async () => {
  const { game } = await createGame();
  const initialLives = game.lives;

  // Simulate a missed ball that has already passed the bottom boundary.
  game.launchLoadedBall();
  game.balls[0].y = CANVAS_HEIGHT + 1;
  game.update(); // Remove the lost ball.
  game.update(); // Allow the game to prepare the next ball.

  // Only one life is consumed, and the player can launch again.
  assert.equal(game.balls.length, 0);
  assert.equal(game.lives, initialLives - 1);
  assert.ok(game.paddle.ball);
});

test('win and loss stop scheduler and notify once', async () => {
  for (const won of [true, false]) {
    const results = [];
    const { game, frame, callbacks, drawnText } = await createGame({
      onEnd: result => results.push(result)
    });

    // Set up either terminal condition without playing through a full level.
    if (won) {
      game.bricks = [];
    } else {
      game.lives = 0;
      game.paddle.ball = null;
      game.balls = [];
    }

    frame(0); // Establish the animation clock.
    frame(20); // Allow the engine to recognize the terminal condition.

    // The result is displayed, reported once, and no further frame is queued.
    assert.equal(game.result, won);
    assert.deepEqual(results, [won]);
    assert.equal(callbacks.size, 0);
    assert.ok(drawnText.includes(won ? 'YOU WON!' : 'GAME OVER'));

    // Trying to resume a finished game must not restart its animation loop.
    game.resumeSimulation();
    frame(40);
    assert.equal(callbacks.size, 0);
    assert.deepEqual(results, [won]);
  }
});
