import { useLayoutEffect, useRef, type RefObject } from 'react';

const SLIDE: KeyframeAnimationOptions = {
  duration: 260,
  easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
};

// Lets a list's rows slide to their new places, so you can follow which one moved. The browser puts
// them there at once; this measures how far each one jumped, and plays that distance back as an
// animation of its transform, which moves no other element. `order` is the rows' keys, the same as
// each row's data-key.
export function useSlidingRows(list: RefObject<HTMLElement | null>, order: string[]) {
  const tops = useRef(new Map<string, number>());
  const key = order.join('\n');

  // Before the browser paints, so the rows are never seen in their new places first.
  useLayoutEffect(() => {
    const before = tops.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const after = new Map<string, number>();
    for (const row of list.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []) {
      const name = row.dataset.key!;
      after.set(name, row.offsetTop);
      const moved = (before.get(name) ?? row.offsetTop) - row.offsetTop;
      if (moved === 0 || still) continue;
      // The one on its way up goes over the ones that make room.
      const zIndex = moved > 0 ? 1 : 0;
      row.animate(
        [
          { transform: `translateY(${moved}px)`, zIndex },
          { transform: 'none', zIndex },
        ],
        SLIDE,
      );
    }
    tops.current = after;
  }, [list, key]);
}
