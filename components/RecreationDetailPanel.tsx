"use client";

import trailDetails from "../data/trail_details.json";
import { useEffect, useState, type ReactNode } from "react";
import type { TrailActivity } from "./TrailheadsLayer";
import trailMetrics from "../data/trail_metrics.json";
import ElevationChart from "./ElevationChart";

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
type TrailMetric = {
  trail_id: string;
  forest: string | null;
  trail_name: string | null;
  trail_number: string | null;
  length_miles: number | null;
  typical_grade: string | null;
  segment_count: number | null;
};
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
  selectedTrailCN: string | null;
  onSelectTrail: (name: string) => void;
  onClose: () => void;
};

const allDetails = trailDetails as TrailDetail[];
const allMetrics = trailMetrics as TrailMetric[];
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



const activityIconFiles: Record<string, string> = {
  "Hiking": "hiking_icon.svg",
  "Day Hiking": "day_hike_icon.svg",
  "Backpacking": "backpacking_icon.svg",
  "Camping": "horse_camping_icon.svg",
  "Horse Riding": "horse_riding_icon.svg",
  "Horseback Riding": "horse_riding_icon.svg",
  "Horse Riding and Camping": "horse_riding_camping_icon.svg",
  "Biking": "biking_icon.svg",
  "Biking and E-Biking": "biking_icon.svg",
  "Biking - Mountain": "mountain_biking_icon.svg",
  "Mountain Biking": "mountain_biking_icon.svg",
  "Off-Highway Vehicles (OHV)": "ohv_riding_camping_icon.svg",
  "OHV Trail Riding": "ohv_riding_camping_icon.svg",
  "Trail Riding": "trail_riding_icon.svg",
  "Viewing Wildlife": "viewing_wildlife_icon.svg",
  "Viewing Scenery": "viewing_scenery_icon.svg",
  "Fishing": "fishing_icon_alt_0.svg",
  "Hunting": "hunting_icon.svg",
  "Picnicking": "picnicking_icon.svg",
  "Snowmobiling": "snow_mobile_icon.svg",
  "Skiing": "skiing_icon.svg",
  "Caving": "caving_icon.svg",
  "Rock Climbing": "rock_climbing_icon.svg",
  "Swimming": "swimming_icon.svg",
};

function extractActivities(value: string): string[] {
  const labels = [
    "Horse Riding and Camping", "Biking and E-Biking", "Off-Highway Vehicles (OHV)",
    "OHV Trail Riding", "Biking - Mountain", "Mountain Biking", "Horseback Riding",
    "Horse Riding", "Backpacking", "Day Hiking", "Hiking", "Camping",
    "Viewing Wildlife", "Viewing Scenery", "Fishing", "Hunting", "Picnicking",
    "Snowmobiling", "Skiing", "Caving", "Rock Climbing", "Swimming", "Trail Riding",
  ];
  const found = labels.filter((label) =>
    new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(value)
  );
  return found.filter((label) =>
    !found.some((other) => other !== label && other.toLowerCase().includes(label.toLowerCase()))
  );
}

function ActivityIcons({ activities }: { activities: string[] }) {
  const unique = [...new Set(activities.map((activity) => activity.trim()).filter(Boolean))];
  if (!unique.length) return null;
  return (
    <div className="recreation-panel__activities" aria-label="Recreation opportunities">
      {unique.map((activity) => {
        const iconFile = activityIconFiles[activity];
        return (
          <span className="recreation-panel__activity" key={activity}>
            {iconFile ? (
              <img
                src={`https://www.fs.usda.gov/sites/nfs/files/opportunity-icons/${iconFile}`}
                alt=""
                width={24}
                height={24}
                loading="lazy"
              />
            ) : (
              <span className="recreation-panel__activity-fallback" aria-hidden="true">●</span>
            )}
            <span>{activity}</span>
          </span>
        );
      })}
    </div>
  );
}

function gradeLabel(value: string | null): string | null {
  if (!value) return null;
  return value.replace(/^TG\d+\s*[-–:]\s*/i, "").replace(/^\+/, "");
}

function findTrailMetric(
  trailCN: string | null,
  name: string | null,
  number: string | null,
  forest: string | null,
): TrailMetric | null {
  if (trailCN) {
    const byCN = allMetrics.find((item) => item.trail_id === String(trailCN));
    if (byCN) return byCN;
  }
  if (!name) return null;
  const key = baseTrailName(name);
  const candidates = allMetrics.filter((item) =>
    item.trail_name && baseTrailName(item.trail_name) === key &&
    (!number || !item.trail_number || item.trail_number.replace(/^#/, "").toLowerCase() === number.replace(/^#/, "").toLowerCase()) &&
    (!forest || !item.forest || norm(item.forest) === norm(forest))
  );
  return candidates.length === 1 ? candidates[0] : null;
}

function TrailMetrics({ metric }: { metric: TrailMetric | null }) {
  if (!metric) return null;
  const length = metric.length_miles;
  const km = length === null ? null : length * 1.609344;
  const grade = gradeLabel(metric.typical_grade);
  if (length === null && !grade && metric.segment_count === null) return null;
  return (
    <Section title="Trail statistics">
      <div className="recreation-panel__stats">
        {length !== null && (
          <div className="recreation-panel__stat">
            <strong>{length.toFixed(1)} mi</strong>
            <span>{km?.toFixed(1)} km trail length</span>
          </div>
        )}
        {grade && (
          <div className="recreation-panel__stat">
            <strong>{grade}</strong>
            <span>Typical trail grade</span>
          </div>
        )}
        {metric.segment_count !== null && (
          <div className="recreation-panel__stat">
            <strong>{metric.segment_count}</strong>
            <span>GIS {metric.segment_count === 1 ? "segment" : "segments"}</span>
          </div>
        )}
      </div>
    </Section>
  );
}

function TrailElevationProfile({ trailCN, lengthMiles }: { trailCN: string | null; lengthMiles: number | null }) {
  const [result, setResult] = useState<{
    trailCN: string | null;
    data: { distance: number; elevation: number | null }[];
    summary: { ascent: number; high: number } | null;
    routeLengthMiles: number | null;
    disconnectedParts: number;
    status: "loading" | "ready" | "unavailable";
  }>({ trailCN: null, data: [], summary: null, routeLengthMiles: null, disconnectedParts: 0, status: "unavailable" });

  useEffect(() => {
    if (!trailCN) return;
    const controller = new AbortController();
    fetch(`/data/elevation-profiles/${encodeURIComponent(trailCN)}.json`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Elevation profile unavailable");
        return response.json();
      })
      .then((payload: { data?: { distance: number; elevation: number | null }[]; ascent?: number; high?: number; routeLengthMiles?: number; disconnectedParts?: number }) => {
        if (!payload.data || payload.data.length < 2) throw new Error("No elevation samples");
        setResult({
          trailCN,
          data: payload.data,
          summary: { ascent: Number(payload.ascent || 0), high: Number(payload.high || 0) },
          routeLengthMiles: Number(payload.routeLengthMiles || payload.data[payload.data.length - 1].distance),
          disconnectedParts: Number(payload.disconnectedParts || 0),
          status: "ready",
        });
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setResult({ trailCN, data: [], summary: null, routeLengthMiles: null, disconnectedParts: 0, status: "unavailable" });
      });
    return () => controller.abort();
  }, [trailCN]);

  if (!trailCN) return null;
  const current = result.trailCN === trailCN
    ? result
    : { trailCN, data: [], summary: null, routeLengthMiles: null, disconnectedParts: 0, status: "loading" as const };

  return (
    <Section title="Elevation profile">
      {current.status === "loading" && <div className="recreation-panel__profile-note">Loading elevation profile…</div>}
      {current.status === "unavailable" && <div className="recreation-panel__profile-note">An elevation profile has not been generated for this trail yet.</div>}
      {current.status === "ready" && (
        <>
          <ElevationChart
            data={current.data.map((point) => ({
              ...point,
              // Preserve the elevation sample positions proportionally, but
              // use the reconciled trail length as the displayed distance.
              distance: lengthMiles !== null &&
                current.routeLengthMiles !== null &&
                current.routeLengthMiles > 0
                  ? (point.distance / current.routeLengthMiles) * lengthMiles
                  : point.distance,
            }))}
            ascent={current.summary?.ascent}
            high={current.summary?.high}
            distanceLabel="Distance (mi)"
            distanceMaxMiles={lengthMiles}
          />
          {current.disconnectedParts > 0 && (
            <div className="recreation-panel__profile-note">
              The mapped trail contains {current.disconnectedParts} disconnected GIS section{current.disconnectedParts === 1 ? "" : "s"}. Gaps in the profile indicate missing continuity in the mapped trail geometry.
            </div>
          )}
        </>
      )}
      <div className="recreation-panel__profile-credit">Elevation estimates from USGS 3D Elevation Program data.</div>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="recreation-panel__section"><h3>{title}</h3>{children}</section>;
}
function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return <div className="recreation-panel__field"><div className="recreation-panel__label">{label}</div><div className="recreation-panel__value">{value}</div></div>;
}

export default function RecreationDetailPanel({ location, selectedTrailName, selectedTrailNumber, selectedTrailForest, selectedTrailCN, onSelectTrail, onClose }: Props) {
  if (!location && !selectedTrailName) return null;
  const trails = location?.trails ?? [];
  const activeName = selectedTrailName || trails[0]?.name || null;
  const activeNumber = selectedTrailNumber || activeName?.match(/#\s*([A-Z]?\d+[A-Z]?)/i)?.[1] || null;
  const activeForest = selectedTrailForest || location?.forest || null;
  const detail = findTrail(activeName, activeNumber, activeForest);
  const metric = findTrailMetric(selectedTrailCN, activeName, activeNumber, activeForest);
  const elevationTrailCN = selectedTrailCN || metric?.trail_id || null;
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
          <TrailMetrics metric={metric} />
          <TrailElevationProfile trailCN={elevationTrailCN} lengthMiles={metric?.length_miles ?? null} />
          <Section title="Trail overview">
            <Field label="Forest Service summary" value={summary} />
            <Field label="Detailed description" value={detail.description} />
            <Field label="Trail number" value={detail.trail_number ? `#${detail.trail_number.replace(/^#/, "")}` : null} />
          </Section>
          {extractActivities(detail.recreation_opportunities || "").length > 0 && (
            <Section title="Recreation opportunities">
              <ActivityIcons activities={extractActivities(detail.recreation_opportunities || "")} />
            </Section>
          )}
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
          <TrailMetrics metric={metric} />
          <TrailElevationProfile trailCN={elevationTrailCN} lengthMiles={metric?.length_miles ?? null} />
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
            <ActivityIcons activities={location?.activities || []} />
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
