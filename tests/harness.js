import {GameLoop} from '../dist/game/game-loop.js';
import {drawGame} from '../dist/browser/renderer.js';
import {Brick} from '../dist/entities/brick.js';
import {CircularElement} from '../dist/entities/circle.js';
import {PowerUp} from '../dist/entities/power-up.js';
import {CONFIG} from '../dist/game/config.js';
import {Game} from '../dist/game/game.js';
import {CANVAS_WIDTH, CANVAS_HEIGHT} from './helpers/fixtures.js';

export function createGame(options = {}) {
  let seed = 12345;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const field = {width: CANVAS_WIDTH, height: CANVAS_HEIGHT};

  return {
    Brick,
    CONFIG,
    game: new Game(field, {random, ...options}),
    createBall: options => new CircularElement(field, options),
    createPowerUp: options => new PowerUp(field, options, random),
  };
}

export function createDisplayGame({onEnd, ...options} = {}) {
  const fixture = createGame(options);
  const {game} = fixture;
  let nextId = 0;
  const callbacks = new Map();
  const scheduler = {
    request(callback) {
      callbacks.set(++nextId, callback);
      return nextId;
    },
    cancel(id) {
      callbacks.delete(id);
    },
  };

  const drawnText = [];
  const drawnCircles = [];
  const drawnRectangles = [];
  const noop = () => {};
  const context = {
    beginPath: noop,
    closePath: noop,
    arc: (...args) => drawnCircles.push(args),
    rect: (...args) => drawnRectangles.push(args),
    fill: noop,
    clearRect: () => {
      drawnCircles.length = 0;
      drawnRectangles.length = 0;
    },
    fillText: value => drawnText.push(value),
  };

  const draw = (game, fraction) => drawGame(context, game, fraction);
  function startLoop(game, onEnd) {
    const loop = new GameLoop(game, scheduler, draw, onEnd);
    loop.resume();
    return loop;
  }
  const loop = startLoop(game, onEnd);

  function frame(timestamp) {
    const queued = [...callbacks.values()];
    callbacks.clear();
    for (const callback of queued) callback(timestamp);
  }
  function advance(ms, hz = 60, start = 0) {
    frame(start);
    const count = Math.round((ms * hz) / 1000);
    for (let i = 1; i <= count; i++) frame(start + (i * ms) / count);
  }

  return {
    ...fixture,
    loop,
    startLoop,
    draw: fraction => draw(game, fraction),
    frame,
    advance,
    callbacks,
    drawnText,
    drawnCircles,
    drawnRectangles,
  };
}
