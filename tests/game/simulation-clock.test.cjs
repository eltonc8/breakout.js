const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('../harness.cjs');
const { near } = require('../helpers/assertions.cjs');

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
