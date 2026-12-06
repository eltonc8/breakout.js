!(function () {
  if (typeof window.Breakout === "undefined") {
    window.Breakout = {};
  }

  /**
  * by default, time is measured in ms.
  *  for readability reasons, speed is in pixel per s, and,
  *  this code will utilize time / 1000
  */

  Breakout.Game = class Game {
    constructor(options) {
      options = {
        lives: 3,
        paddle: new Breakout.Paddle ({}),
        bricks: Breakout.createBrickField(),
        balls: [],
        powerUps: [],
        score: 0,
        level: 1,
        continuousCollisions: true,
        physicsHz: 180,
        ...options
      };

      this.initialize(options);
    }

    initialize(options) {
      this.lives = options.lives;
      this.paddle = options.paddle;
      this.bricks = options.bricks;
      this.balls = options.balls;
      this.powerUps = options.powerUps;
      this.score = options.score;
      this.continuousCollisions = options.continuousCollisions;
      const physicsHz = Number.isFinite(options.physicsHz) &&
        options.physicsHz >= 10 && options.physicsHz <= 1000
        ? options.physicsHz : 180;
      this.runtimeOptions = {
        ms: 1000 / physicsHz,
        elapsed: 0,
        accel: 1,
        difficulty: options.difficulty || 0.9,
      };

      this.running = false;
      this.scheduler = null;
      this.lastTimestamp = null;
      this.accumulator = 0;
      this.animationAccumulator = 0;
      this.result = null;
      this.pendingLaunch = null;
      this.onEnd = options.onEnd || (() => {});
      this.onFrame = this.frame.bind(this);
      this.addPowerUps();
      this.update();
      this.runActivate();
    }

    addPowerUps() {
      let modBrick;
      this.bricks = Breakout.shuffle(this.bricks);
      for (let i = 0; i < this.bricks.length / 20; i++) {
        modBrick = this.bricks.pop();
        modBrick.addPowerUps({ degree: 120 * (i % 4) });
        this.bricks.unshift(modBrick);
      }
    }

    ballFire() {
      if ( !this.paddle.ball ) return;
      this.paddle.ball.normalizeSpeed();
      this.balls.push( this.paddle.ball );
      this.paddle.ball = null;
      this.pendingLaunch = null;
    }

    ballLoad() {
      this.paddle.ball = new Breakout.CircularElement();
      this.paddle.ballLaunchUpdate(this.runtimeOptions.elapsed);
    }

    scheduleExtraBall() {
      // Repeated pickups keep the existing loaded ball and refresh its deadline.
      if (!this.paddle.ball) this.ballLoad();
      this.pendingLaunch = this.runtimeOptions.elapsed + 2000;
    }

    finish(won) {
      this.result = won;
      this.pendingLaunch = null;
      this.runDeactivate();
      this.onEnd(won);
    }

    recordBrickHits(bricks) {
      if (!bricks.length) return;
      for (const brick of bricks) {
        if (brick.powerUp) this.powerUps.push(brick.powerUp);
      }
      this.score += bricks.length;
      if (this.runtimeOptions.difficulty < 2.0) this.runtimeOptions.difficulty *= 1.01;
      this.removeItemsFrom(bricks, this.bricks);
    }

    // Check power-up catches at the final paddle position. The ball also
    // uses endpoint overlap checks when the discrete solver is selected.
    resolveEndpointOverlaps(activePowerUps) {
      if (!this.continuousCollisions) {
        for (const ball of this.balls) {
          this.paddle.checkCollision(ball);
          this.recordBrickHits(this.bricks.filter(brick => brick.checkCollision(ball)));
        }
      }

      for (const powerUp of activePowerUps) {
        if (this.paddle.checkCollision(powerUp)) {
          powerUp.effect().call(this);
          this.removeItemsFrom([powerUp], this.powerUps);
        }
      }
    }

    checkGameLogics() {
      this.powerUps = this.powerUps.filter(powerUp => powerUp.y <= canvas.height + powerUp.radius);
      if (this.balls.length || this.paddle.ball) {
        var deadBalls = this.balls.filter( function (ball) {
          return ball.y > canvas.height;
        });
        this.removeItemsFrom(deadBalls, this.balls);
      } else if (this.lives) {
        this.runtimeOptions.accel = 1;
        this.lives--;
        this.ballLoad();
      } else {
        return false;
      }

      return true;
    }

    draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      this._allObjects().forEach( function (brick) { brick.draw(); } );

      this.drawStats();
      if (this.result !== null) this.gameEnd(this.result);
    }

    drawStats() {
      ctx.font = "16px Arial";
      ctx.fillStyle = "#FF0";
      ctx.fillText("Score: "+ this.score, 8, 20);
      ctx.fillText("Lives: "+ this.lives, 100, 20);
      if (this.runtimeOptions.accel !== 1) {
        var factor = (this.runtimeOptions.accel).toFixed(2);
        ctx.fillText("Accelerated by: " + factor + "x" , 225, 20);
      }
    }

    // Advance by one fixed physics step, independent of display refresh.
    update() {
      if (this.result !== null) return;
      if (!this.bricks.length) {
        this.finish(true);
        return;
      }
      if (!this.checkGameLogics()) {
        this.finish(false);
        return;
      }
      this.runtimeOptions.elapsed += this.runtimeOptions.ms;
      // Snapshot the active drops. Bricks broken this step release power-ups
      // that start falling and can be collected on the next step.
      const activePowerUps = this.powerUps.flat(Infinity);
      this.advanceActiveObjects(activePowerUps);
      if (this.pendingLaunch !== null &&
          this.runtimeOptions.elapsed + 1e-7 >= this.pendingLaunch) {
        this.ballFire();
      }
      // Preserve the original nominal 60 Hz power-up color animation.
      this.animationAccumulator += this.runtimeOptions.ms;
      while (this.animationAccumulator + 1e-7 >= 1000 / 60) {
        this.animationAccumulator -= 1000 / 60;
        this.bricks.forEach(brick => brick.animate());
      }
      this.resolveEndpointOverlaps(activePowerUps);
    }

    frame(timestamp) {
      if (!this.running) return;
      this.scheduler = null;
      if (this.lastTimestamp === null) {
        this.lastTimestamp = timestamp;
      } else {
        // Bound catch-up to 100 ms after a stall.
        const elapsed = Math.max(0, Math.min(100, timestamp - this.lastTimestamp));
        this.lastTimestamp = timestamp;
        this.accumulator += elapsed;
        const step = this.runtimeOptions.ms;
        while (this.accumulator + 1e-7 >= step && this.result === null) {
          this.update();
          this.accumulator = Math.max(0, this.accumulator - step);
        }
      }
      this.draw();
      if (this.running) this.scheduler = requestAnimationFrame(this.onFrame);
    }

    gameEnd(won) {
      ctx.font = "16px Arial";
      ctx.fillStyle = won ? "#0F0" : "#F00";
      if (won) {
        ctx.fillText("YOU WON!", 260, 300);
      } else {
        ctx.fillText("GAME OVER", 250, 300);
      }
    }

    keyDownCodeHandler(keyCode) {
      if  (keyCode === 68 || keyCode === 70) { //D or F
        this.speedModify(keyCode - 69);
      } else if (keyCode === 32 && this.paddle.ball) {
        this.ballFire();
      } else {
        this.paddle.keyDownCodeHandler(keyCode);
      }
    }

    keyUpCodeHandler(keyCode) {
      this.paddle.keyUpCodeHandler(keyCode);
    }

    // Move the paddle and existing drops first. Then advance each ball
    // with the same movement budget, even if a brick hit raises difficulty.
    advanceActiveObjects(activePowerUps) {
      const movementSeconds = Breakout.movementSecondsForStep(this.runtimeOptions);
      const paddleMotion = this.advancePaddleAndMeasureMotion(movementSeconds);
      for (const powerUp of activePowerUps) powerUp.move(this.runtimeOptions);

      for (const ball of this.balls) {
        if (this.continuousCollisions) {
          const hitBricks = Breakout.advanceBallWithCollisions(
            ball, this.bricks, canvas.width, movementSeconds, paddleMotion);
          this.recordBrickHits(hitBricks);
        } else {
          ball.move(this.runtimeOptions);
        }
      }
    }

    // Capture both paddle edges before and after movement. The collision
    // solver interpolates the edges independently so it can also detect a
    // hit as the paddle grows, shrinks, or reaches a wall during the step.
    advancePaddleAndMeasureMotion(movementSeconds) {
      const paddle = this.paddle;
      const startLeft = paddle.x;
      const startRight = startLeft + paddle.width;
      paddle.move(this.runtimeOptions);
      if (movementSeconds <= 0) return null;

      return {
        left: startLeft,
        right: startRight,
        top: paddle.y,
        bottom: paddle.y + paddle.height,
        leftSpeed: (paddle.x - startLeft) / movementSeconds,
        rightSpeed: (paddle.x + paddle.width - startRight) / movementSeconds
      };
    }

    mouseMoveHandler(relativeX) {
      this.paddle.mouseMoveHandler(relativeX);
    }

    removeItemsFrom(items, collection) {
      items.forEach( function (item) {
        var idx = collection.indexOf(item);
        if (idx >= 0) collection.splice(idx, 1);
      });
    }

    runActivate() {
      if (this.running || this.result !== null) return;
      this.running = true;
      this.lastTimestamp = null;
      this.accumulator = 0;
      this.scheduler = requestAnimationFrame(this.onFrame);
    }

    runDeactivate() {
      this.running = false;
      if (this.scheduler !== null) cancelAnimationFrame(this.scheduler);
      this.scheduler = null;
      this.lastTimestamp = null;
      this.accumulator = 0;
    }

    speedModify(val) {
      //should accept only +1 / -1
      var modification = val / 4;
      this.runtimeOptions.accel = (this.runtimeOptions.accel + modification);
      this.runtimeOptions.accel = Math.max(1, Math.min(2, this.runtimeOptions.accel));
    }

    _allObjects() {
      return this.bricks.concat(this.paddle, this._circularObjs());
    }

    _circularObjs() {
      return this.balls.concat(this.powerUps.flat(Infinity));
    }
  };
})();
