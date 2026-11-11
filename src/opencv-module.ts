import * as opencv from '@techstark/opencv-js';

// OpenCV.js, inside an object. Its export is a promise of the started module. Loaded straight
// with import(), the production build hands that over as a copy that looks like a promise but
// isn't one, and the import fails with "Promise.prototype.then called on incompatible receiver"
// (only in the build: the dev server loads it differently). Inside an object it's just a value,
// and loadOpenCv in opencv.ts waits for the real promise itself.
export const openCvExport: unknown = opencv;
