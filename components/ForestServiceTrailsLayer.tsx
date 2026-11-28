"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { GeoJSON } from "react-leaflet";
import L from "leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";

type TrailProperties = {
  trail_cn: string;
  trail_name: string;
  trail_no: string;
  admin_org: string;
  managing_org: string;
  trail_type: string;
  segment_count: number;
  website_reference: boolean;
};
type TrailFeature = Feature<Geometry, TrailProperties>;
type TrailCollection = FeatureCollection<Geometry, TrailProperties>;
type Props = {
  selectedTrailNames: string[];
  onSelectTrail: (name: string) => void;
};

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function trailNumber(value: string): string | null {
  const match = value.match(/(?:#|\btrail\s*\(?)([a-z]?\d+[a-z]?)\)?\s*$/i);
  return match ? match[1].toLowerCase() : null;
}

function baseTrailName(value: string): string {
  return normalise(value)
    .replace(/\btrailhead\b/g, " ")
    .replace(/\btrail\b/g, " ")
    .replace(/\b(loop|route)\b/g, " ")
    .replace(/\b[a-z]?\d+[a-z]?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesTrail(selectedName: string, feature: TrailProperties): boolean {
  const selectedBase = baseTrailName(selectedName);
  const featureBase = baseTrailName(feature.trail_name || "");
  const selectedNo = trailNumber(selectedName);
  const featureNo = String(feature.trail_no || "").toLowerCase().trim();
  if (!selectedBase || !featureBase) return false;
  // Require the name as well as the number when a number is available. This avoids
  // highlighting an unrelated trail that happens to share a trail number.
  if (selectedNo && featureNo && selectedNo !== featureNo) return false;
  return selectedBase === featureBase;
}

export default function ForestServiceTrailsLayer({ selectedTrailNames, onSelectTrail }: Props) {
  const [data, setData] = useState<TrailCollection | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [hoveredTrailCN, setHoveredTrailCN] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/data/usfs_trails_web.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Trail data request failed: ${response.status}`);
        return response.json() as Promise<TrailCollection>;
      })
      .then(setData)
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setLoadError(true);
        console.error("Could not load Forest Service trail geometry", error);
      });
    return () => controller.abort();
  }, []);

  const style = useCallback((feature?: TrailFeature) => {
    const props = feature?.properties;
    const selected = Boolean(props && selectedTrailNames.some((name) => matchesTrail(name, props)));
    const hovered = Boolean(props?.trail_cn && String(props.trail_cn) === hoveredTrailCN);
    return {
      color: selected ? "#D96B3B" : hovered ? "#E8A34D" : "#527C6A",
      weight: selected ? 6 : hovered ? 5 : 2.4,
      opacity: selected || hovered ? 1 : 0.82,
      lineCap: "round" as const,
      lineJoin: "round" as const,
      interactive: true,
      bubblingMouseEvents: false,
    };
  }, [selectedTrailNames, hoveredTrailCN]);

  // A separate transparent-but-detectable stroke sits over each route. Its 16px
  // width makes hover and click practical without changing the visible line width.
  const hitStyle = useMemo(() => ({
    color: "#527C6A",
    weight: 16,
    opacity: 0.001,
    fill: false,
    lineCap: "round" as const,
    lineJoin: "round" as const,
    interactive: true,
  }), []);

  const onEachTrailFeature = useCallback((feature: TrailFeature, layer: L.Layer) => {
    const name = feature.properties?.trail_name || "Unnamed trail";
    const trailCN = String(feature.properties?.trail_cn ?? "");
    layer.on({
      mouseover: () => {
        if (trailCN) setHoveredTrailCN(trailCN);
      },
      mouseout: () => {
        setHoveredTrailCN((current) => current === trailCN ? null : current);
      },
      click: (event: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(event);
        onSelectTrail(name);
      },
    });
  }, [onSelectTrail]);

  if (loadError || !data) return null;
  return (
    <>
      <GeoJSON data={data} style={style} onEachFeature={onEachTrailFeature} />
      <GeoJSON data={data} style={hitStyle} onEachFeature={onEachTrailFeature} />
    </>
  );
}
