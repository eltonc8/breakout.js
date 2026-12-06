# Breakout!

An implementation of the classic Breakout game, built on native JavaScript and HTML5 canvas, with no runtime dependencies.

- [live demo](https://eltonc8.github.io/breakout.js)
- [inspiration](https://en.wikipedia.org/wiki/Breakout_(video_game))

![Elton's Breakout.js](./img/image.png)

### Highlights:

* Game is implemented with physics-engine to provide a rich experience.
* Paddle has smooth acceleration and deceleration, with two control methods:
  * Left/right buttons.
  * Mouse control
* Paddle can impart momentum onto the ball based on the speed of the paddle.
* Ball-object collisions are calculated with vector algebra, resulting in realistic reflections at the corners.
* Game mechanics use a fixed 60 Hz simulation timestep, independent of display refresh rate.
* Underlying code is beautifully organized into subclasses and reused, providing DRY and effective code.
* Power-ups add to the game experience.

## Run locally

Open `index.html` directly in a browser. No server, network access, or build step is required.

## Power-up

Drops start with a downward speed of 50 px/s, plus a uniform random variation of ±25 × the difficulty at release. Gravity adds 50 px/s² in movement time. The existing difficulty and speed controls scale the movement clock. Power-up velocity is integrated analytically; the default 60 Hz physics rate does not change the free-fall trajectory.
![Elton's Breakout.js](./img/powerup_extraball.gif)
Red: gives you an extra ball. Automatically launched in two seconds!

![Elton's Breakout.js](./img/powerup_extralife.gif)
Green: gives you an extra life!

![Elton's Breakout.js](./img/powerup_longpaddle.gif)
Blue: Gradually doubles your paddle's width, then shrinks it after 60 seconds of active game time. Repeated pickups refresh the duration.

![Elton's Breakout.js](./img/powerup_wildcard.gif)
Wildcard: Hit the brick at the right moment to get one of the above!

## Physics-engine

### Paddle
![Paddle launch](./img/paddle_launch.gif)

The position of the paddle is calculated based on acceleration per unit time (v = at). As a result, user experience smooth and continuous movements of the paddle, providing realistic but at-times-challenging feeling of momentum.

The mouse provides an intuitive method to control the paddle. While the game limits maximum acceleration and speed, calculations are made for the user to decelerate the paddle to the position of the mouse. However, the user can also use the arrow keys for a greater challenge.

### Ball
The ball intuitively responds to paddle and bricks in two ways. Empowered by thoughtful equations, the game provides an engaging environment where the user and game elements can interact in a responsive environment where minute details matter.

#### Corner bounces
During each physics step, the engine finds the first contact between a moving ball and a wall or stationary brick. It reflects the velocity using the surface normal at that contact, including the curved path around a brick corner, and checks for further impacts during the remaining time. For the paddle, the engine sweeps against both moving edges, including during extension. Power-ups accelerate downward and are swept against the moving paddle for collection. The collection sweep uses short parabolic chords with a maximum deviation of 0.005 pixels per chord. The legacy solver retains endpoint overlap checks.

To compare the original overlap-based solver in a developer-created game, pass `{ continuousCollisions: false }` to `new Breakout.Game()`.

#### Paddle momentum
The game empower the user to finely tune the movement of the ball in a realistic manner by calculating an interaction between the ball and the momentum of the paddle. This allows the user to enjoy a challenging, yet intuitive and rich experience of controlling the moveable elements of the game.

## Mathematics
Trigonometry functions are used to provide a beautiful presentation. Power-ups are represented with bricks whose color changes along a continuous spectrum of colors, while the launch mechanics models the periodical swings of a pendulum. All of these elements provide users with a wealthy visual experience.

## Refresh rate and performance

The physics simulation defaults to a fixed 60 Hz timestep. Rendering uses `requestAnimationFrame` and follows the display refresh rate. For a developer-created game, pass `{ physicsHz: 120 }` or `{ physicsHz: 180 }` to `new Breakout.Game()` to compare higher simulation rates. Rendering interpolates moving objects between the previous and current completed physics states, following actual ball contact points at bounces. This adds up to one physics step of visual latency (16.67 ms at 60 Hz) without changing collision calculations. Static bricks, score, and newly spawned or removed objects use the current state. Pause and resume discard stale interpolation history. The paddle acceleration and mouse braking controller retains small local integration substeps no longer than 1/180 second of simulation time, while ball collision searches run at the configured physics rate. Paddle collision sweeps approximate motion between step endpoints. Catch-up after a stall is capped at 100 ms; manual pause and hidden-tab transitions discard elapsed time. Power-up color animation retains its nominal 60 Hz update rate. Extra-ball and paddle-extension effects use simulation time, so they freeze when paused. The animation loop stops when the game ends.

## Organized Code

Underlying code is beautifully organized into classes. Usage of class is an effective application of the principle "Don't Repeat Yourself" or DRY code. Elements with similar behaviors share identical methods via inheritance of prototype methods. Bricks and paddles share rectangle behavior, and balls and power-ups share circular element behavior. Native classes, array methods and object spread keep the implementation readable without external libraries. Such designs provide easier code-reading experiences and permit more effective addition of new features. ... and more features may be implemented in the future!

## Development conventions

See [STYLE.md](STYLE.md) for the project coding standard. Gameplay defaults live in `js/breakout_config.js`.

## Regression tests

With Node.js 22 or newer, run `node --test` from the repository root. No package installation is required. Tests execute the same browser scripts in an isolated VM with a deterministic random seed, fake animation clock and mocked canvas. They cover engine behavior, not real browser layout, pointer events or pixel rendering.

Tests are grouped by concern under `tests/game/`, `tests/physics/`, and
`tests/rendering/`. Shared fixtures and numerical assertions live in
`tests/helpers/`; `tests/harness.cjs` provides the common browser simulation.
To run a single concern, for example, use
`node --test tests/physics/power-up-motion.test.cjs`.

Run `node benchmarks/physics.cjs` to compare physics update times and brick hits at 60, 120, and 180 Hz using a deterministic Node fixture. The benchmark excludes rendering.
