// Keyboard + mouse state, polled once per frame.
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  mouseX = 0; // NDC
  mouseY = 0;
  mouseDown = false;
  private clicked = false;

  constructor(el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.down.has(k)) this.pressed.add(k);
      this.down.add(k);
      if (k === ' ' || k === 'f1' || k === 'tab') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.down.clear());
    el.addEventListener('mousemove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    });
    el.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouseDown = true;
        this.clicked = true;
      }
    });
    window.addEventListener('mouseup', () => (this.mouseDown = false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(k: string): boolean {
    return this.down.has(k);
  }

  wasPressed(k: string): boolean {
    return this.pressed.has(k);
  }

  wasClicked(): boolean {
    return this.clicked;
  }

  endFrame(): void {
    this.pressed.clear();
    this.clicked = false;
  }

  /** Test hook: simulate key presses. */
  press(k: string): void {
    this.pressed.add(k);
  }
  hold(k: string, on: boolean): void {
    if (on) this.down.add(k);
    else this.down.delete(k);
  }
}
