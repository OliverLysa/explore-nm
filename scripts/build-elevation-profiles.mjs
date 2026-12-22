import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const GEOJSON_PATH = path.join(ROOT, "public", "data", "usfs_trails_web.geojson");
const OUTPUT_DIR = path.join(ROOT, "public", "data", "elevation-profiles");
const SERVICE_URL =
  "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples";

const SAMPLE_SPACING_METRES = 100;
const MAX_POINTS_PER_REQUEST = 1000;
const REQUEST_TIMEOUT_MS = 60000;
const MAX_RETRIES = 3;
const TRAIL_CONCURRENCY = 6;
const REQUEST_CONCURRENCY = 8;
const CONNECT_GAP_METRES = 10;
const FORCE = process.argv.includes("--force");

const toRadians = (value) => (value * Math.PI) / 180;

function distanceMetres(a, b) {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function validCoordinate(point) {
  return (
    Array.isArray(point) &&
    point.length >= 2 &&
    Number.isFinite(Number(point[0])) &&
    Number.isFinite(Number(point[1])) &&
    Math.abs(Number(point[0])) <= 180 &&
    Math.abs(Number(point[1])) <= 90
  );
}

function getLines(geometry) {
  if (!geometry) return [];
  let lines = [];
  if (geometry.type === "LineString") lines = [geometry.coordinates];
  if (geometry.type === "MultiLineString") lines = geometry.coordinates || [];
  return lines
    .map((line) => line.filter(validCoordinate).map((p) => [Number(p[0]), Number(p[1])]))
    .filter((line) => line.length >= 2 && lineLengthMetres(line) >= 10);
}

function lineLengthMetres(line) {
  let total = 0;
  for (let i = 1; i < line.length; i += 1) {
    total += distanceMetres(line[i - 1], line[i]);
  }
  return total;
}

function orderLines(lines) {
  const remaining = lines.map((line) => line.slice());
  if (remaining.length < 2) return remaining;

  const ordered = [remaining.shift()];
  while (remaining.length) {
    const previousEnd = ordered[ordered.length - 1].at(-1);
    let bestIndex = 0;
    let reverse = false;
    let bestDistance = Infinity;

    remaining.forEach((line, index) => {
      const startDistance = distanceMetres(previousEnd, line[0]);
      const endDistance = distanceMetres(previousEnd, line.at(-1));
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

function interpolateLine(line, spacingMetres, distanceOffsetMiles) {
  const cumulative = [0];
  for (let i = 1; i < line.length; i += 1) {
    cumulative.push(cumulative[i - 1] + distanceMetres(line[i - 1], line[i]));
  }
  const total = cumulative.at(-1) || 0;
  const intervals = Math.max(1, Math.ceil(total / spacingMetres));
  const points = [];

  for (let i = 0; i <= intervals; i += 1) {
    const target = (total * i) / intervals;
    let segment = 1;
    while (segment < cumulative.length - 1 && cumulative[segment] < target) segment += 1;

    const segmentLength = cumulative[segment] - cumulative[segment - 1];
    const fraction = segmentLength > 0 ? (target - cumulative[segment - 1]) / segmentLength : 0;
    const start = line[segment - 1];
    const end = line[segment];

    points.push({
      distance: distanceOffsetMiles + target / 1609.344,
      coordinate: [
        start[0] + (end[0] - start[0]) * fraction,
        start[1] + (end[1] - start[1]) * fraction,
      ],
    });
  }
  return points;
}

function parseElevation(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > -1000 && parsed < 10000 ? parsed : null;
}

class Semaphore {
  constructor(limit) {
    this.limit = limit;
    this.active = 0;
    this.waiters = [];
  }

  async acquire() {
    if (this.active < this.limit) {
      this.active += 1;
      return;
    }
    await new Promise((resolve) => this.waiters.push(resolve));
    this.active += 1;
  }

  release() {
    this.active -= 1;
    const next = this.waiters.shift();
    if (next) next();
  }
}

const requestSemaphore = new Semaphore(REQUEST_CONCURRENCY);

async function queryBatch(points) {
  const geometry = {
    points: points.map((point) => point.coordinate),
    spatialReference: { wkid: 4326 },
  };
  const body = new URLSearchParams({
    geometry: JSON.stringify(geometry),
    geometryType: "esriGeometryMultipoint",
    returnFirstValueOnly: "true",
    interpolation: "RSP_BilinearInterpolation",
    f: "json",
  });

  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    await requestSemaphore.acquire();
    try {
      const response = await fetch(SERVICE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if ([429, 500, 502, 503, 504].includes(response.status)) {
        throw new Error(`USGS returned HTTP ${response.status}`);
      }
      if (!response.ok) throw new Error(`USGS returned HTTP ${response.status}`);

      const payload = await response.json();
      if (payload.error) {
        throw new Error(payload.error.message || "USGS returned an elevation-service error");
      }
      if (!Array.isArray(payload.samples)) {
        throw new Error("USGS response did not contain samples");
      }

      const elevations = new Array(points.length).fill(null);
      for (const sample of payload.samples) {
        const locationId = Number(sample.locationId);
        if (Number.isInteger(locationId) && locationId >= 0 && locationId < points.length) {
          elevations[locationId] = parseElevation(sample.value);
        }
      }
      return elevations;
    } catch (error) {
      lastError = error;
    } finally {
      requestSemaphore.release();
    }

    if (attempt < MAX_RETRIES) {
      // Back off more for throttling/transient service errors.
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
  throw lastError;
}

function removeIsolatedSpikes(elevations) {
  return elevations.map((value, index) => {
    if (value === null || index === 0 || index === elevations.length - 1) return value;
    const previous = elevations[index - 1];
    const next = elevations[index + 1];
    if (previous === null || next === null) return value;

    const neighboursAgree = Math.abs(previous - next) <= 60;
    const isolated = Math.abs(value - previous) > 150 && Math.abs(value - next) > 150;
    return neighboursAgree && isolated ? null : value;
  });
}

async function buildTrailProfile(trailCN, features) {
  const rawLines = features.flatMap((feature) => getLines(feature.geometry));
  if (!rawLines.length) throw new Error("No usable line geometry");

  const lines = orderLines(rawLines);
  const profileParts = [];
  let routeLengthMiles = 0;

  for (const line of lines) {
    const lineLength = lineLengthMetres(line);
    const start = line[0];
    const previousEnd = profileParts.length ? profileParts.at(-1).end : null;
    const gapMetres = previousEnd ? distanceMetres(previousEnd, start) : 0;
    const connectsToPrevious = previousEnd !== null && gapMetres <= CONNECT_GAP_METRES;

    const points = interpolateLine(line, SAMPLE_SPACING_METRES, routeLengthMiles);
    profileParts.push({
      points,
      end: line.at(-1),
      connectsToPrevious,
      gapMetres,
    });
    routeLengthMiles += lineLength / 1609.344;
  }

  const flatPoints = profileParts.flatMap((part) => part.points);
  const batches = [];
  for (let start = 0; start < flatPoints.length; start += MAX_POINTS_PER_REQUEST) {
    batches.push(flatPoints.slice(start, start + MAX_POINTS_PER_REQUEST));
  }

  // Requests from different batches of this trail can run concurrently.
  // The shared semaphore above limits the entire process to REQUEST_CONCURRENCY
  // simultaneous USGS requests, so six active trails cannot flood the service.
  const batchResults = await Promise.all(batches.map((batch) => queryBatch(batch)));
  const elevations = batchResults.flat();

  let cursor = 0;
  const data = [];
  let ascent = 0;
  const validElevations = [];
  let successfulSamples = 0;
  let connectedSegments = 0;
  let disconnectedSegments = 0;

  for (let partIndex = 0; partIndex < profileParts.length; partIndex += 1) {
    const part = profileParts[partIndex];
    const partElevations = elevations.slice(cursor, cursor + part.points.length);
    cursor += part.points.length;
    const cleaned = removeIsolatedSpikes(partElevations);

    if (partIndex > 0) {
      if (part.connectsToPrevious) {
        connectedSegments += 1;
        const previousPartEnd = data.length ? data[data.length - 1].elevation : null;
        const currentPartStart = cleaned[0];
        if (previousPartEnd !== null && currentPartStart !== null) {
          const transition = currentPartStart - previousPartEnd;
          if (transition > 0) ascent += transition;
        }
      } else {
        disconnectedSegments += 1;
      }
    }

    for (let i = 0; i < part.points.length; i += 1) {
      const elevation = cleaned[i];
      if (elevation !== null) {
        successfulSamples += 1;
        validElevations.push(elevation);
      }
      if (i > 0 && elevation !== null && cleaned[i - 1] !== null) {
        const change = elevation - cleaned[i - 1];
        if (change > 0) ascent += change;
      }
      data.push({ distance: part.points[i].distance, elevation });
    }

    if (partIndex < profileParts.length - 1 && !profileParts[partIndex + 1].connectsToPrevious) {
      data.push({
        distance: part.points.at(-1).distance,
        elevation: null,
      });
    }
  }

  // Two valid samples are sufficient to represent a short, straight trail
  // segment. With 100 m sampling, trails shorter than 100 m naturally produce
  // a start and end sample only.
  if (successfulSamples < 2 || validElevations.length < 2) {
    throw new Error(`Only ${successfulSamples} valid elevation samples returned`);
  }

  return {
    trailCN,
    data,
    ascent: Math.round(ascent),
    high: Math.round(Math.max(...validElevations)),
    routeLengthMiles,
    sampleSpacingMetres: SAMPLE_SPACING_METRES,
    totalSamples: flatPoints.length,
    successfulSamples,
    geometryParts: profileParts.length,
    connectedParts: connectedSegments,
    disconnectedParts: disconnectedSegments,
    elevationSource: "USGS 3DEP ImageServer, bilinear interpolation",
    generatedAt: new Date().toISOString(),
  };
}

async function runPool(items, concurrency, callback) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (true) {
        const index = next++;
        if (index >= items.length) return;
        await callback(items[index], index);
      }
    }),
  );
}

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const geojson = JSON.parse(await fs.readFile(GEOJSON_PATH, "utf8"));
  const byTrail = new Map();

  for (const feature of geojson.features || []) {
    const trailCN = String(feature.properties?.trail_cn ?? "").trim();
    if (!trailCN) continue;
    if (!byTrail.has(trailCN)) byTrail.set(trailCN, []);
    byTrail.get(trailCN).push(feature);
  }

  const jobs = [...byTrail.entries()];
  let completed = 0;
  let skipped = 0;
  let failed = 0;
  const startedAt = Date.now();

  console.log(`Preparing ${jobs.length} trail profiles at ${SAMPLE_SPACING_METRES} m spacing.`);
  console.log(`Concurrency: ${TRAIL_CONCURRENCY} trails, ${REQUEST_CONCURRENCY} total USGS requests.`);
  console.log(`Output: ${OUTPUT_DIR}`);
  console.log("Profiles are resumable: existing files are skipped unless --force is supplied.");

  await runPool(jobs, TRAIL_CONCURRENCY, async ([trailCN, features]) => {
    const outputPath = path.join(OUTPUT_DIR, `${trailCN}.json`);
    if (!FORCE) {
      try {
        const existing = JSON.parse(await fs.readFile(outputPath, "utf8"));
        if (existing.trailCN === trailCN && Array.isArray(existing.data) && existing.data.length > 2) {
          skipped += 1;
          completed += 1;
          return;
        }
      } catch {}
    }

    try {
      const profile = await buildTrailProfile(trailCN, features);
      await fs.writeFile(outputPath, JSON.stringify(profile));
      completed += 1;
      if (completed % 25 === 0 || completed === jobs.length) {
        const elapsedSeconds = Math.max(1, (Date.now() - startedAt) / 1000);
        const rate = (completed / elapsedSeconds) * 60;
        console.log(
          `Progress: ${completed}/${jobs.length} profiles; ${skipped} skipped; ${failed} failed; ` +
          `${rate.toFixed(1)} profiles/min; ${Math.round(elapsedSeconds)} sec elapsed.`
        );
      }
    } catch (error) {
      failed += 1;
      completed += 1;
      console.error(`Failed ${trailCN}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  console.log(`Finished. ${completed - skipped - failed} generated, ${skipped} already present, ${failed} failed.`);
  console.log("Rerun the command to retry failed profiles; successful profiles will be skipped.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
