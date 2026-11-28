# Trailhead information panel and trail interaction fix

This update restores the full right-side recreation/trail information panel using the existing Forest Service detail-page extraction (`data/trail_details.json`). It does not replace the site's source trailhead records or remove the original hover tooltip.

## Behaviour
- Clicking a Forest Service recreation marker opens the right-side detail panel.
- The first trail listed for that location is selected by default; its mapped route is highlighted where a GIS geometry exists.
- The trail pills in the panel switch the selected trail and update the map highlight.
- Clicking a trail line opens its detail panel and highlights the line.
- Trail lines have a separate 18-pixel transparent interaction path, so hover/click does not require precise cursor placement.
- Hovering a trail line highlights it; moving away restores its normal style.
- The original hover tooltip on recreation markers remains, with trail links that open/select the relevant trail in the right panel.
- Trail details are drawn from the extracted Forest Service detail pages. Where no matching detail page was extracted, the panel shows the available listing/GIS information rather than inventing fields.

## Files changed/added
- `components/RecreationDetailPanel.tsx` (new)
- `components/TrailheadsLayer.tsx`
- `components/ForestServiceTrailsLayer.tsx`
- `components/HikeMap.tsx`
- `app/globals.css`
- `data/trail_details.json` (new; 410 extracted Forest Service trail detail records)

## Run locally
From the project root:

```bash
npm install
npm run dev
```

Then open http://localhost:3000.
