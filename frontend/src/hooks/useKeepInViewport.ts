import { useLayoutEffect, useRef } from "react";

const MARGIN = 8;

/** Shifts an open popover sideways when it would run past either screen edge. */
export function useKeepInViewport<T extends HTMLElement>(open: boolean, content: unknown) {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.style.transform = "";
    const { left, right } = el.getBoundingClientRect();
    const maxRight = document.documentElement.clientWidth - MARGIN;
    const shift = left < MARGIN ? MARGIN - left : right > maxRight ? maxRight - right : 0;
    if (shift) el.style.transform = `translateX(${shift}px)`;
  }, [open, content]);

  return ref;
}
