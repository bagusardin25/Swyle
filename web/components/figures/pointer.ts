/** One pointer for the whole page, so every figure watches the same thing. */
export const pointer = { x: 0, y: 0, moved: -99, bound: false };
export function bindPointer() {
  if (pointer.bound || typeof window === "undefined") return;
  pointer.bound = true;
  const follow = (event: PointerEvent) => { pointer.x = event.clientX; pointer.y = event.clientY; pointer.moved = performance.now() / 1000; };
  window.addEventListener("pointermove", follow, { passive: true });
  window.addEventListener("pointerdown", follow, { passive: true });
}
