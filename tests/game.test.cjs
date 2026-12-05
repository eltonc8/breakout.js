const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./harness.cjs');

// Browser key codes used by the existing game controller.
const KEY = { LEFT: 37, RIGHT: 39, SPACE: 32, SLOWER: 68, FASTER: 70 };
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 400;

// Allow for floating-point rounding without requiring identical trajectories
// from future implementations of the physics engine.
function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `Expected ${actual} to be within ${tolerance} of ${expected}`);
}

// ----- Initialization and player controls -----

test('new game creates a full field and a loaded ball', () => {
  const { game } = createGame();

  // A fresh game presents a complete level and no accumulated score.
  assert.equal(game.bricks.length, 72);
  assert.equal(game.score, 0);
  assert.ok(game.bricks.some(brick => brick.powerUp), 'Some bricks contain power-ups');

  // The first ball is ready to launch but is not yet in free motion.
  assert.ok(game.paddle.ball);
  assert.equal(game.balls.length, 0);
});

test('launch releases one ball at the configured speed', () => {
  const { game } = createGame();
  const loadedBall = game.paddle.ball;

  game.keyDownCodeHandler(KEY.SPACE); // Launch the ball from the paddle.

  // The same ball should enter play, moving upward at its configured speed.
  assert.equal(game.paddle.ball, null);
  assert.equal(game.balls[0], loadedBall);
  near(Math.hypot(loadedBall.dx, loadedBall.dy), loadedBall.speed);
  assert.ok(loadedBall.dy < 0, 'Ball travels upward');

  // Launching again without a loaded ball must not create a duplicate.
  game.ballFire();
  assert.equal(game.balls.length, 1);
});

test('keyboard paddle movement and boundary constraints', () => {
  const { game } = createGame();
  const initialX = game.paddle.x;

  // Hold the right arrow briefly. The paddle should start moving right,
  // without requiring a particular acceleration curve or final position.
  game.keyDownCodeHandler(KEY.RIGHT);
  for (let i = 0; i < 60; i++) game.update(); // About 1/3 second at 180 Hz.
  assert.ok(game.paddle.x > initialX, 'Paddle moves right');

  // Continue holding right until the paddle reaches the edge of the board.
  for (let i = 0; i < 360; i++) game.update(); // Two more simulation seconds.
  assert.ok(game.paddle.x + game.paddle.width <= CANVAS_WIDTH,
    'The entire paddle stays inside the right boundary');

  game.keyUpCodeHandler(KEY.RIGHT); // Release the key; stop applying thrust.
  assert.equal(game.paddle.thrust, 0);

  // Reverse direction and allow enough time to cross the starting position.
  // The left boundary must constrain movement just as the right boundary did.
  game.keyDownCodeHandler(KEY.LEFT);
  for (let i = 0; i < 360; i++) game.update();
  assert.ok(game.paddle.x >= 0, 'Paddle stays inside the left boundary');
  assert.ok(game.paddle.x < initialX, 'Paddle has moved left of its starting position');
});

test('mouse target moves paddle toward pointer', () => {
  const { game } = createGame();
  const initialX = game.paddle.x;

  // Move the pointer to the left of the paddle and let the game respond.
  game.mouseMoveHandler(100);
  for (let i = 0; i < 90; i++) game.update(); // Half a simulation second.

  // The paddle should approach the target without leaving the playing area.
  assert.ok(game.paddle.x < initialX);
  assert.ok(game.paddle.x >= 0);
});

test('speed controls respect supported range', () => {
  const { game } = createGame();

  // Repeatedly request faster gameplay, beyond the supported maximum.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.FASTER);
  assert.equal(game.runtimeOptions.accel, 2); // Cap at 2x speed.

  // Repeatedly slow down; the speed must not fall below the normal rate.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.SLOWER);
  assert.equal(game.runtimeOptions.accel, 1);
});

// ----- Ball movement, contact and scoring -----

test('ball bounces at each solid wall', () => {
  // Each scenario starts just inside a wall, moving toward it.
  // Canvas coordinates increase to the right and downward.
  const scenarios = [
    { wall: 'left', x: 5.1, y: 200, dx: -200, dy: 0, component: 'dx', sign: 1 },
    { wall: 'right', x: 594.9, y: 200, dx: 200, dy: 0, component: 'dx', sign: -1 },
    { wall: 'top', x: 300, y: 5.1, dx: 0, dy: -200, component: 'dy', sign: 1 }
  ];

  for (const { wall, x, y, dx, dy, component, sign } of scenarios) {
    const { B, game } = createGame();
    game.paddle.ball = null;
    const ball = new B.CircularElement({ x, y, dx, dy });
    game.balls.push(ball);

    // Advance through the contact. Only the direction and finite position
    // are required here, not the discrete solver's exact penetration depth.
    game.update();
    assert.ok(ball[component] * sign > 0, `Ball reflects away from the ${wall} wall`);
    assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y));
  }
});

test('brick hit reflects ball, removes brick and increments score', () => {
  const { B, game } = createGame();

  // Isolate one target brick with a power-up, plus another brick elsewhere
  // to prevent the level from ending as soon as the target is destroyed.
  const brick = new B.Brick({ x: 250, y: 100, width: 40, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new B.Brick({ x: 30, y: 30, width: 40 })];

  // Approach the underside of the target vertically with an active ball.
  game.paddle.ball = null;
  const ball = new B.CircularElement({ x: 270, y: 115.1, dx: 0, dy: -200 });
  game.balls.push(ball);
  game.update();

  // A successful hit changes the trajectory and the state of the level.
  assert.ok(ball.dy > 0, 'Ball reflects downward');
  assert.equal(game.bricks.includes(brick), false);
  assert.equal(game.score, 1);
  assert.ok(game.powerUps.includes(brick.powerUp), 'The brick releases its power-up');
  assert.ok(game.runtimeOptions.difficulty > 0.9, 'Difficulty increases after a hit');
});

test('paddle reflects a descending ball upward', () => {
  const { B, game } = createGame();
  const paddle = game.paddle;
  paddle.ball = null;

  // Send a ball straight toward the middle of a stationary paddle.
  const ball = new B.CircularElement({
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

// ----- Lives and game completion -----

test('losing a ball consumes a life and reloads', () => {
  const { game } = createGame();
  const initialLives = game.lives;

  // Simulate a missed ball that has already passed the bottom boundary.
  game.ballFire();
  game.balls[0].y = CANVAS_HEIGHT + 1;
  game.update(); // Remove the lost ball.
  game.update(); // Allow the game to prepare the next ball.

  // Only one life is consumed, and the player can launch again.
  assert.equal(game.balls.length, 0);
  assert.equal(game.lives, initialLives - 1);
  assert.ok(game.paddle.ball);
});

test('win and loss stop scheduler and notify once', () => {
  for (const won of [true, false]) {
    const results = [];
    const { game, frame, callbacks, drawnText } = createGame({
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
    game.runActivate();
    frame(40);
    assert.equal(callbacks.size, 0);
    assert.deepEqual(results, [won]);
  }
});

// ----- Power-up behavior -----

test('catching a green power-up adds a life', () => {
  const { B, game } = createGame();
  const paddle = game.paddle;
  const initialLives = game.lives;

  // Drop a green power-up immediately above the paddle so it will be caught.
  game.powerUps.push(new B.PowerUp({
    degree: 120,
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 5.1
  }));
  game.update();

  // Collecting it grants one life and removes the consumed item from play.
  assert.equal(game.lives, initialLives + 1);
  assert.equal(game.powerUps.length, 0);
});

test('missed power-ups are removed', () => {
  const { B, game } = createGame();

  // A missed power-up has fallen entirely below the visible game area.
  game.powerUps.push(new B.PowerUp({ y: 500 }));
  game.update();

  // It should no longer occupy the active power-up collection.
  assert.equal(game.powerUps.length, 0);
});

test('extra ball launches after two seconds of active simulation', () => {
  const { game, advance, frame } = createGame();
  game.scheduleExtraBall();
  const loadedBall = game.paddle.ball;

  // After one second, the automatic launch should still be pending.
  advance(1000);
  assert.equal(game.paddle.ball, loadedBall);

  // Pause for several seconds of wall-clock time. No game time should pass.
  const elapsedBeforePause = game.runtimeOptions.elapsed;
  game.runDeactivate();
  frame(9000);
  near(game.runtimeOptions.elapsed, elapsedBeforePause);

  // Resume and simulate the remaining second to reach the launch deadline.
  game.runActivate();
  advance(1000, 60, 10000);
  assert.ok(game.balls.includes(loadedBall));
  assert.equal(game.pendingLaunch, null);
});

test('manual launch cancels pending automatic launch', () => {
  const { game } = createGame();
  game.scheduleExtraBall();

  // The player launches manually before the automatic deadline arrives.
  game.ballFire();

  // The old deadline must not accidentally launch a different ball later.
  assert.equal(game.pendingLaunch, null);
  assert.equal(game.balls.length, 1);
});

test('blue power-up doubles paddle width, refreshes and expires', () => {
  const { B, game } = createGame();
  const paddle = game.paddle;
  const originalWidth = paddle.width;

  // Catch a blue power-up and give the paddle time to grow gradually.
  game.powerUps.push(new B.PowerUp({
    degree: 240,
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 5.1
  }));
  game.update();
  assert.ok(paddle.extendedUntil !== null);

  for (let i = 0; i < 600; i++) game.update(); // About 3.3 seconds.
  near(paddle.width, 2 * originalWidth);

  // Collect another extension. It should refresh the duration, not stack
  // another width multiplier on top of the already extended paddle.
  paddle.extendInitiate(game.runtimeOptions.elapsed);
  const deadline = paddle.extendedUntil;
  const maxSteps = Math.ceil(60000 / game.runtimeOptions.ms) + 1;
  for (let i = 0; i < maxSteps && game.runtimeOptions.elapsed < deadline - 10; i++) {
    game.update();
  }
  assert.ok(game.runtimeOptions.elapsed >= deadline - 10, 'Simulation reaches expiration');
  near(paddle.width, 2 * originalWidth);

  // Advance past expiration and allow the paddle to shrink to its base width.
  for (let i = 0; i < 600; i++) game.update();
  near(paddle.width, originalWidth);
});

// ----- Simulation clock and scheduler lifecycle -----

test('simulation time independent of display refresh rate', () => {
  // A slower or faster display should not change the rate of game time.
  for (const hz of [30, 60, 120, 144]) {
    const { game, advance } = createGame();
    const initialElapsed = game.runtimeOptions.elapsed;

    advance(1000, hz); // Deliver one second of animation timestamps.
    near(game.runtimeOptions.elapsed - initialElapsed, 1000);
  }
});

test('pause and resume discard inactive time; catch-up is bounded', () => {
  const { game, frame, callbacks } = createGame();

  // Establish a running clock, then pause and simulate a long absence.
  frame(0);
  frame(100);
  const elapsedBeforePause = game.runtimeOptions.elapsed;
  game.runDeactivate();
  assert.equal(callbacks.size, 0, 'Pause cancels the queued frame');

  frame(9000);
  near(game.runtimeOptions.elapsed, elapsedBeforePause);

  // The first frame after resuming establishes a new timestamp baseline.
  game.runActivate();
  frame(10000);
  near(game.runtimeOptions.elapsed, elapsedBeforePause);

  // Even a ten-second stall may contribute only 100 ms of catch-up.
  frame(20000);
  near(game.runtimeOptions.elapsed - elapsedBeforePause, 100);
});

test('restarting isolates old game and leaves one scheduled loop', () => {
  const { B, game, callbacks, frame } = createGame();

  // Retire a game that still has a pending power-up effect.
  game.scheduleExtraBall();
  game.runDeactivate();
  const oldElapsed = game.runtimeOptions.elapsed;

  // Start a replacement using the same animation scheduler.
  const replacement = new B.Game();
  assert.equal(callbacks.size, 1, 'Only the replacement game schedules frames');

  frame(0);
  frame(20);

  // The retired game remains frozen and its pending launch does not leak.
  near(game.runtimeOptions.elapsed, oldElapsed);
  assert.equal(replacement.pendingLaunch, null);
});
