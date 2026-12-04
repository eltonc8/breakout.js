(() => {
  window.Breakout = window.Breakout || {};
  Breakout.Tabs = class Tabs {
    constructor() {
      this.labels = Array.from(document.querySelectorAll(".labels label"));
      this.index = -1;
      for (const label of this.labels) {
        label.addEventListener("mouseenter", () => {
          clearTimeout(this.timer);
          label.click();
        });
        label.addEventListener("click", () => {
          if (!this.automatic) clearTimeout(this.timer);
        });
      }
      this.schedule();
    }

    schedule() {
      this.index = (this.index + 1) % this.labels.length;
      this.automatic = true;
      this.labels[this.index].click();
      this.automatic = false;
      this.timer = setTimeout(() => this.schedule(), 5000);
    }
  };
})();
