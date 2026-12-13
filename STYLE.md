# Breakout engineering conventions

## Baseline

Apply the principles of Robert C. Martin's *Clean Code* and the
[Google JavaScript Style Guide](https://google.github.io/styleguide/jsguide.html).
For TypeScript source, use the [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html).
Follow idiomatic language conventions unless project requirements justify
an exception.

## Architecture

- Separate physics, gameplay rules, rendering, input and scheduling.
- Keep collision queries non-mutating and physical response explicit.
- Keep browser APIs outside the game, entities and collision modules.
- Route browser input through game operations and give the loop an explicit frame scheduler.
- Render through the read-only game state interface.
- UI controllers should call game operations, not modify internal state.
- Keep gameplay defaults in `src/game/config.ts` and numerical
  tolerances beside their algorithms.
- Preserve zero runtime dependencies and minimal development tooling.

## Physics

- Positions are in pixels, velocities in px/s and acceleration in px/s².
- Distinguish simulation milliseconds from scaled movement seconds.
- Legacy `dx` and `dy` entity fields represent velocity, not displacement.
- Document mathematical assumptions, numerical approximations, error
  bounds and state mutations.
- Benchmark changes affecting simulation performance.

## Testing

- Group tests by concern: game, physics and rendering.
- Use deterministic, independent fixtures and shared numerical assertions.
- Preserve gameplay event ordering during refactoring.
- Run `npm test` and `npm run benchmark`; browser playtesting
  is also required for UI and rendering changes.
