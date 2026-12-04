(() => {
  window.Breakout = window.Breakout || {};

  class View {
    constructor() {
      this.pauseButton = document.querySelector(".pause-toggle");
      document.querySelector(".buttons").addEventListener("click", event => {
        const button = event.target.closest("[data-key-code]");
        if (button) this.handleCode(Number(button.dataset.keyCode));
      });
      canvas.addEventListener("pointerdown", event => {
        this.mouseMoveHandler(event);
        this.handleCode(32);
      });
      canvas.addEventListener("pointermove", event => this.mouseMoveHandler(event));
      document.addEventListener("keydown", event => {
        const code = View.keyCodes[event.code];
        if (!code) return;
        event.preventDefault();
        if (event.repeat && ![37, 39].includes(code)) return;
        this.handleCode(code);
      });
      document.addEventListener("keyup", event => {
        const code = View.keyCodes[event.code];
        if (code === 37 || code === 39) this.game.keyUpCodeHandler(code);
      });
      window.addEventListener("blur", () => {
        this.game.paddle.thrust = 0;
        this.game.paddle._mouseTarget = 0;
      });
      document.addEventListener("visibilitychange", () => {
        if (this.game) {
          this.game.lastTimestamp = null;
          this.game.accumulator = 0;
        }
      });
      this.newGame();
    }

    handleCode(code) {
      if (code === 78) this.newGame();
      else if (code === 80) this.pauseToggle();
      else if (this.game.running) this.game.keyDownCodeHandler(code);
    }

    mouseMoveHandler(event) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width) this.game.mouseMoveHandler((event.clientX - rect.left) * canvas.width / rect.width);
    }

    newGame() {
      if (this.game) this.game.runDeactivate();
      this.game = new Breakout.Game({
        onEnd: () => { this.pauseButton.textContent = "Game finished"; }
      });
      this.pauseButton.textContent = "Pause [P]";
    }

    pauseToggle() {
      if (this.game.result !== null) return;
      if (this.game.running) {
        this.game.runDeactivate();
        this.pauseButton.textContent = "Resume [P]";
      } else {
        this.game.runActivate();
        this.pauseButton.textContent = "Pause [P]";
      }
    }
  }

  View.keyCodes = Object.freeze({
    Space: 32, ArrowLeft: 37, ArrowRight: 39,
    KeyD: 68, KeyF: 70, KeyN: 78, KeyP: 80
  });
  Breakout.View = View;
})();
