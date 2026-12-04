// The real height of the screen: the page's own box, which CSS stretches to the whole screen
// (see the html rule in styles.css). iPhone home-screen apps report a window that's short by
// the status bar, so window.innerHeight alone would leave the card sized for a smaller screen.

export function appHeight() {
  const b = document.body && document.body.getBoundingClientRect().height;
  return b && b > 200 ? Math.round(b) : window.innerHeight;
}

export function installAppHeight() {
  const set = () => document.documentElement.style.setProperty('--app-h', `${appHeight()}px`);
  set();
  window.addEventListener('resize', set);
  window.addEventListener('orientationchange', () => setTimeout(set, 250));
}
