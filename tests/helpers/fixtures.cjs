// Browser key codes used by the existing game controller.
const KEY = { LEFT: 37, RIGHT: 39, SPACE: 32, SLOWER: 68, FASTER: 70 };
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 400;

// Express gameplay scenarios in elapsed time, not a hard-coded step count.
function simulateDuration(game, milliseconds) {
  const steps = Math.round(milliseconds / game.runtimeOptions.stepDurationMs);
  for (let step = 0; step < steps; step++) game.update();
}

module.exports = { KEY, CANVAS_WIDTH, CANVAS_HEIGHT, simulateDuration };
