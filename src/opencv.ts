type OpenCv = typeof import('@techstark/opencv-js');

let loading: Promise<OpenCv> | null = null;

// OpenCV.js is a 13 MB WebAssembly build, so it's only downloaded and started
// the first time something needs it, and then reused.
export function loadOpenCv(): Promise<OpenCv> {
  loading ??= (async () => {
    const mod = await import('@techstark/opencv-js');
    const cv = ((mod as { default?: unknown }).default ?? mod) as OpenCv | Promise<OpenCv>;
    if (cv instanceof Promise) return await cv;
    if ('Mat' in cv) return cv;
    await new Promise<void>((resolve) => {
      (cv as unknown as { onRuntimeInitialized: () => void }).onRuntimeInitialized = resolve;
    });
    return cv;
  })();
  return loading;
}
