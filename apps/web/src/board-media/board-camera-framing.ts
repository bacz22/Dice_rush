export function boardCameraInsets(width: number, height: number, preview = false) {
  return preview ? { top: 0, bottom: 0 } : {
    top: Math.min(58, height * .15),
    bottom: Math.min(width <= 600 ? 108 : 88, height * .24),
  };
}

// Offsets and spans are measured on a single camera axis, relative to the board center.
export function boardFollowShift(pawnOffset: number, boardSpan: number, viewSpan: number) {
  const safeHalfSpan = viewSpan * .38;
  const shift = Math.max(0, Math.abs(pawnOffset) - safeHalfSpan);
  if (!shift) return 0;
  // Spend unused space first, then permit a small edge crop. At manual zoom, stay over the board.
  const availableShift = Math.abs(viewSpan - boardSpan) / 2 + viewSpan * .025;
  return Math.sign(pawnOffset) * Math.min(shift, availableShift);
}
