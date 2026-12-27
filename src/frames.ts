// ?frames: a graph of the time between frames, to see on a device what its frame rate is doing.

const N = 240;

export class FrameGraph {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly text: HTMLElement;
  private readonly gaps = new Float32Array(N);
  private readonly work = new Float32Array(N);
  private at = 0;
  private shownAt = 0;

  constructor(parent: HTMLElement) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;padding:6px;border-radius:6px;background:rgba(0,0,0,.7);color:#fff;font:11px/1.35 monospace;pointer-events:none;white-space:pre';
    const canvas = document.createElement('canvas');
    canvas.width = N;
    canvas.height = 70;
    canvas.style.display = 'block';
    this.text = document.createElement('div');
    box.append(canvas, this.text);
    parent.appendChild(box);
    this.ctx = canvas.getContext('2d')!;
  }

  /** `gap`: ms since the frame before; `work`: ms this frame took to prepare; `info`: what else to show. */
  frame(now: number, gap: number, work: number, info: string): void {
    this.gaps[this.at] = gap;
    this.work[this.at] = work;
    this.at = (this.at + 1) % N;
    if (now - this.shownAt < 250) return;
    this.shownAt = now;
    const { ctx } = this;
    ctx.clearRect(0, 0, N, 70);
    let sum = 0;
    let max = 0;
    let min = Infinity;
    for (let i = 0; i < N; i++) {
      const j = (this.at + i) % N;
      const g = this.gaps[j];
      sum += g;
      max = Math.max(max, g);
      if (g > 0) min = Math.min(min, g);
      // 1 px a ms, up to 70 ms.
      ctx.fillStyle = g > 25 ? '#ff5d5d' : g > 18 ? '#f2c84b' : '#6fdc8c';
      ctx.fillRect(i, 70 - Math.min(70, g), 1, Math.min(70, g));
      ctx.fillStyle = '#3aa0ff';
      ctx.fillRect(i, 70 - Math.min(70, this.work[j]), 1, 1);
    }
    const mean = sum / N;
    this.text.textContent = `${(1000 / mean).toFixed(0)} fps · gap ${min.toFixed(1)}–${max.toFixed(1)} ms · mean ${mean.toFixed(1)}\n${info}`;
  }
}
