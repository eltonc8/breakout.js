const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('../harness.cjs');
const { near } = require('../helpers/assertions.cjs');

test('new games and invalid rate options default to 60 Hz', () => {
  for (const options of [{}, { physicsHz: 0 }, { physicsHz: NaN }]) {
    const { game } = createGame(options);
    near(game.runtimeOptions.stepDurationMs, 1000 / 60);
  }
});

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
