// The sections on the home card, in their default order. Arranged in Settings → Customize and saved with the theme.
export const HOME_PARTS = [
  { id: 'favs', title: 'Favorites' },
  { id: 'trips', title: 'Trips' },
  { id: 'recents', title: 'Recents' },
];

/** Sections in your order; any added to the app later go where they'd be by default. */
export function orderedParts(order) {
  if (!order || !order.length) return HOME_PARTS;
  const out = HOME_PARTS.filter((p) => order.includes(p.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  HOME_PARTS.forEach((p, i) => !order.includes(p.id) && out.splice(i, 0, p));
  return out;
}
