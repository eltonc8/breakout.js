import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../harness.js';

test('a fast falling power-up cannot tunnel through the paddle', async () => {
  const { PowerUp, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  const paddle = game.paddle;
  const initialLives = game.lives;
  const drop = new PowerUp({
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

test('a moving paddle can intercept a falling power-up between endpoints', async () => {
  const { PowerUp, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };
  const initialLives = game.lives;
  game.powerUps.push(new PowerUp({ degree: 120, x: 265, y: 340, dy: 2400 }));

  // The paddle moves under the drop while it crosses the paddle height.
  game.update();
  assert.equal(game.lives, initialLives + 1);
  assert.equal(game.powerUps.length, 0);
});

test('a falling power-up outside the moving paddle sweep is not collected', async () => {
  const { PowerUp, game } = await createGame({ physicsHz: 60, difficulty: 1 });
  game.paddle.x = 200;
  game.paddle.move = () => { game.paddle.x += 30; };
  const initialLives = game.lives;
  const drop = new PowerUp({ degree: 120, x: 195, y: 340, dy: 2400 });
  game.powerUps.push(drop);

  // The paddle moves away from this trajectory. Crossing its height alone
  // is not enough to collect the drop.
  game.update();
  assert.equal(game.lives, initialLives);
  assert.ok(game.powerUps.includes(drop));
});
