const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scripts = [
  "breakout_config",
  "breakout_utils",
  "breakout_circular_element",
  "breakout_power_up",
  "breakout_rect_element",
  "breakout_paddle",
  "breakout_brick",
  "breakout_collision",
  "breakout"
];
const source = scripts.map(name => fs.readFileSync(
  path.join(__dirname, '..', 'js', name + '.js'), 'utf8')).join('\n');

function createGame(options = {}) {
  let seed = 12345, nextId = 0;
  const callbacks = new Map();
  const drawnText = [];
  const drawnCircles = [];
  const drawnRectangles = [];
  const math = Object.create(Math);
  math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const noop = () => {};
  const sandbox = {
    Math: math,
    canvas: {width: 600, height: 400},
    ctx: {beginPath: noop, closePath: noop, arc: (...args) => drawnCircles.push(args), rect: (...args) => drawnRectangles.push(args),
      fill: noop, clearRect: () => { drawnCircles.length = 0; drawnRectangles.length = 0; }, fillText: value => drawnText.push(value)},
    requestAnimationFrame: fn => {
      callbacks.set(++nextId, fn);
      return nextId;
    },
    cancelAnimationFrame: id => callbacks.delete(id)
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, {filename: 'breakout-browser-scripts.js'});
  const B = sandbox.Breakout;
  const game = new B.Game(options);
  function frame(timestamp) {
    const queued = [...callbacks.values()];
    callbacks.clear();
    for (const fn of queued) fn(timestamp);
  }
  function advance(ms, hz = 60, start = 0) {
    frame(start);
    const count = Math.round(ms * hz / 1000);
    for (let i = 1; i <= count; i++) frame(start + i * ms / count);
  }
  return {B, game, frame, advance, callbacks, drawnText, drawnCircles, drawnRectangles};
}
module.exports = {createGame};
