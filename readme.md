# Breakout!

An implementation of the classic Breakout game, built with strict TypeScript, native ES modules and HTML5 canvas, with no runtime dependencies.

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

Use Node.js 22 or newer, npm and Python 3. From the repository root run

```sh
npm ci
npm start
```

Open [the local game](http://127.0.0.1:8000/). Browser modules require HTTP.
The start command builds once and serves the repository on loopback.
Run `npm run watch` in a second terminal while editing, then refresh the page.
To play the checked-in build without installing Node packages, run
`python3 -m http.server 8000 --bind 127.0.0.1`.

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

To compare the original overlap-based solver in a developer-created game, pass `{ continuousCollisions: false }` as the second argument to `new Game()`.

#### Paddle momentum
The game empower the user to finely tune the movement of the ball in a realistic manner by calculating an interaction between the ball and the momentum of the paddle. This allows the user to enjoy a challenging, yet intuitive and rich experience of controlling the moveable elements of the game.

## Mathematics
Trigonometry functions are used to provide a beautiful presentation. Power-ups are represented with bricks whose color changes along a continuous spectrum of colors, while the launch mechanics models the periodical swings of a pendulum. All of these elements provide users with a wealthy visual experience.

## Refresh rate and performance

The physics simulation defaults to a fixed 60 Hz timestep. Rendering uses `requestAnimationFrame` and follows the display refresh rate. For a developer-created game, pass `{ physicsHz: 120 }` or `{ physicsHz: 180 }` as the second argument to `new Game()` to compare higher simulation rates. Rendering interpolates moving objects between the previous and current completed physics states, following actual ball contact points at bounces. This adds up to one physics step of visual latency (16.67 ms at 60 Hz) without changing collision calculations. Static bricks, score, and newly spawned or removed objects use the current state. Pause and resume discard stale interpolation history. The paddle acceleration and mouse braking controller retains small local integration substeps no longer than 1/180 second of simulation time, while ball collision searches run at the configured physics rate. Paddle collision sweeps approximate motion between step endpoints. Catch-up after a stall is capped at 100 ms; manual pause and hidden-tab transitions discard elapsed time. Power-up color animation retains its nominal 60 Hz update rate. Extra-ball and paddle-extension effects use simulation time, so they freeze when paused. The animation loop stops when the game ends.

## Development

Read [STYLE.md](STYLE.md) for coding conventions. Start at `src/browser/main.ts`.
Browser controls and Canvas rendering live in `src/browser/`. Game state, the
fixed-step loop and [tuning defaults](src/game/config.ts) live in `src/game/`.
The loop takes a frame scheduler, and the renderer reads the game through a
read-only interface. Entities live in `src/entities/` and swept collisions live
in `src/physics/`.

The game can also run in Node.js. Pass the playfield dimensions to the constructor,
then call `update()` for each fixed simulation step. Pass a `random` function in
the game options to reproduce power-up placement and release speeds.

```js
import {Game} from './dist/game/game.js';

const game = new Game({width: 600, height: 400});
game.requestLaunch();
game.update();
```

TypeScript is the only development package. Run `npm run build` to compile
`src/` into `dist/`. Commit the generated JavaScript alongside source changes
until GitHub Pages builds it automatically. Remove stale outputs when renaming
or deleting modules. Use relative imports with a `.js` extension so the browser
can load them directly.

## Regression tests and benchmark

Run `npm test` for all scenarios or `npm run benchmark` to measure physics at
60, 120 and 180 Hz without rendering. Both commands build first. Tests import
the compiled modules directly. The [harness](tests/harness.js) supplies seeded
randomness to simulation tests. Tests that exercise frame scheduling or
interpolation also supply a fake animation clock and a mock drawing context.

Tests are grouped under `tests/game/`, `tests/physics/` and `tests/rendering/`.
To run one file after building, use
`node --test tests/physics/power-up-motion.test.js`.

For browser checks, launch with Space, steer with the arrows, toggle pause with P,
then start a new game with N. Click the canvas to check pointer launch and steering.
