// Line icons as SVG strings, so the same drawings work in React and inside map pins.
// 24×24, drawn with the current color (stroke), matching the rest of the app's icons.

export const PATHS = {
  gas: '<path d="M5 20.5V5.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15M3.5 20.5h13M7.5 8h5"/><path d="M15 10.5h1.5a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 0 3 0V8l-2.5-2.5"/>',
  burger: '<path d="M4.5 10.5a7.5 5.5 0 0 1 15 0Z"/><path d="M3.5 13.5h17"/><path d="M4.5 16.5h15a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5Z"/>',
  coffee: '<path d="M4.5 9.5h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5Z"/><path d="M16.5 10.5h1a2.5 2.5 0 0 1 0 5h-1.2M8 3.5c0 1.5 1 1.5 1 3M12 3.5c0 1.5 1 1.5 1 3"/>',
  home: '<path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-7.8Z"/><path d="M9.5 20.5v-5.5h5v5.5"/>',
  work: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V5.5h6v2M3.5 12.5h17"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/>',
  heartOn: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z" fill="currentColor"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
  // Weather
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  partly: '<path d="M8 4.5v1.5M3.5 9H5M4.8 5.8l1 1M13.2 5.8l-1 1"/><path d="M5.8 11.5a3.5 3.5 0 0 1 6.4-2.6"/><path d="M8 19.5h9a3.5 3.5 0 0 0 .4-7 4.8 4.8 0 0 0-9.2-.8A3.9 3.9 0 0 0 8 19.5Z"/>',
  cloud: '<path d="M7 18.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 18.5Z"/>',
  rain: '<path d="M7 14.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 14.5Z"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/>',
  snow: '<path d="M7 14.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 14.5Z"/><path d="M8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01" stroke-width="2.6"/>',
  fog: '<path d="M7 12.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 12.5Z"/><path d="M4.5 16h15M6.5 19.5h11"/>',
  storm: '<path d="M7 14.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 14.5Z"/><path d="m12.5 15.5-2 3.5h3l-2 3.5"/>',
  // Road notes
  traffic: '<rect x="8" y="2.5" width="8" height="19" rx="3"/><circle cx="12" cy="7.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="16.5" r="1.4" fill="currentColor"/>',
  roadwork: '<path d="M12 3.5 4 19.5h16Z"/><path d="M8.2 12.5h7.6M6.4 16h11.2"/>',
  closed: '<circle cx="12" cy="12" r="8.5"/><path d="M7.5 12h9"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
};

export const has = (name) => Object.prototype.hasOwnProperty.call(PATHS, name);

export function iconSVG(name, size = 16, width = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.dot}</svg>`;
}
