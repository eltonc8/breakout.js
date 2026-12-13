import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';
import { near } from '../helpers/assertions.js';

test('new games and invalid rate options default to 60 Hz', async () => {
  for (const options of [{}, { physicsHz: 0 }, { physicsHz: NaN }]) {
    const { game } = await createGame(options);
    near(game.runtimeOptions.stepDurationMs, 1000 / 60);
  }
});

test('configuration provides immutable gameplay defaults', async () => {
  const { CONFIG, PowerUp, game } = await createGame();

  // A default game and newly created drop should use the shared tuning
  // values, while instance-specific overrides remain available.
  const config = CONFIG;
  assert.ok(Object.isFrozen(config));
  assert.ok(Object.isFrozen(config.powerUp));
  near(game.runtimeOptions.stepDurationMs, 1000 / config.physics.updateRateHz);
  near(game.runtimeOptions.difficulty, config.game.initialDifficulty);
  const drop = new PowerUp();
  near(drop.gravity, config.powerUp.gravityPxPerSecondSquared);
  near(drop.dy, config.powerUp.initialDownwardSpeedPxPerSecond);
});
