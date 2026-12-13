import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { simulateDuration } from '../helpers/fixtures.js';
import { near } from '../helpers/assertions.js';

test('released power-ups receive difficulty-scaled variation in initial downward speed', async () => {
  for (const difficulty of [0.9, 1, 2]) {
    const { Brick, game } = await createGame({ difficulty });
    const releaseVelocities = [];

    // Create several identical drops, then release them at the current
    // difficulty. The seeded test environment makes the random sequence repeatable.
    for (let i = 0; i < 20; i++) {
      const brick = new Brick({ x: 250, y: 100 });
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

test('gravity gives the same exact falling trajectory at 60, 120 and 180 Hz', async () => {
  for (const physicsHz of [60, 120, 180]) {
    const { PowerUp, game } = await createGame({ physicsHz, difficulty: 1 });
    const drop = new PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });
    game.powerUps.push(drop);

    // After two movement seconds, the drop has fallen 100 pixels from
    // its initial velocity and another 100 pixels due to gravity.
    simulateDuration(game, 2000);
    near(drop.x, 100);
    near(drop.y, 250);
    near(drop.dy, 150);
  }
});

test('difficulty scales movement time without changing gravitational integration', async () => {
  const { PowerUp, game } = await createGame({ physicsHz: 60, difficulty: 2 });
  const drop = new PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });
  game.powerUps.push(drop);

  // One active game second at twice the movement rate is two movement seconds.
  simulateDuration(game, 1000);
  near(drop.y, 250);
  near(drop.dy, 150);
});

test('predicting a power-up position does not mutate its physical state', async () => {
  const { PowerUp } = await createGame();
  const drop = new PowerUp({ x: 100, y: 50, dy: 50, gravity: 50 });

  // The collision query and movement integration share the same equation.
  // Querying a future position must not move or accelerate the actual drop.
  const predicted = drop.positionAfter(2);
  near(predicted.x, 100);
  near(predicted.y, 250);
  near(drop.x, 100);
  near(drop.y, 50);
  near(drop.dy, 50);
});
