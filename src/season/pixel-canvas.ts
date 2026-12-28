export type Draw = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dt: number,
) => void;

type Options = {
  scale: number; // screen pixels one canvas pixel takes
  fps: number;
  running: boolean; // false draws one still frame
  draw: Draw;
};

// Draws on a small canvas that CSS shows enlarged, which is what makes the pixels. The frame rate
// is a sprite's, not the screen's, so it costs next to nothing beside the game. The browser stops
// calling it while the window is hidden. Returns the function that ends it.
export function runPixelCanvas(canvas: HTMLCanvasElement, options: Options) {
  const { scale, fps, running, draw } = options;
  const ctx = canvas.getContext('2d')!;

  const frame = (dt: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx, canvas.width, canvas.height, dt);
  };

  const sizes = new ResizeObserver(() => {
    canvas.width = Math.ceil(canvas.clientWidth / scale);
    canvas.height = Math.ceil(canvas.clientHeight / scale);
    frame(0); // resizing a canvas wipes it
  });
  sizes.observe(canvas);

  let request = 0;
  let last = performance.now();
  const loop = (now: number) => {
    request = requestAnimationFrame(loop);
    if (now - last < 1000 / fps - 4) return; // 4 ms: a frame that comes a touch early still counts
    // After a pause (a hidden window), carry on from where it was instead of jumping ahead.
    const dt = Math.min((now - last) / 1000, 0.2);
    last = now;
    frame(dt);
  };
  if (running) request = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(request);
    sizes.disconnect();
  };
}
