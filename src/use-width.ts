import { useEffect, useRef, useState } from 'react';

// The width of an element, kept up to date as it resizes: for charts drawn at their real width.
// Put the ref on the element; the width is 0 until it has been measured.
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
