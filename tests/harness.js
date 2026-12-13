import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import {fileURLToPath} from 'node:url';

// Cache source text only. Each game needs a fresh module graph so its
// canvas, animation callbacks and seeded random sequence stay independent.
const sources = new Map();
async function loadGameModules(context) {
  const modules = new Map();
  function load(filename) {
    if (!sources.has(filename)) sources.set(filename, fs.readFileSync(filename, 'utf8'));
    if (!modules.has(filename)) {
      modules.set(
        filename,
        new vm.SourceTextModule(sources.get(filename), {
          identifier: filename,
          context,
        }),
      );
    }
    return modules.get(filename);
  }
  const entry = load(fileURLToPath(new URL('./helpers/modules.js', import.meta.url)));
  await entry.link((specifier, parent) =>
    load(path.resolve(path.dirname(parent.identifier), specifier)),
  );
  await entry.evaluate();
  return entry.namespace;
}

export async function createGame(options = {}) {
  let seed = 12345,
    nextId = 0;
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
  const canvas = {width: 600, height: 400, getContext: () => context};
  const sandbox = {
    Math: math,
    document: {querySelector: selector => (selector === '#breakout' ? canvas : null)},
    requestAnimationFrame: fn => {
      callbacks.set(++nextId, fn);
      return nextId;
    },
    cancelAnimationFrame: id => callbacks.delete(id),
  };
  const modules = await loadGameModules(vm.createContext(sandbox));
  const game = new modules.Game(options);
  function frame(timestamp) {
    const queued = [...callbacks.values()];
    callbacks.clear();
    for (const fn of queued) fn(timestamp);
  }
  function advance(ms, hz = 60, start = 0) {
    frame(start);
    const count = Math.round((ms * hz) / 1000);
    for (let i = 1; i <= count; i++) frame(start + (i * ms) / count);
  }
  return {
    ...modules,
    game,
    frame,
    advance,
    callbacks,
    drawnText,
    drawnCircles,
    drawnRectangles,
  };
}
