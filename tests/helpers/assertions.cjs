const assert = require('node:assert/strict');

// Allow for floating-point rounding without requiring identical trajectories
// from future implementations of the physics engine.
function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `Expected ${actual} to be within ${tolerance} of ${expected}`);
}

module.exports = { near };
