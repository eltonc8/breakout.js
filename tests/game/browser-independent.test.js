import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../dist/game/game.js';
import {near} from '../helpers/assertions.js';

test('the simulation advances in Node with a supplied playfield and random source', () => {
  const field = {width: 800, height: 480};
  const game = new Game(field, {random: () => 0.5});
  const replay = new Game(field, {random: () => 0.5});

  const placements = game => game.bricks.filter(brick => brick.powerUp)
    .map(brick => [brick.x, brick.y]);
  assert.ok(placements(game).length > 0);
  assert.deepEqual(placements(game), placements(replay));

  const ball = game.paddle.ball;
  near(ball.y, field.height * 0.9 - ball.radius * 2);
  const initialY = ball.y;
  const initialElapsed = game.runtimeOptions.elapsedSimulationMs;
  game.requestLaunch();
  game.update();

  assert.equal(game.balls[0], ball);
  assert.ok(ball.y < initialY);
  near(game.runtimeOptions.elapsedSimulationMs, initialElapsed + game.runtimeOptions.stepDurationMs);
  near(replay.runtimeOptions.elapsedSimulationMs, initialElapsed);
  assert.equal(replay.balls.length, 0);
});
