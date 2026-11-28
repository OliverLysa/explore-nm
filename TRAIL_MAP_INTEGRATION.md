# Explore New Mexico: Forest Service trail map integration

This update adds Forest Service trail geometry to the existing Leaflet map and connects the map's existing recreation-location markers to their published trail listings.

## What changed

- `public/data/usfs_trails_web.geojson` contains 1,954 Forest Service trail entities assembled from 3,172 source line segments. Disconnected segments belonging to the same `TRAIL_CN` are retained as a single line or multi-line feature. Coordinates are simplified slightly for browser rendering.
- `components/ForestServiceTrailsLayer.tsx` loads the GeoJSON and draws the routes. Clicking a line opens its trail name, trail number where supplied, `TRAIL_CN`, trail type, segment count, and whether it is one of the 56 confirmed links from the current website-to-GIS matching exercise.
- `components/HikeMap.tsx` adds an independent **Forest Service trail routes** checkbox. It is on by default and is independent of the recreation-activity filters.
- `components/TrailheadsLayer.tsx` adds a click popup to each existing USFS recreation-location marker. It lists the trails published with that location, including the source descriptions and status where available.
- `app/globals.css` adds styling for trail-line popups.

## How the map treats unmatched trails

The GIS trail layer is drawn independently of the website-to-trail matching results. Therefore, a trail line can appear on the map even if it has not been linked to a particular recreation-site record. The 56 validated links are highlighted in terracotta; the remaining Forest Service lines are shown in green.

Where a source trail reference has no defensible GIS line match, the trail is still retained in the recreation-location popup wherever it is present in `data/trailheads.json`. The map does not invent a line or a coordinate for a trail with no geometry. A recreation-location marker is the available map location in those cases.

## Apply to the website

The project in this folder is a complete copy of the uploaded Next.js site with these changes already applied. Replace the corresponding files in the website project, or use the full project archive supplied with this update.

No new npm dependency was added. From the project root, run:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`. The **Forest Service trail routes** checkbox is in the top-right Recreation Opportunities panel. Click a green or terracotta line to inspect it; click a recreation marker to see the trails listed for that location.

## Data scope and interpretation

The supplied `trails.geojson` covers the Forest Service Southwest Region extent, not a precise New Mexico state boundary. The map opens over the existing central New Mexico view, but panning beyond New Mexico can reveal other trails in the source layer. The map does not claim that every trail listed for a recreation site is directly accessed from that site; the popup wording deliberately says **Trails listed with this location**.

The line layer is an overview map layer, not a navigation-grade routing network. It does not calculate trail connectivity, current closures, or turn-by-turn directions.

## Follow-up interaction and trailhead coverage update (28 November 2026)

- The recreation hover card retains the compact `trail-card` design and now renders each associated trail as an interactive button.
- Selecting a trail from the hover card or recreation popup highlights its Forest Service GIS line in orange. Clicking a GIS line also selects/highlights it and opens its GIS details popup.
- Trailhead markers are now sourced from the Forest Service recreation-sites dataset across the seven supplied forests, rather than relying only on the earlier Gila-focused access-point file. Existing Gila trail descriptions are retained where available.
- Trailheads without a verified trail association are still shown as trailhead markers; they are not assigned an invented trail relationship or route.
