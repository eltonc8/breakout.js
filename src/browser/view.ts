(() => {
  window.Breakout = window.Breakout || {};

  class View {
    constructor() {
      this.pauseButton = document.querySelector(".pause-toggle");
      this.status = document.getElementById("game-status");
      this.registerButtonControls();
      this.registerPointerControls();
      this.registerKeyboardControls();
      this.registerPageLifecycleHandlers();
      this.newGame();
    }

    registerButtonControls() {
      document.querySelector(".buttons").addEventListener("click", event => {
        const button = event.target.closest("[data-key-code]");
        if (button) this.handleCode(Number(button.dataset.keyCode));
      });
    }

    registerPointerControls() {
      canvas.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(event.pointerId);
        this.mouseMoveHandler(event);
        this.handleCode(32);
      });
      canvas.addEventListener("pointermove", event => {
        if (event.isPrimary && (event.pointerType === "mouse" || canvas.hasPointerCapture(event.pointerId))) {
          this.mouseMoveHandler(event);
        }
      });
    }

    registerKeyboardControls() {
      document.addEventListener("keydown", event => {
        const code = View.keyCodes[event.code];
        if (!code || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [contenteditable]")) return;
        event.preventDefault();
        if (event.repeat && ![37, 39].includes(code)) return;
        this.handleCode(code);
      });
      document.addEventListener("keyup", event => {
        const code = View.keyCodes[event.code];
        if (code === 37 || code === 39) this.game.keyUpCodeHandler(code);
      });
    }

    registerPageLifecycleHandlers() {
      window.addEventListener("blur", () => {
        this.game.releasePlayerControls();
      });
      document.addEventListener("visibilitychange", () => {
        if (this.game) {
          this.game.resetSimulationClock();
        }
      });
    }

    handleCode(code) {
      if (code === 78) this.newGame();
      else if (code === 80) this.pauseToggle();
      else if (this.game.running) this.game.keyDownCodeHandler(code);
    }

    mouseMoveHandler(event) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width && this.game.running) {
        const x = (event.clientX - rect.left) * canvas.width / rect.width;
        this.game.mouseMoveHandler(Math.max(0, Math.min(canvas.width, x)));
      }
    }

    newGame() {
      if (this.game) this.game.pauseSimulation();
      this.game = new Breakout.Game({
        onEnd: won => {
          this.pauseButton.textContent = "Game finished";
          this.pauseButton.disabled = true;
          this.status.textContent = won ? "You won!" : "Game over";
        }
      });
      this.pauseButton.disabled = false;
      this.pauseButton.textContent = "Pause [P]";
      this.status.textContent = "New game";
    }

    pauseToggle() {
      if (this.game.result !== null) return;
      if (this.game.running) {
        this.game.pauseSimulation();
        this.pauseButton.textContent = "Resume [P]";
        this.status.textContent = "Paused";
      } else {
        this.game.resumeSimulation();
        this.pauseButton.textContent = "Pause [P]";
        this.status.textContent = "Resumed";
      }
    }
  }

  View.keyCodes = Object.freeze({
    Space: 32, ArrowLeft: 37, ArrowRight: 39,
    KeyD: 68, KeyF: 70, KeyN: 78, KeyP: 80
  });
  Breakout.View = View;
})();
