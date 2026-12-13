import { RectElement } from './rectangle.js';
import { PowerUp } from './power-up.js';
import { canvas } from '../browser/canvas.js';
import { hex } from '../game/utils.js';
export class Brick extends RectElement {
    powerUp;
    constructor(options = {}) {
        super({ x: 0, y: 0, dx: 0, width: 100, height: 10, color: '#0F0', ...options });
    }
    addPowerUps(options) {
        this.powerUp = new PowerUp({
            ...options,
            x: this.x + this.width / 2,
            y: this.y + this.height / 2,
        });
    }
    animate() {
        if (this.powerUp)
            this.powerUp.updateAttachedBrickColor(this);
    }
}
export function createBrickField(input = {}) {
    const options = {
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
            if (options.pattern)
                options.pattern(options, row, column);
            if (options.skip)
                continue;
            options.x = options.wallPadding + column * (options.width + options.brickPadding);
            options.y = options.wallPadding + row * (options.height + options.brickPadding);
            options.set.push(new Brick(options));
        }
    }
    return options.set;
}
function classicRainbow(options, row) {
    const period = (2 * Math.PI) / options.rowCount;
    const red = (255 / 2) * (1 + Math.cos(row * period));
    const green = (255 / 2) * (1 + Math.cos(row * period + (Math.PI * 4) / 3));
    const blue = (255 / 2) * (1 + Math.cos(row * period + (Math.PI * 2) / 3));
    options.color = '#' + hex(red) + hex(green) + hex(blue);
}
