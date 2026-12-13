export class Tabs {
    buttons;
    constructor() {
        this.buttons = Array.from(document.querySelectorAll('.labels button'));
        for (const button of this.buttons) {
            button.addEventListener('click', () => this.select(button));
        }
        if (this.buttons.length)
            this.select(this.buttons[0]);
    }
    select(selected) {
        for (const button of this.buttons) {
            const active = button === selected;
            button.setAttribute('aria-pressed', String(active));
            const panel = document.getElementById(button.getAttribute('aria-controls') ?? '');
            if (panel)
                panel.hidden = !active;
        }
    }
}
