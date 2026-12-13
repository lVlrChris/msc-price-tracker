type OpenCv = typeof import('@techstark/opencv-js');

let loading: Promise<OpenCv> | null = null;

// OpenCV.js is a 13 MB WebAssembly build, so it's only downloaded and started
// the first time something needs it, and then reused.
export function loadOpenCv(): Promise<OpenCv> {
  loading ??= (async () => {
    // Through opencv-module.ts, not import('@techstark/opencv-js'): see there why.
    const { openCvExport } = await import('./opencv-module');
    // The package's export: a promise of the module (await gives the module), or the module.
    const exported = (openCvExport as { default?: unknown }).default ?? openCvExport;
    const cv = (await exported) as OpenCv;
    if ('Mat' in cv) return cv;
    await new Promise<void>((resolve) => {
      (cv as unknown as { onRuntimeInitialized: () => void }).onRuntimeInitialized = resolve;
    });
    return cv;
  })();
  return loading;
}
