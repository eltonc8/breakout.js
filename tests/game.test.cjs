const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./harness.cjs');

// Browser key codes used by the existing game controller.
const KEY = { LEFT: 37, RIGHT: 39, SPACE: 32, SLOWER: 68, FASTER: 70 };
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 400;

// Express gameplay scenarios in elapsed time, not a hard-coded step count.
function simulateDuration(game, milliseconds) {
  const steps = Math.round(milliseconds / game.runtimeOptions.stepDurationMs);
  for (let step = 0; step < steps; step++) game.update();
}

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
  game.launchLoadedBall();
  assert.equal(game.balls.length, 1);
});

test('keyboard paddle movement and boundary constraints', () => {
  const { game } = createGame();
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

test('mouse target moves paddle toward pointer', () => {
  const { game } = createGame();
  const initialX = game.paddle.x;

  // Move the pointer to the left of the paddle and let the game respond.
  game.mouseMoveHandler(100);
  simulateDuration(game, 500);

  // The paddle should approach the target without leaving the playing area.
  assert.ok(game.paddle.x < initialX);
  assert.ok(game.paddle.x >= 0);
});

test('speed controls respect supported range', () => {
  const { game } = createGame();

  // Repeatedly request faster gameplay, beyond the supported maximum.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.FASTER);
  assert.equal(game.runtimeOptions.speedMultiplier, 2); // Cap at 2x speed.

  // Repeatedly slow down; the speed must not fall below the normal rate.
  for (let i = 0; i < 20; i++) game.keyDownCodeHandler(KEY.SLOWER);
  assert.equal(game.runtimeOptions.speedMultiplier, 1);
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

test('wall contact reflects at the boundary and uses the rest of the step', () => {
  const { B, game } = createGame({ physicsHz: 180 });
  const ball = new B.CircularElement({ x: 7, y: 200, dx: -1000, dy: 0 });
  game.balls.push(ball);

  // The step covers five pixels. It takes two to reach the left wall,
  // leaving three pixels of travel after the bounce.
  game.update();

  near(ball.x, 8);
  near(ball.y, 200);
  near(ball.dx, 1000);
});

test('simultaneous wall contacts reflect both velocity components', () => {
  const { B, game } = createGame({ physicsHz: 180 });
  const ball = new B.CircularElement({ x: 7, y: 9, dx: -1000, dy: -2000 });
  game.balls.push(ball);

  // Both walls are reached two milliseconds into the step. The
  // vertical component is twice as fast and should stay that way.
  game.update();

  near(ball.dx, 1000);
  near(ball.dy, 2000);
  near(ball.x, 8);
  near(ball.y, 11);
});

test('a fast ball hits a brick even when both step endpoints are clear', () => {
  for (const continuousCollisions of [true, false]) {
    const { B, game } = createGame({ continuousCollisions, physicsHz: 180 });
    const brick = new B.Brick({ x: 250, y: 100, width: 40, height: 10 });
    game.bricks = [brick, new B.Brick({ x: 30, y: 30 })];
    const ball = new B.CircularElement({ x: 270, y: 120, dx: 0, dy: -6000 });
    game.balls.push(ball);

    // The original step travels 30 pixels and ends at y=90, past the
    // brick. The swept path first contacts its underside at y=115.
    game.update();

    assert.equal(game.score, continuousCollisions ? 1 : 0);
    assert.equal(game.bricks.includes(brick), !continuousCollisions);
    near(ball.y, continuousCollisions ? 140 : 90);
    near(ball.dy, continuousCollisions ? 6000 : -6000);
  }
});

test('a glancing brick hit reflects around the rounded corner normal', () => {
  const { B, game } = createGame({ physicsHz: 180 });
  game.bricks = [new B.Brick({ x: 250, y: 100, width: 40, height: 10 })];
  const ball = new B.CircularElement({ x: 244, y: 96, dx: 1000, dy: 0 });
  game.balls.push(ball);

  // The center first reaches (247, 96), three pixels left and four
  // pixels above the corner. Its unit normal there is (-0.6, -0.8).
  game.update();

  assert.equal(game.score, 1);
  near(ball.dx, 280);
  near(ball.dy, -960);
  near(Math.hypot(ball.dx, ball.dy), 1000);
  near(ball.x, 247.56);
  near(ball.y, 94.08);
});

test('a corner near miss and an exact tangent leave the brick intact', () => {
  const scenarios = [
    // This diagonal enters the radius-expanded box but stays more than
    // five pixels from the corner itself.
    { x: 244, y: 98, dx: 1000, dy: -1000, endX: 249, endY: 93 },
    // This ball grazes the top of the brick without heading into it.
    { x: 244, y: 95, dx: 2000, dy: 0, endX: 254, endY: 95 }
  ];

  for (const { endX, endY, ...trajectory } of scenarios) {
    const { B, game } = createGame({ physicsHz: 180 });
    game.bricks = [new B.Brick({ x: 250, y: 100, width: 40, height: 10 })];
    const ball = new B.CircularElement(trajectory);
    game.balls.push(ball);
    game.update();

    assert.equal(game.score, 0);
    near(ball.x, endX);
    near(ball.y, endY);
    near(ball.dx, trajectory.dx);
    near(ball.dy, trajectory.dy);
  }
});

test('wall and brick impacts are resolved in order within one step', () => {
  const { B, game } = createGame({ physicsHz: 180 });
  const brick = new B.Brick({ x: 25, y: 100, width: 20, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new B.Brick({ x: 100, y: 30 })];
  const ball = new B.CircularElement({ x: 15, y: 105, dx: -10000, dy: 0 });
  game.balls.push(ball);

  // The 50-pixel path goes left to x=5, right to the brick at x=20,
  // back to x=5 and then ten pixels right. Each bounce uses only the
  // portion of the step needed to reach that contact.
  game.update();

  near(ball.x, 15);
  near(ball.dx, 10000);
  assert.equal(game.score, 1);
  assert.equal(game.bricks.includes(brick), false);
  assert.equal(game.powerUps.length, 1);
  near(game.powerUps[0].y, 105); // The new drop starts at the brick.
  game.update();
  assert.ok(game.powerUps[0].y > 105, 'The drop starts moving on the next step');
});

test('a brick shared by two trajectories is removed and scored once', () => {
  const { B, game } = createGame({ physicsHz: 180 });
  const brick = new B.Brick({ x: 250, y: 100, width: 40, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new B.Brick({ x: 30, y: 30 })];
  const first = new B.CircularElement({ x: 265, y: 120, dx: 0, dy: -6000 });
  const second = new B.CircularElement({ x: 275, y: 130, dx: 0, dy: -6000 });
  game.balls.push(first, second);

  // Both paths pass through the original brick location. Only the
  // first ball processed should meet a solid brick there.
  game.update();

  assert.equal(game.score, 1);
  assert.equal(game.powerUps.length, 1);
  near(first.dy, 6000);
  near(second.dy, -6000);
  near(second.y, 100);
});

test('initial brick overlap recovers a finite position even at zero speed', () => {
  const { B, game } = createGame();
  game.bricks = [new B.Brick({ x: 250, y: 100, width: 40, height: 10 })];
  const ball = new B.CircularElement({ x: 270, y: 108, dx: 0, dy: 0 });
  game.balls.push(ball);

  // The ball begins inside the rectangle, so the nearest point on the
  // rectangle gives a zero vector. The nearest exit is its bottom face.
  game.update();

  assert.equal(game.score, 1);
  near(ball.x, 270);
  near(ball.y, 115);
  near(ball.dx, 0);
  near(ball.dy, 0);
});

test('splitting a static collision trajectory into smaller steps gives the same result', () => {
  function simulate(stepCount) {
    // At difficulty 2, scoring still occurs but no longer increases
    // travel speed. That isolates timestep effects from gameplay tuning.
    const { B, game } = createGame({ difficulty: 2, physicsHz: 180 });
    game.runtimeOptions.stepDurationMs /= stepCount;
    game.bricks = [
      new B.Brick({ x: 42, y: 100, width: 20, height: 10 }),
      new B.Brick({ x: 100, y: 30 })
    ];
    const ball = new B.CircularElement({ x: 15, y: 105, dx: -8100, dy: 0 });
    game.balls.push(ball);

    for (let i = 0; i < stepCount; i++) game.update();
    return { ball, score: game.score };
  }

  // Both routes bounce from the wall and brick, with different amounts
  // of travel remaining after each impact.
  const full = simulate(1);
  const split = simulate(4);
  assert.equal(full.score, 1);
  assert.equal(split.score, full.score);
  near(split.ball.x, full.ball.x);
  near(split.ball.y, full.ball.y);
  near(split.ball.dx, full.ball.dx);
  near(split.ball.dy, full.ball.dy);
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

test('the moving paddle intercepts a fast ball between step endpoints', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  const paddle = game.paddle;
  paddle.x = 200;
  paddle.move = () => { paddle.x += 30; };

  // Initially the ball is outside the paddle's horizontal span. By the
  // time it reaches y=355, the right edge has moved under it. Without a
  // bounce the ball would end at y=380, already below the entire paddle.
  const ball = new B.CircularElement({ x: 265, y: 340, dx: 0, dy: 2400, speed: 2400 });
  game.balls.push(ball);
  game.update();

  assert.equal(paddle.x, 230);
  assert.ok(ball.y < 355, 'The ball uses the remaining time to travel upward');
  assert.ok(ball.dy < 0);
  assert.ok(ball.dx > 0, 'The moving paddle adds rightward momentum');
  near(Math.hypot(ball.dx, ball.dy), ball.speed);
});

test('the moving paddle can clear the trajectory before the ball arrives', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };

  // The ball is inside the paddle's original horizontal span, but the
  // paddle slides clear before the ball reaches the top-left corner.
  const ball = new B.CircularElement({ x: 203, y: 340, dx: 0, dy: 2400, speed: 2400 });
  game.balls.push(ball);
  game.update();

  near(ball.x, 203);
  near(ball.y, 380);
  near(ball.dy, 2400);
});

test('an extending paddle can catch a ball with its growing edge', () => {
  const { B, game } = createGame();
  const paddle = game.paddle;
  const right = paddle.x + paddle.width;
  paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);

  // The stationary ball initially clears the edge by 0.03 pixels.
  // Extension advances the right edge even though the center stays put.
  const ball = new B.CircularElement({
    x: right + 5.03, y: paddle.y + paddle.height / 2, dx: 0, dy: 0
  });
  game.balls.push(ball);
  game.update();

  assert.ok(paddle.x + paddle.width > right);
  assert.ok(ball.dx > 0);
  near(ball.dy, 0);
  assert.ok(ball.x - ball.radius > paddle.x + paddle.width);
});

test('a paddle hit and a subsequent brick hit can share one step', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  const x = game.paddle.x + game.paddle.width / 2;
  const brick = new B.Brick({ x: x - 10, y: 310, width: 20, height: 10 });
  game.bricks = [brick, new B.Brick({ x: 30, y: 30 })];
  const ball = new B.CircularElement({ x, y: 345, dx: 0, dy: 3600, speed: 3600 });
  game.balls.push(ball);

  // The descending ball covers 60 pixels. It travels 10 down to
  // the paddle, 30 up to the brick, then 20 down after the second hit.
  game.update();

  near(ball.y, 345);
  near(ball.dy, 3600);
  assert.equal(game.bricks.includes(brick), false);
  assert.equal(game.score, 1);
});

// ----- Lives and game completion -----

test('losing a ball consumes a life and reloads', () => {
  const { game } = createGame();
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
    game.resumeSimulation();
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

test('manual launch cancels pending automatic launch', () => {
  const { game } = createGame();
  game.scheduleExtraBall();

  // The player launches manually before the automatic deadline arrives.
  game.launchLoadedBall();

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

// ----- Simulation clock and scheduler lifecycle -----

test('physics, animation and rendering run at independent configured rates', () => {
  for (const physicsHz of [60, 120, 180]) {
    for (const displayHz of [30, 60, 144]) {
      const { game, advance } = createGame({ physicsHz });
      const initialElapsed = game.runtimeOptions.elapsedSimulationMs;
      let updates = 0;
      let animationTicks = 0;
      let renders = 0;
      const update = game.update.bind(game);
      game.update = () => { updates++; update(); };
      game.bricks[0].animate = () => { animationTicks++; };
      game.draw = () => { renders++; };

      // Skip the first render, which establishes the display clock.
      // Over the following second, each system follows its own rate.
      advance(1000, displayHz);
      near(game.runtimeOptions.elapsedSimulationMs - initialElapsed, 1000);
      assert.equal(updates, physicsHz);
      assert.equal(animationTicks, 60);
      assert.equal(renders - 1, displayHz);
    }
  }
});

test('pause and resume discard inactive time; catch-up is bounded', () => {
  const { game, frame, callbacks } = createGame();

  // Establish a running clock, then pause and simulate a long absence.
  frame(0);
  frame(100);
  const elapsedBeforePause = game.runtimeOptions.elapsedSimulationMs;
  game.pauseSimulation();
  assert.equal(callbacks.size, 0, 'Pause cancels the queued frame');

  frame(9000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforePause);

  // The first frame after resuming establishes a new timestamp baseline.
  game.resumeSimulation();
  frame(10000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforePause);

  // Even a ten-second stall may contribute only 100 ms of catch-up.
  frame(20000);
  near(game.runtimeOptions.elapsedSimulationMs - elapsedBeforePause, 100);
});

test('restarting isolates old game and leaves one scheduled loop', () => {
  const { B, game, callbacks, frame } = createGame();

  // Retire a game that still has a pending power-up effect.
  game.scheduleExtraBall();
  game.pauseSimulation();
  const oldElapsed = game.runtimeOptions.elapsedSimulationMs;

  // Start a replacement using the same animation scheduler.
  const replacement = new B.Game();
  assert.equal(callbacks.size, 1, 'Only the replacement game schedules frames');

  frame(0);
  frame(20);

  // The retired game remains frozen and its pending launch does not leak.
  near(game.runtimeOptions.elapsedSimulationMs, oldElapsed);
  assert.equal(replacement.pendingLaunch, null);
});

test('new games and invalid rate options default to 60 Hz', () => {
  for (const options of [{}, { physicsHz: 0 }, { physicsHz: NaN }]) {
    const { game } = createGame(options);
    near(game.runtimeOptions.stepDurationMs, 1000 / 60);
  }
});

test('60 Hz preserves keyboard acceleration and mouse braking at 180 Hz', () => {
  const low = createGame({ physicsHz: 60 }).game;
  const high = createGame({ physicsHz: 180 }).game;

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

test('60 Hz preserves the swept wall and brick trajectory over equal game time', () => {
  function simulate(physicsHz) {
    const { B, game } = createGame({ physicsHz, difficulty: 2 });
    game.bricks = [
      new B.Brick({ x: 42, y: 100, width: 20, height: 10 }),
      new B.Brick({ x: 100, y: 30 })
    ];
    const ball = new B.CircularElement({ x: 15, y: 105, dx: -8100, dy: 0 });
    game.balls.push(ball);
    simulateDuration(game, 1000 / 60);
    return { ball, score: game.score };
  }

  // Compare one long sweep against three short sweeps at fixed difficulty,
  // isolating collision accuracy from the difficulty increase after a hit.
  const low = simulate(60);
  const high = simulate(180);
  assert.equal(low.score, 1);
  assert.equal(high.score, low.score);
  near(low.ball.x, high.ball.x);
  near(low.ball.y, high.ball.y);
  near(low.ball.dx, high.ball.dx);
  near(low.ball.dy, high.ball.dy);
});


// ----- Render interpolation -----

test('a display frame between physics updates interpolates without mutating the ball', () => {
  const { B, game, frame, drawnCircles } = createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.ball = null;
  const ball = new B.CircularElement({ x: 200, y: 200, dx: 120, dy: 0 });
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
  const { B, game, drawnCircles } = createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.ball = null;
  const ball = new B.CircularElement({ x: 6, y: 200, dx: -120, dy: 0 });
  game.balls.push(ball);
  game.update();

  // The ball travels one pixel to the wall, then one pixel back. Both
  // endpoints are x=6, but the midpoint must show contact at x=5.
  near(ball.x, 6);
  game.draw(0.5);
  near(drawnCircles[0][0], 5);
  near(ball.x, 6);
  near(ball.dx, 120);
});

test('the displayed loaded ball stays centered on the interpolated paddle', () => {
  const { game, drawnCircles, drawnRectangles } = createGame();
  game.keyDownCodeHandler(KEY.LEFT);
  game.paddle.refreshPaddleExtension(game.runtimeOptions.elapsedSimulationMs);
  game.update();
  game.draw(0.5);

  // The last rectangle is the paddle; the first circle is its loaded ball.
  const [x, y, width] = drawnRectangles[drawnRectangles.length - 1];
  near(drawnCircles[0][0], x + width / 2);
  near(drawnCircles[0][1], y - game.paddle.ball.radius * 2);
});

test('pausing and resuming do not replay stale interpolation history', () => {
  const { B, game, frame, drawnCircles } = createGame({ difficulty: 1 });
  game.paddle.ball = null;
  const ball = new B.CircularElement({ x: 200, y: 200, dx: 120, dy: 0 });
  game.balls.push(ball);
  frame(0);
  frame(25);
  game.pauseSimulation();

  // Pause snaps to the latest authoritative state. The resume baseline
  // must not draw the previous step again or advance game time.
  near(drawnCircles[0][0], ball.x);
  const elapsed = game.runtimeOptions.elapsedSimulationMs;
  game.resumeSimulation();
  frame(10000);
  near(drawnCircles[0][0], ball.x);
  near(game.runtimeOptions.elapsedSimulationMs, elapsed);
});

test('newly released power-ups appear at their actual spawn location', () => {
  const { B, game, drawnCircles } = createGame({ difficulty: 1 });
  game.paddle.ball = null;
  const brick = new B.Brick({ x: 250, y: 100, width: 40, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new B.Brick({ x: 30, y: 30 })];
  game.balls.push(new B.CircularElement({ x: 270, y: 116, dx: 0, dy: -200 }));
  game.update();
  game.draw(0);

  assert.equal(game.powerUps.length, 1);
  const drop = drawnCircles[drawnCircles.length - 1];
  near(drop[0], 270);
  near(drop[1], 105);
});


// ----- Gravity and continuous power-up collection -----

test('released power-ups receive difficulty-scaled variation in initial downward speed', () => {
  for (const difficulty of [0.9, 1, 2]) {
    const { B, game } = createGame({ difficulty });
    const releaseVelocities = [];

    // Create several identical drops, then release them at the current
    // difficulty. The seeded test environment makes the random sequence repeatable.
    for (let i = 0; i < 20; i++) {
      const brick = new B.Brick({ x: 250, y: 100 });
      brick.addPowerUps({ degree: 120 });
      game.runtimeOptions.difficulty = difficulty;
      game.recordBrickHits([brick]);
      releaseVelocities.push(brick.powerUp.dy);
    }

    const maximumVelocityOffset = 25 * difficulty;
    assert.ok(releaseVelocities.every(velocity =>
      velocity >= 50 - maximumVelocityOffset &&
      velocity <= 50 + maximumVelocityOffset), 'Release velocities stay in range');
    assert.ok(releaseVelocities.some(velocity => velocity < 50));
    assert.ok(releaseVelocities.some(velocity => velocity > 50));
  }
});

test('gravity gives the same exact falling trajectory at 60, 120 and 180 Hz', () => {
  for (const physicsHz of [60, 120, 180]) {
    const { B, game } = createGame({ physicsHz, difficulty: 1 });
    const drop = new B.PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });
    game.powerUps.push(drop);

    // After two movement seconds, the drop has fallen 100 pixels from
    // its initial velocity and another 100 pixels due to gravity.
    simulateDuration(game, 2000);
    near(drop.x, 100);
    near(drop.y, 250);
    near(drop.dy, 150);
  }
});

test('difficulty scales movement time without changing gravitational integration', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 2 });
  const drop = new B.PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });
  game.powerUps.push(drop);

  // One active game second at twice the movement rate is two movement seconds.
  simulateDuration(game, 1000);
  near(drop.y, 250);
  near(drop.dy, 150);
});

test('a fast falling power-up cannot tunnel through the paddle', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  const paddle = game.paddle;
  const initialLives = game.lives;
  const drop = new B.PowerUp({
    degree: 120, x: paddle.x + paddle.width / 2,
    y: paddle.y - 20, dy: 2400
  });
  game.powerUps.push(drop);

  // Both endpoints clear the paddle, but the falling trajectory crosses it.
  game.update();
  assert.equal(game.lives, initialLives + 1);
  assert.equal(game.powerUps.length, 0);
  game.update();
  assert.equal(game.lives, initialLives + 1, 'A collected drop cannot grant another life');
});

test('a moving paddle can intercept a falling power-up between endpoints', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };
  const initialLives = game.lives;
  game.powerUps.push(new B.PowerUp({ degree: 120, x: 265, y: 340, dy: 2400 }));

  // The paddle moves under the drop while it crosses the paddle height.
  game.update();
  assert.equal(game.lives, initialLives + 1);
  assert.equal(game.powerUps.length, 0);
});

test('a falling power-up outside the moving paddle sweep is not collected', () => {
  const { B, game } = createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };
  const initialLives = game.lives;
  const drop = new B.PowerUp({ degree: 120, x: 195, y: 340, dy: 2400 });
  game.powerUps.push(drop);

  // The paddle moves away from this trajectory. Crossing its height alone
  // is not enough to collect the drop.
  game.update();
  assert.equal(game.lives, initialLives);
  assert.ok(game.powerUps.includes(drop));
});


test('predicting a power-up position does not mutate its physical state', () => {
  const { B } = createGame();
  const drop = new B.PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });

  // The collision query and movement integration share the same equation.
  // Querying a future position must not move or accelerate the actual drop.
  const predicted = drop.positionAfter(2);
  near(predicted.x, 100);
  near(predicted.y, 250);
  near(drop.x, 100);
  near(drop.y, 50);
  near(drop.dy, 50);
});


// ----- Configuration and lifecycle contracts -----

test('configuration provides immutable gameplay defaults', () => {
  const { B, game } = createGame();

  // A default game and newly created drop should use the shared tuning
  // values, while instance-specific overrides remain available.
  const config = B.CONFIG;
  assert.ok(Object.isFrozen(config));
  assert.ok(Object.isFrozen(config.powerUp));
  near(game.runtimeOptions.stepDurationMs, 1000 / config.physics.updateRateHz);
  near(game.runtimeOptions.difficulty, config.game.initialDifficulty);
  const drop = new B.PowerUp();
  near(drop.gravity, config.powerUp.gravityPxPerSecondSquared);
  near(drop.dy, config.powerUp.initialDownwardSpeedPxPerSecond);
});

test('resetting the display clock discards stale time without advancing physics', () => {
  const { game, frame } = createGame();
  frame(0);
  frame(25);
  const elapsedBeforeReset = game.runtimeOptions.elapsedSimulationMs;
  game.resetSimulationClock();

  // A visibility transition must not replay interpolation or simulate
  // the time spent away from the page.
  assert.equal(game.renderHistory.size, 0);
  assert.equal(game.accumulator, 0);
  frame(10000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforeReset);
});

test('releasing player controls clears input without teleporting the paddle', () => {
  const { game } = createGame();
  game.keyDownCodeHandler(KEY.RIGHT);
  game.mouseMoveHandler(500);
  const initialX = game.paddle.x;
  const initialVelocity = game.paddle.dx;

  game.releasePlayerControls();

  // Releasing controls clears intent, not the paddle's existing momentum.
  assert.equal(game.paddle.thrust, 0);
  assert.equal(game.paddle._mouseTarget, 0);
  near(game.paddle.x, initialX);
  near(game.paddle.dx, initialVelocity);
});
