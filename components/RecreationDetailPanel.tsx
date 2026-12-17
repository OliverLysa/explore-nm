"use client";

import trailDetails from "../data/trail_details.json";
import type { ReactNode } from "react";
import type { TrailActivity } from "./TrailheadsLayer";

type TrailDetail = {
  forest: string | null; title: string | null; record_type: string | null; summary: string | null;
  current_conditions: string | null; description: string | null; trail_number: string | null;
  accessibility: string | null; closest_services: string | null; connecting_trails: string | null;
  season_of_use: string | null; fees: string | null; permits: string | null;
  water_availability: string | null; restrictions: string | null; contact_phone: string | null;
  trailheads: string | null; parking: string | null; directions: string | null;
  operated_by: string | null; recreation_opportunities: string | null; last_updated: string | null;
  source_url: string | null; district: string | null; office_address: string | null;
  office_phone: string | null; office_hours: string | null;
};

type TrailRef = { name: string; district?: string; status?: string; description?: string; uses?: string[] };
export type RecreationLocationDetail = {
  id: string; lat: number; lng: number; locations: string[]; activities: TrailActivity[];
  trails: TrailRef[]; forest?: string; site_cn?: string; site_type?: string; site_description?: string;
  source_url?: string; site_status?: string; status_reason?: string; directions?: string;
  important_info?: string; restrictions?: string; fee_description?: string; operational_hours?: string;
  open_season?: string; water_availability?: string; restroom_availability?: string;
  operated_by?: string; closest_towns?: string; site_name?: string;
};

type Props = {
  location: RecreationLocationDetail | null;
  selectedTrailName: string | null;
  selectedTrailNumber: string | null;
  selectedTrailForest: string | null;
  onSelectTrail: (name: string) => void;
  onClose: () => void;
};

const allDetails = trailDetails as TrailDetail[];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const baseTrailName = (s: string) => norm(s)
  .replace(/\btrailhead\b/g, " ")
  .replace(/\btrail\b/g, " ")
  .replace(/\b[a-z]?\d+[a-z]?\b/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const findTrail = (
  name: string | null,
  trailNumber: string | null,
  forest: string | null,
): TrailDetail | null => {
  if (!name) return null;
  const key = baseTrailName(name);
  if (!key) return null;

  // Never use partial-title matching: it can return a trail from another forest.
  const candidates = allDetails.filter((detail) =>
    detail.title && baseTrailName(detail.title) === key
  );
  const withNumber = trailNumber
    ? candidates.filter((detail) => String(detail.trail_number || "").replace(/^#/, "").toLowerCase() === trailNumber.replace(/^#/, "").toLowerCase())
    : candidates;
  const withForest = forest
    ? withNumber.filter((detail) => norm(detail.forest || "") === norm(forest))
    : withNumber;

  // If the supplied identifiers do not identify exactly one record, show no
  // scraped detail rather than silently displaying another trail's information.
  return withForest.length === 1 ? withForest[0] : null;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="recreation-panel__section"><h3>{title}</h3>{children}</section>;
}
function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return <div className="recreation-panel__field"><div className="recreation-panel__label">{label}</div><div className="recreation-panel__value">{value}</div></div>;
}

export default function RecreationDetailPanel({ location, selectedTrailName, selectedTrailNumber, selectedTrailForest, onSelectTrail, onClose }: Props) {
  if (!location && !selectedTrailName) return null;
  const trails = location?.trails ?? [];
  const activeName = selectedTrailName || trails[0]?.name || null;
  const activeNumber = selectedTrailNumber || activeName?.match(/#\s*([A-Z]?\d+[A-Z]?)/i)?.[1] || null;
  const activeForest = selectedTrailForest || location?.forest || null;
  const detail = findTrail(activeName, activeNumber, activeForest);
  const locationTitle = location?.site_name || location?.locations?.[0]?.replace(/^at\s+/i, "") || "Forest Service recreation location";
  const title = detail?.title || activeName || locationTitle;
  const forest = detail?.forest || location?.forest || "US Forest Service";
  const district = detail?.district || trails.find((t) => t.name === activeName)?.district;
  const status = detail?.current_conditions || trails.find((t) => t.name === activeName)?.status || location?.site_status;
  const summary = trails.find((t) => t.name === activeName)?.description || detail?.summary || null;

  return (
    <aside className="recreation-panel" aria-label="Recreation and trail information">
      <button className="recreation-panel__close" onClick={onClose} aria-label="Close information panel">×</button>
      <div className="recreation-panel__eyebrow">{forest} · US FOREST SERVICE</div>
      <h2>{title}</h2>
      <div className="recreation-panel__subheading">{[district, status].filter(Boolean).join(" · ") || "Recreation information"}</div>

      {location && trails.length > 0 && (
        <div className="recreation-panel__trail-picker">
          <div className="recreation-panel__picker-label">Trails at this map location</div>
          <div className="recreation-panel__pills">
            {trails.map((trail, i) => (
              <button key={`${trail.name}-${i}`} className={`recreation-panel__pill ${activeName === trail.name ? "is-active" : ""}`} onClick={() => onSelectTrail(trail.name)}>{trail.name}</button>
            ))}
          </div>
        </div>
      )}

      {detail ? (
        <>
          <Section title="Trail overview">
            <Field label="Forest Service summary" value={summary} />
            <Field label="Detailed description" value={detail.description} />
            <Field label="Trail number" value={detail.trail_number ? `#${detail.trail_number.replace(/^#/, "")}` : null} />
          </Section>
          <Section title="Current conditions">
            <Field label="Conditions reported on the USDA page" value={detail.current_conditions} />
            <Field label="USDA page last updated" value={detail.last_updated} />
          </Section>
          <Section title="Trail information">
            <Field label="Accessibility" value={detail.accessibility?.replace(/\s*General Information\s*$/i, "")} />
            <Field label="Season of use" value={detail.season_of_use} />
            <Field label="Connecting trails" value={detail.connecting_trails} />
            <Field label="Closest services" value={detail.closest_services} />
            <Field label="Fees" value={detail.fees} />
            <Field label="Permits" value={detail.permits} />
            <Field label="Water availability" value={detail.water_availability} />
            <Field label="Restrictions" value={detail.restrictions} />
          </Section>
          <Section title="Getting there">
            <Field label="Trailhead / starting points" value={detail.trailheads} />
            <Field label="Parking" value={detail.parking} />
            <Field label="Directions" value={detail.directions} />
          </Section>
          <Section title="Contact and management">
            <Field label="Operated by" value={detail.operated_by} />
            <Field label="Contact phone" value={detail.contact_phone} />
            <Field label="Ranger district" value={detail.district} />
            <Field label="Office address" value={detail.office_address} />
            <Field label="Office phone" value={detail.office_phone} />
            <Field label="Office hours" value={detail.office_hours} />
          </Section>
          {detail.source_url && <a className="recreation-panel__source" href={detail.source_url} target="_blank" rel="noreferrer">View original USDA Forest Service page ↗</a>}
        </>
      ) : (
        <>
          {activeName && (
            <Section title="Trail overview">
              <Field label="Forest Service summary" value={trails.find((t) => t.name === activeName)?.description} />
              <Field label="Current conditions" value={trails.find((t) => t.name === activeName)?.status} />
              <Field label="Trail uses" value={trails.find((t) => t.name === activeName)?.uses?.join(" · ")} />
              <Field label="Trail number" value={activeName.match(/#\s*([A-Z]?\d+[A-Z]?)/i)?.[1] ? `#${activeName.match(/#\s*([A-Z]?\d+[A-Z]?)/i)?.[1]}` : null} />
            </Section>
          )}
          <Section title="Recreation location overview">
            <Field label="Description" value={location?.site_description} />
            <Field label="Site type" value={location?.site_type} />
            <Field label="Activities" value={location?.activities?.join(" · ")} />
            <Field label="Operating hours" value={location?.operational_hours} />
            <Field label="Season" value={location?.open_season} />
            <Field label="Directions" value={location?.directions} />
            <Field label="Important information" value={location?.important_info} />
            <Field label="Restrictions" value={location?.restrictions} />
            <Field label="Fees" value={location?.fee_description} />
            <Field label="Water availability" value={location?.water_availability} />
            <Field label="Restrooms" value={location?.restroom_availability} />
            <Field label="Operated by" value={location?.operated_by} />
          </Section>
          {location?.source_url && <a className="recreation-panel__source" href={location.source_url} target="_blank" rel="noreferrer">View original USDA Forest Service page ↗</a>}
        </>
      )}
    </aside>
  );
}
