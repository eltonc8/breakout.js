import { Game } from '../game/game.js';
import { GameLoop } from '../game/game-loop.js';
import { canvas, ctx } from './canvas.js';
import { drawGame } from './renderer.js';
const frames = {
    request: callback => window.requestAnimationFrame(callback),
    cancel: handle => window.cancelAnimationFrame(handle),
};
export class View {
    static keyCodes = Object.freeze({
        Space: 32,
        ArrowLeft: 37,
        ArrowRight: 39,
        KeyD: 68,
        KeyF: 70,
        KeyN: 78,
        KeyP: 80,
    });
    loop;
    pauseButton;
    status;
    constructor() {
        const pauseButton = document.querySelector('.pause-toggle');
        const status = document.getElementById('game-status');
        if (!pauseButton || !status)
            throw new Error('Missing game controls');
        this.pauseButton = pauseButton;
        this.status = status;
        this.registerButtonControls();
        this.registerPointerControls();
        this.registerKeyboardControls();
        this.registerPageLifecycleHandlers();
        this.loop = this.createLoop();
    }
    registerButtonControls() {
        document.querySelector('.buttons')?.addEventListener('click', event => {
            if (!(event.target instanceof Element))
                return;
            const button = event.target.closest('[data-key-code]');
            if (button)
                this.handleCode(Number(button.dataset.keyCode));
        });
    }
    registerPointerControls() {
        canvas.addEventListener('pointerdown', event => {
            if (!event.isPrimary || event.button !== 0)
                return;
            canvas.focus({ preventScroll: true });
            canvas.setPointerCapture(event.pointerId);
            this.mouseMoveHandler(event);
            this.handleCode(32);
        });
        canvas.addEventListener('pointermove', event => {
            if (event.isPrimary &&
                (event.pointerType === 'mouse' || canvas.hasPointerCapture(event.pointerId))) {
                this.mouseMoveHandler(event);
            }
        });
    }
    registerKeyboardControls() {
        document.addEventListener('keydown', event => {
            const code = View.keyCodes[event.code];
            if (!code || event.ctrlKey || event.metaKey || event.altKey)
                return;
            if (event.target instanceof Element &&
                event.target.closest('button, a, input, select, textarea, [contenteditable]'))
                return;
            event.preventDefault();
            if (event.repeat && ![37, 39].includes(code))
                return;
            this.handleCode(code);
        });
        document.addEventListener('keyup', event => {
            const code = View.keyCodes[event.code];
            if (code === 37 || code === 39)
                this.loop.game.stopSteeringPaddle();
        });
    }
    registerPageLifecycleHandlers() {
        window.addEventListener('blur', () => {
            this.loop.game.releasePlayerControls();
        });
        document.addEventListener('visibilitychange', () => {
            this.loop.resetClock();
        });
    }
    handleCode(code) {
        if (code === 78) {
            this.loop.pause();
            this.loop = this.createLoop();
        }
        else if (code === 80)
            this.pauseToggle();
        else if (this.loop.running) {
            const game = this.loop.game;
            if (code === 32)
                game.requestLaunch();
            else if (code === 37 || code === 39)
                game.steerPaddle(code === 37 ? -1 : 1);
            else if (code === 68 || code === 70)
                game.adjustGameSpeedMultiplier(code - 69);
        }
    }
    mouseMoveHandler(event) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width && this.loop.running) {
            const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
            this.loop.game.targetPaddle(Math.max(0, Math.min(canvas.width, x)));
        }
    }
    createLoop() {
        this.pauseButton.disabled = false;
        this.pauseButton.textContent = 'Pause [P]';
        this.status.textContent = 'New game';
        const loop = new GameLoop(new Game(canvas), frames, (game, fraction) => drawGame(ctx, game, fraction), won => {
            this.pauseButton.textContent = 'Game finished';
            this.pauseButton.disabled = true;
            this.status.textContent = won ? 'You won!' : 'Game over';
        });
        loop.resume();
        return loop;
    }
    pauseToggle() {
        if (this.loop.game.result !== null)
            return;
        if (this.loop.running) {
            this.loop.pause();
            this.pauseButton.textContent = 'Resume [P]';
            this.status.textContent = 'Paused';
        }
        else {
            this.loop.resume();
            this.pauseButton.textContent = 'Pause [P]';
            this.status.textContent = 'Resumed';
        }
    }
}
