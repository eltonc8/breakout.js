import {RectElement, type RectOptions} from './rectangle.js';
import {PowerUp, type PowerUpOptions} from './power-up.js';
import {canvas} from '../browser/canvas.js';
import {hex} from '../game/utils.js';
interface FieldOptions extends RectOptions {
  wallPadding: number;
  brickPadding: number;
  columnCount: number;
  rowCount: number;
  width: number;
  height: number;
  skip?: boolean;
  set: Brick[];
  pattern?: (field: FieldOptions, row: number, column: number) => void;
}
export class Brick extends RectElement {
  powerUp?: PowerUp;

  constructor(options: RectOptions = {}) {
    super({x: 0, y: 0, dx: 0, width: 100, height: 10, color: '#0F0', ...options});
  }

  addPowerUps(options: PowerUpOptions) {
    this.powerUp = new PowerUp({
      ...options,
      x: this.x + this.width / 2,
      y: this.y + this.height / 2,
    });
  }

  animate() {
    if (this.powerUp) this.powerUp.updateAttachedBrickColor(this);
  }
}

export function createBrickField(input: Partial<FieldOptions> = {}) {
  const options: FieldOptions = {
    width: 0,
    wallPadding: 30,
    brickPadding: 5,
    columnCount: 12,
    rowCount: 6,
    height: 10,
    pattern: classicRainbow,
    set: [],
    ...input,
  };
  options.width =
    canvas.width - 2 * options.wallPadding - (options.columnCount - 1) * options.brickPadding;
  options.width = options.width / options.columnCount;

  for (let column = 0; column < options.columnCount; column++) {
    for (let row = 0; row < options.rowCount; row++) {
      if (options.pattern) options.pattern(options, row, column);
      if (options.skip) continue;
      options.x = options.wallPadding + column * (options.width + options.brickPadding);
      options.y = options.wallPadding + row * (options.height + options.brickPadding);
      options.set.push(new Brick(options));
    }
  }

  return options.set;
}

function classicRainbow(options: FieldOptions, row: number) {
  const period = (2 * Math.PI) / options.rowCount;
  const red = (255 / 2) * (1 + Math.cos(row * period));
  const green = (255 / 2) * (1 + Math.cos(row * period + (Math.PI * 4) / 3));
  const blue = (255 / 2) * (1 + Math.cos(row * period + (Math.PI * 2) / 3));
  options.color = '#' + hex(red) + hex(green) + hex(blue);
}
