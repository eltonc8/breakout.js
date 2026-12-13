import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createBrickField } from '../dist/entities/brick.js';
import { CircularElement } from '../dist/entities/circle.js';
import { Game } from '../dist/game/game.js';

const rates = [60, 120, 180];
const sampleCount = 7;
const simulatedSeconds = 40;

function measure(physicsHz) {
  const dimensions = { width: 600, height: 400 };
  const game = new Game(dimensions, { physicsHz, difficulty: 2, random: () => 0.5 });
  const field = createBrickField(dimensions);
  const ball = new CircularElement(dimensions, { speed: 400 });

  function sample() {
    let hits = 0;
    const start = performance.now();
    for (let second = 0; second < simulatedSeconds; second++) {
      // Repeat the same mix of approaches through a full field at each
      // rate. Reset outside the physics loop so every run starts alike.
      game.bricks = [...field];
      game.powerUps = [];
      game.score = 0;
      game.result = null;
      game.lives = 3;
      game.paddle.ball = null;
      game.balls = [ball];
      ball.x = 60 + 10 * second;
      ball.y = 170;
      ball.dx = second % 2 === 0 ? 240 : -240;
      ball.dy = -320;

      for (let step = 0; step < physicsHz; step++) game.update();
      hits += game.score;
    }
    assert.ok(hits > 0, 'The fixture must exercise brick collisions');
    return { elapsed: performance.now() - start, hits };
  }

  sample(); // Warm up before taking measurements.
  const samples = Array.from({ length: sampleCount }, sample);
  const median = samples.sort((a, b) => a.elapsed - b.elapsed)[Math.floor(sampleCount / 2)];

  return {
    'Physics Hz': physicsHz,
    'Median update ms per simulated second': (median.elapsed / simulatedSeconds).toFixed(2),
    'Brick hits across fixture': median.hits
  };
}

console.table(rates.map(measure));
