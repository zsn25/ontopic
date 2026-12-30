/** Leans the card under the mouse towards it. Touch screens and reduced motion keep cards still. */
export function tilt(event: React.PointerEvent) {
  if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const card = (event.target as Element).closest<HTMLElement>(".tilt");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--ry", `${(((event.clientX - box.left) / box.width - 0.5) * 9).toFixed(1)}deg`);
  card.style.setProperty("--rx", `${((0.5 - (event.clientY - box.top) / box.height) * 7).toFixed(1)}deg`);
}

export function untilt(event: React.PointerEvent) {
  const card = (event.target as Element).closest<HTMLElement>(".tilt");
  if (!card || card.contains(event.relatedTarget as Node | null)) return;
  card.style.removeProperty("--rx");
  card.style.removeProperty("--ry");
}
