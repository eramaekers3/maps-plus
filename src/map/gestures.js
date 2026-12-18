// One-finger zoom (double-tap, then drag): inverted so dragging up zooms in
// and dragging down zooms out. MapLibre has no option for this, so we flip the
// zoom amount its tap-drag handler reports.
export function invertOneHandZoom(map) {
  const h = map.touchZoomRotate && map.touchZoomRotate._tapDragZoom;
  if (!h || h.__inverted) return;
  const move = h.touchmove;
  h.touchmove = function (...args) {
    const r = move.apply(this, args);
    if (r && typeof r.zoomDelta === 'number') r.zoomDelta = -r.zoomDelta;
    return r;
  };
  h.__inverted = true;
}
