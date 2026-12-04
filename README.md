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
- **Drive mode.** Next turn, ETA, voice, and checks every few minutes for a faster route or bad
  weather ahead, with a one-tap switch.
- **Saved trips and places** (Home, Work, favorites), synced through the Lifestyle+ Supabase
  project with the same login (`maps_` tables, see `supabase/schema.sql`).

## Setup
- Vercel env var `TOMTOM_KEY` (server only). Free plan: 2,500 route/search requests a day, no card.
- `npm install`, `npm run dev`. `npm run icons` rebuilds the app icons from `src/lib/logo.js`.

## Data
Routes, traffic and places: TomTom. Map: © OpenStreetMap contributors via OpenFreeMap.
Weather: Open-Meteo.
