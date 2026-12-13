import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { simulateDuration } from '../helpers/fixtures.js';
import { near } from '../helpers/assertions.js';

test('ball bounces at each solid wall', async () => {
  // Each scenario starts just inside a wall, moving toward it.
  // Canvas coordinates increase to the right and downward.
  const scenarios = [
    { wall: 'left', x: 5.1, y: 200, dx: -200, dy: 0, component: 'dx', sign: 1 },
    { wall: 'right', x: 594.9, y: 200, dx: 200, dy: 0, component: 'dx', sign: -1 },
    { wall: 'top', x: 300, y: 5.1, dx: 0, dy: -200, component: 'dy', sign: 1 }
  ];

  for (const { wall, x, y, dx, dy, component, sign } of scenarios) {
    const { CircularElement, game } = await createGame();
    game.paddle.ball = null;
    const ball = new CircularElement({ x, y, dx, dy });
    game.balls.push(ball);

    // Advance through the contact. Only the direction and finite position
    // are required here, not the discrete solver's exact penetration depth.
    game.update();
    assert.ok(ball[component] * sign > 0, `Ball reflects away from the ${wall} wall`);
    assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y));
  }
});

test('brick hit reflects ball, removes brick and increments score', async () => {
  const { Brick, CircularElement, game } = await createGame();

  // Isolate one target brick with a power-up, plus another brick elsewhere
  // to prevent the level from ending as soon as the target is destroyed.
  const brick = new Brick({ x: 250, y: 100, width: 40, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new Brick({ x: 30, y: 30, width: 40 })];

  // Approach the underside of the target vertically with an active ball.
  game.paddle.ball = null;
  const ball = new CircularElement({ x: 270, y: 115.1, dx: 0, dy: -200 });
  game.balls.push(ball);
  game.update();

  // A successful hit changes the trajectory and the state of the level.
  assert.ok(ball.dy > 0, 'Ball reflects downward');
  assert.equal(game.bricks.includes(brick), false);
  assert.equal(game.score, 1);
  assert.ok(game.powerUps.includes(brick.powerUp), 'The brick releases its power-up');
  assert.ok(game.runtimeOptions.difficulty > 0.9, 'Difficulty increases after a hit');
});

test('wall contact reflects at the boundary and uses the rest of the step', async () => {
  const { CircularElement, game } = await createGame({ physicsHz: 180 });
  const ball = new CircularElement({ x: 7, y: 200, dx: -1000, dy: 0 });
  game.balls.push(ball);

  // The step covers five pixels. It takes two to reach the left wall,
  // leaving three pixels of travel after the bounce.
  game.update();

  near(ball.x, 8);
  near(ball.y, 200);
  near(ball.dx, 1000);
});

test('simultaneous wall contacts reflect both velocity components', async () => {
  const { CircularElement, game } = await createGame({ physicsHz: 180 });
  const ball = new CircularElement({ x: 7, y: 9, dx: -1000, dy: -2000 });
  game.balls.push(ball);

  // Both walls are reached two milliseconds into the step. The
  // vertical component is twice as fast and should stay that way.
  game.update();

  near(ball.dx, 1000);
  near(ball.dy, 2000);
  near(ball.x, 8);
  near(ball.y, 11);
});

test('a fast ball hits a brick even when both step endpoints are clear', async () => {
  for (const continuousCollisions of [true, false]) {
    const { Brick, CircularElement, game } = await createGame({ continuousCollisions, physicsHz: 180 });
    const brick = new Brick({ x: 250, y: 100, width: 40, height: 10 });
    game.bricks = [brick, new Brick({ x: 30, y: 30 })];
    const ball = new CircularElement({ x: 270, y: 120, dx: 0, dy: -6000 });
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

test('a glancing brick hit reflects around the rounded corner normal', async () => {
  const { Brick, CircularElement, game } = await createGame({ physicsHz: 180 });
  game.bricks = [new Brick({ x: 250, y: 100, width: 40, height: 10 })];
  const ball = new CircularElement({ x: 244, y: 96, dx: 1000, dy: 0 });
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

test('a corner near miss and an exact tangent leave the brick intact', async () => {
  const scenarios = [
    // This diagonal enters the radius-expanded box but stays more than
    // five pixels from the corner itself.
    { x: 244, y: 98, dx: 1000, dy: -1000, endX: 249, endY: 93 },
    // This ball grazes the top of the brick without heading into it.
    { x: 244, y: 95, dx: 2000, dy: 0, endX: 254, endY: 95 }
  ];

  for (const { endX, endY, ...trajectory } of scenarios) {
    const { Brick, CircularElement, game } = await createGame({ physicsHz: 180 });
    game.bricks = [new Brick({ x: 250, y: 100, width: 40, height: 10 })];
    const ball = new CircularElement(trajectory);
    game.balls.push(ball);
    game.update();

    assert.equal(game.score, 0);
    near(ball.x, endX);
    near(ball.y, endY);
    near(ball.dx, trajectory.dx);
    near(ball.dy, trajectory.dy);
  }
});

test('wall and brick impacts are resolved in order within one step', async () => {
  const { Brick, CircularElement, game } = await createGame({ physicsHz: 180 });
  const brick = new Brick({ x: 25, y: 100, width: 20, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new Brick({ x: 100, y: 30 })];
  const ball = new CircularElement({ x: 15, y: 105, dx: -10000, dy: 0 });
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

test('a brick shared by two trajectories is removed and scored once', async () => {
  const { Brick, CircularElement, game } = await createGame({ physicsHz: 180 });
  const brick = new Brick({ x: 250, y: 100, width: 40, height: 10 });
  brick.addPowerUps({ degree: 120 });
  game.bricks = [brick, new Brick({ x: 30, y: 30 })];
  const first = new CircularElement({ x: 265, y: 120, dx: 0, dy: -6000 });
  const second = new CircularElement({ x: 275, y: 130, dx: 0, dy: -6000 });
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

test('initial brick overlap recovers a finite position even at zero speed', async () => {
  const { Brick, CircularElement, game } = await createGame();
  game.bricks = [new Brick({ x: 250, y: 100, width: 40, height: 10 })];
  const ball = new CircularElement({ x: 270, y: 108, dx: 0, dy: 0 });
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

test('splitting a static collision trajectory into smaller steps gives the same result', async () => {
  async function simulate(stepCount) {
    // At difficulty 2, scoring still occurs but no longer increases
    // travel speed. That isolates timestep effects from gameplay tuning.
    const { Brick, CircularElement, game } = await createGame({ difficulty: 2, physicsHz: 180 });
    game.runtimeOptions.stepDurationMs /= stepCount;
    game.bricks = [
      new Brick({ x: 42, y: 100, width: 20, height: 10 }),
      new Brick({ x: 100, y: 30 })
    ];
    const ball = new CircularElement({ x: 15, y: 105, dx: -8100, dy: 0 });
    game.balls.push(ball);

    for (let i = 0; i < stepCount; i++) game.update();
    return { ball, score: game.score };
  }

  // Both routes bounce from the wall and brick, with different amounts
  // of travel remaining after each impact.
  const full = await simulate(1);
  const split = await simulate(4);
  assert.equal(full.score, 1);
  assert.equal(split.score, full.score);
  near(split.ball.x, full.ball.x);
  near(split.ball.y, full.ball.y);
  near(split.ball.dx, full.ball.dx);
  near(split.ball.dy, full.ball.dy);
});

test('60 Hz preserves the swept wall and brick trajectory over equal game time', async () => {
  async function simulate(physicsHz) {
    const { Brick, CircularElement, game } = await createGame({ physicsHz, difficulty: 2 });
    game.bricks = [
      new Brick({ x: 42, y: 100, width: 20, height: 10 }),
      new Brick({ x: 100, y: 30 })
    ];
    const ball = new CircularElement({ x: 15, y: 105, dx: -8100, dy: 0 });
    game.balls.push(ball);
    simulateDuration(game, 1000 / 60);
    return { ball, score: game.score };
  }

  // Compare one long sweep against three short sweeps at fixed difficulty,
  // isolating collision accuracy from the difficulty increase after a hit.
  const low = await simulate(60);
  const high = await simulate(180);
  assert.equal(low.score, 1);
  assert.equal(high.score, low.score);
  near(low.ball.x, high.ball.x);
  near(low.ball.y, high.ball.y);
  near(low.ball.dx, high.ball.dx);
  near(low.ball.dy, high.ball.dy);
});
