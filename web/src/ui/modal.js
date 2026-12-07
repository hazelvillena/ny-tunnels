// Large modal over the drawing for the library screens (Network, Trains, Sources). A native <dialog>: Esc, focus
// and the scrim come with it; a click on the scrim closes it too.
export function modal(el, { onClose } = {}) {
  el.addEventListener('click', e => {
    const b = el.getBoundingClientRect();
    if (e.target === el && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) el.close();
  });
  if (onClose) el.addEventListener('close', onClose);
  return { open: () => { if (!el.open) el.showModal(); }, close: () => { if (el.open) el.close(); } };
}
