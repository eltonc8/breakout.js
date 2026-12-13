import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { KEY, CANVAS_WIDTH, simulateDuration } from '../helpers/fixtures.js';
import { near } from '../helpers/assertions.js';

test('keyboard paddle movement and boundary constraints', async () => {
  const { game } = await createGame();
  const initialX = game.paddle.x;

  // Hold the right arrow briefly. The paddle should start moving right,
  // without requiring a particular acceleration curve or final position.
  game.keyDownCodeHandler(KEY.RIGHT);
  simulateDuration(game, 1000 / 3);
  assert.ok(game.paddle.x > initialX, 'Paddle moves right');

  // Continue holding right until the paddle reaches the edge of the board.
  simulateDuration(game, 2000);
  assert.ok(game.paddle.x + game.paddle.width <= CANVAS_WIDTH,
    'The entire paddle stays inside the right boundary');

  game.keyUpCodeHandler(KEY.RIGHT); // Release the key; stop applying thrust.
  assert.equal(game.paddle.thrust, 0);

  // Reverse direction and allow enough time to cross the starting position.
  // The left boundary must constrain movement just as the right boundary did.
  game.keyDownCodeHandler(KEY.LEFT);
  simulateDuration(game, 2000);
  assert.ok(game.paddle.x >= 0, 'Paddle stays inside the left boundary');
  assert.ok(game.paddle.x < initialX, 'Paddle has moved left of its starting position');
});

test('mouse target moves paddle toward pointer', async () => {
  const { game } = await createGame();
  const initialX = game.paddle.x;

  // Move the pointer to the left of the paddle and let the game respond.
  game.mouseMoveHandler(100);
  simulateDuration(game, 500);

  // The paddle should approach the target without leaving the playing area.
  assert.ok(game.paddle.x < initialX);
  assert.ok(game.paddle.x >= 0);
});

test('speed controls respect supported range', async () => {
  const { game } = await createGame();

  // Repeatedly request faster gameplay, beyond the supported maximum.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.FASTER);
  assert.equal(game.runtimeOptions.speedMultiplier, 2); // Cap at 2x speed.

  // Repeatedly slow down; the speed must not fall below the normal rate.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.SLOWER);
  assert.equal(game.runtimeOptions.speedMultiplier, 1);
});

test('60 Hz preserves keyboard acceleration and mouse braking at 180 Hz', async () => {
  const { game: low } = await createGame({ physicsHz: 60 });
  const { game: high } = await createGame({ physicsHz: 180 });

  // Exercise the same control sequence over identical durations. Local
  // integration substeps should preserve the old controller's response.
  for (const game of [low, high]) {
    game.keyDownCodeHandler(KEY.LEFT);
    simulateDuration(game, 200);
    game.keyUpCodeHandler(KEY.LEFT);
    simulateDuration(game, 100);
    game.mouseMoveHandler(400);
    simulateDuration(game, 400);
  }
  near(low.paddle.x, high.paddle.x);
  near(low.paddle.dx, high.paddle.dx);
});

test('releasing player controls clears input without teleporting the paddle', async () => {
  const { game } = await createGame();
  game.keyDownCodeHandler(KEY.RIGHT);
  game.mouseMoveHandler(500);
  const initialX = game.paddle.x;
  const initialVelocity = game.paddle.dx;

  game.releasePlayerControls();

  // Releasing controls clears intent, not the paddle's existing momentum.
  assert.equal(game.paddle.thrust, 0);
  assert.equal(game.paddle.mouseTarget, 0);
  near(game.paddle.x, initialX);
  near(game.paddle.dx, initialVelocity);
});
