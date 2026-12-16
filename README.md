# maps+

Trip planning and driving, in the lifestyle+ style with an Apple Maps layout. A Safari web app:
open it on iPhone and Share → Add to Home Screen.

- **Predicted traffic.** Routes are timed for the traffic you'll hit when you reach each stretch
  (TomTom's historic traffic for future departures; live traffic when leaving now).
- **Best time to leave.** Compares departures across the next few hours.
- **Weather on the way.** Forecast for the hour you'll be at each point (Open-Meteo); routes that
  drive through ice, heavy snow or storms are weighed against faster ones.
- **Stops when you want them.** Gas, fast food or coffee "in 45 minutes", or gas based on how
  much fuel is left, ranked by when you'll reach them and the time each detour adds.
- **Every option on the map.** Gas, fast food or coffee along the way all show on the map, gas
  with its price; tap one for price, timing, detour and buttons to add it as a stop, go straight
  there or open Apple Maps. Favorites are pink with a heart. Filter by detour, miles ahead and
  company.
- **Drive mode.** The dot rides the route line at your speed between GPS fixes (no surging), with
  the camera turning with the road. Turn alerts are checked ten times a second against where you
  are right now: 2 mi / 1 mi / ½ mi on the highway, ½ mi / 1,000 ft on faster streets,
  1,000 ft / 300 ft in town, and one timed to land at the turn. Chimes (over your music) or
  voice, plus optional notification banners. Checks every few minutes for a faster route or bad
  weather ahead, with a one-tap switch.
- **Saved trips and places** (Home, Work, favorites), synced through the Lifestyle+ Supabase
  project with the same login (`maps_` tables, see `supabase/schema.sql`).

## Looks

Mist and Glow (each light, dark or matching the phone) and Classic, picked in Settings → Customize along with colors,
map style, heading font, spacing, corners and the home card's sections.

- `src/styles.css` is the whole app and is what Classic uses. `src/looks.css` sits on top for Mist and Glow and only applies
  when `<html>` has `data-skin`. Panels over the map stay nearly solid there so they're readable while driving.
- `src/lib/looks.js` lists the choices and puts them on the page; `src/lib/theme.js` saves them.
- `src/components/TrafficStrip.jsx` draws traffic along the chosen route in Mist and Glow.

## Setup
- Vercel env var `TOMTOM_KEY` (server only). Free plan: 2,500 route/search requests a day, no card.
- `npm install`, `npm run dev`. `npm run icons` rebuilds the app icons from `src/lib/logo.js`.

## Data
Routes, traffic and places: TomTom. Map: © OpenStreetMap contributors via OpenFreeMap.
Weather: Open-Meteo.
