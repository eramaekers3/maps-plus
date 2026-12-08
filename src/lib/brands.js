// Popular chains to pick favorites from (tap, no typing). Names are matched against a place's
// brand and name, so "Casey's" also matches "Casey's General Store".
export const BRANDS = {
  gas: ["Casey's", 'QuikTrip', 'Kwik Star', 'Kwik Trip', 'Maverik', 'Kum & Go', "Love's", 'Pilot', 'Flying J', "Buc-ee's", 'Sheetz', 'Wawa', 'Speedway', 'Circle K', 'Shell', 'BP', 'Phillips 66', 'Conoco', 'Sinclair', 'Marathon', 'Costco', "Sam's Club", 'Hy-Vee', 'Murphy USA', 'Holiday', 'Cenex', 'Valero', 'Exxon', 'Chevron', 'Mobil'],
  food: ['Chick-fil-A', "Raising Cane's", "McDonald's", "Culver's", 'Taco Bell', "Wendy's", 'Burger King', 'Sonic', "Arby's", 'Chipotle', 'Five Guys', 'Whataburger', 'In-N-Out', "Popeyes", 'Panda Express', 'Subway', 'Runza', 'Taco John\'s', 'KFC', "Freddy's", 'Shake Shack', "Jimmy John's", 'Qdoba', "Zaxby's", 'Jack in the Box', 'Dairy Queen'],
  coffee: ['Starbucks', "Scooter's Coffee", 'Dutch Bros', "Dunkin'", 'Caribou Coffee', 'Tim Hortons', 'Panera Bread', "Peet's Coffee", 'Black Rifle Coffee', 'Biggby Coffee', 'Kaladi Brothers', 'The Human Bean'],
};

// Each chain's website, for its logo (the site's own icon, via Google's site-icon service).
export const DOMAINS = {
  "casey's": 'caseys.com', quiktrip: 'quiktrip.com', 'kwik star': 'kwikstar.com', 'kwik trip': 'kwiktrip.com', maverik: 'maverik.com', 'kum & go': 'kumandgo.com',
  "love's": 'loves.com', pilot: 'pilotflyingj.com', 'flying j': 'pilotflyingj.com', "buc-ee's": 'buc-ees.com', sheetz: 'sheetz.com', wawa: 'wawa.com',
  speedway: 'speedway.com', 'circle k': 'circlek.com', shell: 'shell.us', bp: 'bp.com', 'phillips 66': 'phillips66gas.com', conoco: 'conoco.com',
  sinclair: 'sinclairoil.com', marathon: 'marathonbrand.com', costco: 'costco.com', "sam's club": 'samsclub.com', 'hy-vee': 'hy-vee.com', 'murphy usa': 'murphyusa.com',
  holiday: 'holidaystationstores.com', cenex: 'cenex.com', valero: 'valero.com', exxon: 'exxon.com', chevron: 'chevron.com', mobil: 'mobil.com', 'u-stop': 'u-stop.com', 'git n go': 'gitngo.com',
  'chick-fil-a': 'chick-fil-a.com', "raising cane's": 'raisingcanes.com', "mcdonald's": 'mcdonalds.com', "culver's": 'culvers.com', 'taco bell': 'tacobell.com', "wendy's": 'wendys.com',
  'burger king': 'bk.com', sonic: 'sonicdrivein.com', "arby's": 'arbys.com', chipotle: 'chipotle.com', 'five guys': 'fiveguys.com', whataburger: 'whataburger.com',
  'in-n-out': 'in-n-out.com', popeyes: 'popeyes.com', 'panda express': 'pandaexpress.com', subway: 'subway.com', runza: 'runza.com', "taco john's": 'tacojohns.com',
  kfc: 'kfc.com', "freddy's": 'freddys.com', 'shake shack': 'shakeshack.com', "jimmy john's": 'jimmyjohns.com', qdoba: 'qdoba.com', "zaxby's": 'zaxbys.com',
  'jack in the box': 'jackinthebox.com', 'dairy queen': 'dairyqueen.com',
  starbucks: 'starbucks.com', "scooter's coffee": 'scooterscoffee.com', "scooter's": 'scooterscoffee.com', 'dutch bros': 'dutchbros.com', "dunkin'": 'dunkindonuts.com', dunkin: 'dunkindonuts.com',
  'caribou coffee': 'cariboucoffee.com', 'tim hortons': 'timhortons.com', 'panera bread': 'panerabread.com', "peet's coffee": 'peets.com', 'black rifle coffee': 'blackriflecoffee.com',
  'biggby coffee': 'biggby.com', 'kaladi brothers': 'kaladi.com', 'the human bean': 'thehumanbean.com',
};

const host = (url) => {
  try {
    return new URL(/^https?:/.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/** The website for a place or brand name, if we know it. */
export function domainFor(p) {
  const hay = (typeof p === 'string' ? p : `${p.brand || ''} ${p.name || ''}`).toLowerCase();
  let best = null;
  for (const k of Object.keys(DOMAINS)) if (hay.includes(k) && (!best || k.length > best.length)) best = k;
  if (best) return DOMAINS[best];
  // Chains usually list their site; skip one-off pages that aren't a brand's own.
  if (typeof p !== 'string' && p.url && (p.brand || '').trim()) return host(p.url);
  return null;
}

/** Logo image URL for a place or brand (or null). */
export function logoFor(p, size = 64) {
  const d = domainFor(p);
  return d ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=${size}` : null;
}

/** The company a place belongs to, for filtering: a known chain if we spot one, else its name. */
export function brandOf(p, kind) {
  const hay = `${p.brand || ''} ${p.name || ''}`.toLowerCase();
  const lists = kind && BRANDS[kind] ? [BRANDS[kind]] : Object.values(BRANDS);
  let best = null;
  for (const list of lists) for (const b of list) if (hay.includes(b.toLowerCase()) && (!best || b.length > best.length)) best = b;
  if (best) return best;
  const own = (p.brand || '').trim();
  return own || (p.name || 'Other').trim();
}
