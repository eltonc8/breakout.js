(() => {
  window.Breakout = window.Breakout || {};

  // Gameplay tuning is centralized here. Numerical tolerances remain
  // beside the algorithms that use them. All values are defaults.
  Breakout.CONFIG = Object.freeze({
    physics: Object.freeze({
      updateRateHz: 60,
      paddleIntegrationRateHz: 180,
      colorAnimationRateHz: 60,
      maxCatchUpMs: 100,
    }),
    game: Object.freeze({
      initialLives: 3,
      initialDifficulty: 0.9,
      difficultyIncreaseFactor: 1.01,
      difficultyIncreaseThreshold: 2,
      minSpeedMultiplier: 1,
      maxSpeedMultiplier: 2,
      speedMultiplierIncrement: 0.25,
      bricksPerPowerUp: 20,
    }),
    ball: Object.freeze({
      speedPxPerSecond: 200,
      paddleMomentumTransfer: 0.2,
    }),
    paddle: Object.freeze({
      widthPx: 60,
      heightPx: 8,
      maxSpeedPxPerSecond: 150000,
      thrustCoefficient: 2100,
      dragCoefficient: 800,
      extensionWidthMultiplier: 2,
      extensionRatePxPerSecond: 20,
    }),
    powerUp: Object.freeze({
      initialDownwardSpeedPxPerSecond: 50,
      gravityPxPerSecondSquared: 50,
      releaseVariationPxPerSecond: 25,
      extraBallLaunchDelayMs: 2000,
      paddleExtensionDurationMs: 60000,
    }),
  });
})();
