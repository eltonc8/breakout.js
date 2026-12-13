import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisplayGame } from '../harness.js';
import { near } from '../helpers/assertions.js';
import { Game } from '../../dist/game/game.js';

test('physics, animation and rendering run at independent configured rates', () => {
  for (const physicsHz of [60, 120, 180]) {
    for (const displayHz of [30, 60, 144]) {
      const { game, advance, drawnText } = createDisplayGame({ physicsHz });
      const initialElapsed = game.runtimeOptions.elapsedSimulationMs;
      let updates = 0;
      let animationTicks = 0;
      const update = game.update.bind(game);
      game.update = () => { updates++; update(); };
      game.bricks[0].animate = () => { animationTicks++; };

      // Skip the first render, which establishes the display clock.
      // Over the following second, each system follows its own rate.
      advance(1000, displayHz);
      near(game.runtimeOptions.elapsedSimulationMs - initialElapsed, 1000);
      assert.equal(updates, physicsHz);
      assert.equal(animationTicks, 60);
      const renders = drawnText.filter(label => label.startsWith('Score:')).length;
      assert.equal(renders - 1, displayHz);
    }
  }
});

test('pause and resume discard inactive time; catch-up is bounded', () => {
  const { game, loop, frame, callbacks } = createDisplayGame();

  // Establish a running clock, then pause and simulate a long absence.
  frame(0);
  frame(100);
  const elapsedBeforePause = game.runtimeOptions.elapsedSimulationMs;
  loop.pause();
  assert.equal(callbacks.size, 0, 'Pause cancels the queued frame');

  frame(9000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforePause);

  // The first frame after resuming establishes a new timestamp baseline.
  loop.resume();
  frame(10000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforePause);

  // Even a ten-second stall may contribute only 100 ms of catch-up.
  frame(20000);
  near(game.runtimeOptions.elapsedSimulationMs - elapsedBeforePause, 100);
});

test('restarting isolates old game and leaves one scheduled loop', () => {
  const { game, loop, startLoop, callbacks, frame } = createDisplayGame();

  // Retire a game that still has a pending power-up effect.
  game.scheduleExtraBall();
  loop.pause();
  const oldElapsed = game.runtimeOptions.elapsedSimulationMs;

  // Start a replacement using the same animation scheduler.
  const replacement = new Game(game.field);
  startLoop(replacement);
  assert.equal(callbacks.size, 1, 'Only the replacement game schedules frames');

  frame(0);
  frame(20);

  // The retired game remains frozen and its pending launch does not leak.
  near(game.runtimeOptions.elapsedSimulationMs, oldElapsed);
  assert.equal(replacement.pendingLaunch, null);
});

test('resetting the display clock discards stale time without advancing physics', () => {
  const { game, loop, frame } = createDisplayGame();
  frame(0);
  frame(25);
  const elapsedBeforeReset = game.runtimeOptions.elapsedSimulationMs;
  loop.resetClock();

  // A visibility transition must not replay interpolation or simulate
  // the time spent away from the page.
  assert.equal(game.getRenderSample(game.paddle), undefined);
  frame(10000);
  near(game.runtimeOptions.elapsedSimulationMs, elapsedBeforeReset);
});
