!(function () {
  if (typeof window.Breakout === "undefined") {
    window.Breakout = {};
  }

  const Brick = Breakout.Brick = class Brick extends Breakout.RectElement {
    constructor(options) {
      super({x: 0, y: 0, dx: 0, width: 100, height: 10, color: "#0F0", ...options});
    }

    addPowerUps(options) {
      options.x = this.x + this.width/2;
      options.y = this.y + this.height/2;
      this.powerUp = new Breakout.PowerUp(options);
    }

    draw() {
      if (this.powerUp) this.powerUp.powerUpEffect(this);
      super.draw();
    }
  };

  Breakout.createBrickField = function (options) {
    options = {
      wall_padding: 30,
      brick_padding: 5,
      col_count: 12,
      row_count: 6,
      height: 10,
      pattern: classicRainbow,
      set: [],
      ...options
    };
    options.width = canvas.width - (2 * options.wall_padding)
                    - (options.col_count - 1) * options.brick_padding;
    options.width = options.width / options.col_count;

    for (let c = 0; c < options.col_count; c++) {
      for (let r = 0; r < options.row_count; r++) {
        if (options.pattern) options.pattern(options, r, c);
        if (options.skip) continue;
        options.x = options.wall_padding + c * (options.width + options.brick_padding);
        options.y = options.wall_padding + r * (options.height + options.brick_padding);
        options.set.push( new Brick(options) );
      }
    }

    return options.set;
  };

  function classicRainbow(options, r, c) {
      var period = 2 * Math.PI / options.row_count ;
      var red   = 255 / 2 * (1 + Math.cos( r * period ) );
      var green = 255 / 2 * (1 + Math.cos( r * period + Math.PI * 4 / 3) );
      var blue  = 255 / 2 * (1 + Math.cos( r * period + Math.PI * 2 / 3) );
      options.color = "#" + Breakout.hex(red) + Breakout.hex(green) + Breakout.hex(blue);
  }
})();
