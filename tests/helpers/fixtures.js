// Browser key codes used by the existing game controller.
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 400;

// Express gameplay scenarios in elapsed time, not a hard-coded step count.
function simulateDuration(game, milliseconds) {
  const steps = Math.round(milliseconds / game.runtimeOptions.stepDurationMs);
  for (let step = 0; step < steps; step++) game.update();
}

export { CANVAS_WIDTH, CANVAS_HEIGHT, simulateDuration };
