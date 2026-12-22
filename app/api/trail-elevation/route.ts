import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FeatureCollection, Geometry } from "geojson";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TrailProperties = { trail_cn?: string | number };
type Coordinate = [number, number];
type TrailFeature = { properties?: TrailProperties; geometry?: Geometry | null };

const toRadians = (value: number) => (value * Math.PI) / 180;

function distanceMetres(a: Coordinate, b: Coordinate): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
    Math.sin(dLon / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function geometryLines(geometry: Geometry | null | undefined): Coordinate[][] {
  if (!geometry) return [];
  if (geometry.type === "LineString") return [geometry.coordinates as Coordinate[]];
  if (geometry.type === "MultiLineString") return geometry.coordinates as Coordinate[][];
  return [];
}

function lineLengthMetres(points: Coordinate[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distanceMetres(points[i - 1], points[i]);
  }
  return total;
}

function sampleLine(
  points: Coordinate[],
  sampleCount: number,
  distanceOffsetMiles: number,
) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + distanceMetres(points[i - 1], points[i]));
  }
  const total = cumulative[cumulative.length - 1] || 0;
  if (total < 10 || sampleCount < 1) return [];

  const samples: { distance: number; coordinate: Coordinate }[] = [];
  for (let sample = 0; sample < sampleCount; sample += 1) {
    // For a single sample, use the midpoint of this independent GIS segment.
    const target = sampleCount === 1
      ? total / 2
      : (total * sample) / (sampleCount - 1);
    let index = 1;
    while (index < cumulative.length - 1 && cumulative[index] < target) index += 1;
    const segmentLength = cumulative[index] - cumulative[index - 1];
    const fraction = segmentLength > 0 ? (target - cumulative[index - 1]) / segmentLength : 0;
    const start = points[index - 1];
    const end = points[index];
    samples.push({
      distance: distanceOffsetMiles + target / 1609.344,
      coordinate: [
        start[0] + (end[0] - start[0]) * fraction,
        start[1] + (end[1] - start[1]) * fraction,
      ],
    });
  }
  return samples;
}

function orderLines(lines: Coordinate[][]): Coordinate[][] {
  if (lines.length < 2) return lines;

  // Put multipart components in a geographically sensible sequence and orient
  // each component towards the next one. Keep the components separate: this
  // is ordering only, not a fabricated connection between their coordinates.
  const remaining = lines.slice();
  const ordered: Coordinate[][] = [remaining.shift()!];

  while (remaining.length) {
    const previous = ordered[ordered.length - 1];
    const previousEnd = previous[previous.length - 1];
    let bestIndex = 0;
    let reverse = false;
    let bestDistance = Number.POSITIVE_INFINITY;

    remaining.forEach((candidate, index) => {
      const startDistance = distanceMetres(previousEnd, candidate[0]);
      const endDistance = distanceMetres(previousEnd, candidate[candidate.length - 1]);
      if (startDistance < bestDistance) {
        bestDistance = startDistance;
        bestIndex = index;
        reverse = false;
      }
      if (endDistance < bestDistance) {
        bestDistance = endDistance;
        bestIndex = index;
        reverse = true;
      }
    });

    const next = remaining.splice(bestIndex, 1)[0];
    if (reverse) next.reverse();
    ordered.push(next);
  }

  return ordered;
}

function allocateSamples(lines: Coordinate[][]): number[] {
  if (!lines.length) return [];
  // Sample each independent GIS part at least three times so its shape is
  // represented, with more samples allocated to longer parts.
  // Cap total EPQS requests to keep response times manageable.
  const target = Math.min(64, Math.max(16, lines.length * 3));
  const counts = lines.map(() => 3);
  let remaining = target - lines.length;
  if (remaining <= 0) return counts;

  const lengths = lines.map(lineLengthMetres);
  const totalLength = lengths.reduce((sum, length) => sum + length, 0) || 1;
  const extras = lengths.map((length) => (remaining * length) / totalLength);
  const floors = extras.map(Math.floor);
  floors.forEach((count, index) => { counts[index] += count; });
  remaining -= floors.reduce((sum, count) => sum + count, 0);

  const fractions = extras
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < remaining; i += 1) counts[fractions[i].index] += 1;
  return counts;
}

async function getElevation([longitude, latitude]: Coordinate): Promise<number | null> {
  const url = new URL("https://epqs.nationalmap.gov/v1/json");
  url.searchParams.set("x", String(longitude));
  url.searchParams.set("y", String(latitude));
  url.searchParams.set("units", "Meters");
  url.searchParams.set("wkid", "4326");
  url.searchParams.set("includeDate", "false");
  try {
    // Keep each point request independent: one slow USGS response must not
    // cancel the rest of the profile.
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const payload = await response.json() as { value?: string | number };
    const elevation = Number(payload.value);
    return Number.isFinite(elevation) && elevation > -1000 ? elevation : null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  callback: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await callback(items[index]);
    }
  }));
  return results;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const trailCN = searchParams.get("trailCN");
  // Trail CNs are identifiers, not integers. Some records in the source
  // GeoJSON use decimal-looking identifiers (for example 5221.002071).
  // Preserve the exact string; never parse, round, or reformat it.
  if (!trailCN || !/^\d+(?:\.\d+)?$/.test(trailCN)) {
    return Response.json({ error: "A valid trailCN is required." }, { status: 400 });
  }

  try {
    const geoPath = path.join(process.cwd(), "public", "data", "usfs_trails_web.geojson");
    const raw = await readFile(geoPath, "utf8");
    const collection = JSON.parse(raw) as FeatureCollection<Geometry, TrailProperties>;
    const features = (collection.features as TrailFeature[]).filter(
      (feature) => String(feature.properties?.trail_cn ?? "") === trailCN,
    );
    // A Trail CN can contain several independent GIS line parts. Do not
    // concatenate them into one artificial path: that creates false straight
    // connections between disconnected segments and can distort distance.
    const lines = features
      .flatMap((feature) => geometryLines(feature.geometry))
      .map((line) => line.filter((point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1])
      ))
      .filter((line) => line.length >= 2 && lineLengthMetres(line) >= 10);
    const orderedLines = orderLines(lines);

    if (!orderedLines.length) {
      return Response.json({ error: "No usable trail geometry was found." }, { status: 404 });
    }

    const sampleCounts = allocateSamples(orderedLines);
    let distanceOffsetMiles = 0;
    const sampledParts = orderedLines.map((line, index) => {
      const lineLength = lineLengthMetres(line);
      const lineSamples = sampleLine(line, sampleCounts[index], distanceOffsetMiles);
      distanceOffsetMiles += lineLength / 1609.344;
      return lineSamples;
    });
    const routeLengthMiles = distanceOffsetMiles;

    const allSamples = sampledParts.flat();
    if (allSamples.length < 3) {
      return Response.json({ error: "No usable trail geometry was found." }, { status: 404 });
    }

    const elevations = await mapWithConcurrency(
      allSamples,
      8,
      (sample) => getElevation(sample.coordinate),
    );

    // Keep a separate profile for each GIS part. A null elevation is an
    // intentional chart break: Recharts must not draw a line across a gap,
    // a failed EPQS sample, or a disconnected geometry component.
    let sampleIndex = 0;
    const data: { distance: number; elevation: number | null }[] = [];
    let ascent = 0;
    const validElevations: number[] = [];
    let successfulSamples = 0;

    for (let partIndex = 0; partIndex < sampledParts.length; partIndex += 1) {
      const partSamples = sampledParts[partIndex];
      const partElevations = elevations.slice(sampleIndex, sampleIndex + partSamples.length);
      sampleIndex += partSamples.length;

      // Remove isolated elevation spikes. A point is treated as anomalous
      // only when it is far from BOTH neighbours while those neighbours
      // broadly agree. This targets DEM/query artefacts without smoothing
      // legitimate sustained climbs.
      const cleaned = partElevations.map((value, index) => {
        if (value === null || index === 0 || index === partElevations.length - 1) return value;
        const previous = partElevations[index - 1];
        const next = partElevations[index + 1];
        if (previous === null || next === null) return value;

        const neighbourDifference = Math.abs(previous - next);
        const spikeDifference = Math.min(
          Math.abs(value - previous),
          Math.abs(value - next),
        );
        if (neighbourDifference < 100 && spikeDifference > 150) return null;
        return value;
      });

      for (let i = 0; i < cleaned.length; i += 1) {
        const elevation = cleaned[i];
        if (elevation !== null) {
          successfulSamples += 1;
          validElevations.push(elevation);
        }

        // Calculate ascent only between adjacent samples on the SAME GIS
        // part. Never count a jump between disconnected parts.
        if (
          i > 0 &&
          elevation !== null &&
          cleaned[i - 1] !== null
        ) {
          const change = elevation - (cleaned[i - 1] as number);
          if (change > 0) ascent += change;
        }

        data.push({
          distance: partSamples[i].distance,
          elevation,
        });
      }

      // Explicit null separator between independent geometry parts.
      if (partIndex < sampledParts.length - 1) {
        data.push({
          distance: partSamples[partSamples.length - 1]?.distance ?? distanceOffsetMiles,
          elevation: null,
        });
      }
    }

    if (successfulSamples < 3 || validElevations.length < 3) {
      return Response.json(
        {
          error: "USGS returned too few usable elevation samples to build a profile.",
          samplesReceived: successfulSamples,
        },
        { status: 502 },
      );
    }

    const high = Math.max(...validElevations);
    return Response.json(
      {
        data,
        ascent: Math.round(ascent),
        high: Math.round(high),
        routeLengthMiles,
        sampleCount: allSamples.length,
        successfulSamples,
      },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch (error) {
    console.error("Trail elevation profile failed", error);
    return Response.json({ error: "Could not build the elevation profile." }, { status: 502 });
  }
}
