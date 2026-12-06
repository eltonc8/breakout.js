(() => {
  window.Breakout = window.Breakout || {};

  // Convert a fixed simulation step into movement time. Speed controls
  // and difficulty scale travel while the simulation clock uses raw ms.
  Breakout.movementSecondsForStep = function ({ stepDurationMs, speedMultiplier, difficulty }) {
    return stepDurationMs * speedMultiplier * difficulty / 1000;
  };

  // Fisher-Yates shuffle: returns a new array without modifying the input.
  Breakout.shuffle = function (items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  Breakout.hex = function (num) {
    return Math.floor(Math.max(0, Math.min(255, num)))
      .toString(16).padStart(2, "0");
  };
})();
