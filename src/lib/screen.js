// The real height of the screen.
//
// On iPhone, a home-screen web app sometimes reports a window shorter than the screen
// (the bottom ~50 points come back as empty gray). The map and the floating card are sized
// and placed from the top using the true screen height instead, so they always reach the
// bottom edge.

const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

export function appHeight() {
  const inner = window.innerHeight;
  if (!standalone()) return inner;
  const portrait = window.innerWidth < inner;
  const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  // Only trust the screen size when it's close (it's the window falling short, not a split view).
  return full > inner && full - inner < 120 ? full : inner;
}

export function installAppHeight() {
  const set = () => document.documentElement.style.setProperty('--app-h', `${appHeight()}px`);
  set();
  window.addEventListener('resize', set);
  window.addEventListener('orientationchange', () => setTimeout(set, 250));
  document.addEventListener('visibilitychange', set);
}
