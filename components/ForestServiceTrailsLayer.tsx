"use client";

import { useCallback, useEffect, useState } from "react";
import { GeoJSON } from "react-leaflet";
import L from "leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";

type TrailProperties = {
  trail_cn?: string;
  trail_name?: string;
  trail_no?: string;
  admin_org?: string;
  managing_org?: string;
  trail_type?: string;
  segment_count?: number;
  website_reference?: boolean;
};

type TrailFeature = Feature<Geometry, TrailProperties>;
type TrailCollection = FeatureCollection<Geometry, TrailProperties>;

export type SelectedForestServiceTrail = {
  name: string;
  number: string | null;
  forest: string | null;
  trailCN: string | null;
};

type Props = {
  selectedTrailNames: string[];
  selectedTrailCN: string | null;
  onSelectTrail: (trail: SelectedForestServiceTrail) => void;
};

const normalise = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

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
  if (selectedNo && featureNo && selectedNo !== featureNo) return false;

  return selectedBase === featureBase;
}

/**
 * Give each feature a hover key that does not depend exclusively on trail_cn.
 * Some source features have no trail_cn, but should still be interactive.
 */
function getTrailKey(feature: TrailFeature): string {
  const props = feature.properties ?? {};

  if (props.trail_cn) return `cn:${String(props.trail_cn)}`;
  if (feature.id !== undefined && feature.id !== null) {
    return `id:${String(feature.id)}`;
  }

  const name = normalise(props.trail_name || "");
  const number = String(props.trail_no || "").toLowerCase().trim();

  return `name:${name}|number:${number}`;
}

export default function ForestServiceTrailsLayer({
  selectedTrailNames,
  selectedTrailCN,
  onSelectTrail,
}: Props) {
  const [data, setData] = useState<TrailCollection | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [hoveredTrailKey, setHoveredTrailKey] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/data/usfs_trails_web.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Trail data request failed: ${response.status}`);
        }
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

  // This layer draws the trail but deliberately does not receive pointer events.
  const visibleStyle = useCallback(
    (feature?: TrailFeature) => {
      const props = feature?.properties;
      const selected = selectedTrailCN
        ? String(props?.trail_cn || "") === selectedTrailCN
        : Boolean(
            props && selectedTrailNames.some((name) => matchesTrail(name, props))
          );
      const hovered = Boolean(
        feature && getTrailKey(feature) === hoveredTrailKey
      );

      return {
        color: selected ? "#D96B3B" : hovered ? "#E8A34D" : "#527C6A",
        weight: selected ? 6 : hovered ? 5 : 2.4,
        opacity: selected || hovered ? 1 : 0.82,
        lineCap: "round" as const,
        lineJoin: "round" as const,
        interactive: false,
        bubblingMouseEvents: false,
      };
    },
    [selectedTrailNames, selectedTrailCN, hoveredTrailKey]
  );

  // A separate, wider stroke is the only interactive layer. A small non-zero
  // opacity keeps the SVG stroke targetable by Leaflet across browsers.
  const hitStyle = useCallback(
    () => ({
      color: "#527C6A",
      weight: 18,
      opacity: 0.01,
      fill: false,
      lineCap: "round" as const,
      lineJoin: "round" as const,
      interactive: true,
      bubblingMouseEvents: false,
    }),
    []
  );

  const onEachHitFeature = useCallback(
    (feature: TrailFeature, layer: L.Layer) => {
      const props = feature.properties ?? {};
      const name = props.trail_name || "Unnamed trail";
      const number = String(props.trail_no || "").trim() || null;
      const trailKey = getTrailKey(feature);

      layer.on({
        mouseover: () => {
          setHoveredTrailKey(trailKey);
        },
        mouseout: () => {
          setHoveredTrailKey((current) =>
            current === trailKey ? null : current
          );
        },
        click: (event: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(event);
          onSelectTrail({
            name,
            number,
            forest: null,
            trailCN: props.trail_cn || null,
          });
        },
      });
    },
    [onSelectTrail]
  );

  if (loadError || !data) return null;

  return (
    <>
      {/* Visible geometry: styling only, with no competing pointer handlers. */}
      <GeoJSON data={data} style={visibleStyle} />

      {/* Wider transparent geometry: owns hover and click for every trail. */}
      <GeoJSON
        data={data}
        style={hitStyle}
        onEachFeature={onEachHitFeature}
      />
    </>
  );
}
