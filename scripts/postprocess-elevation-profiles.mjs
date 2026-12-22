import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const GEOJSON_PATH = path.join(ROOT, "public", "data", "usfs_trails_web.geojson");
const PROFILE_DIR = path.join(ROOT, "public", "data", "elevation-profiles");
const AUDIT_PATH = path.join(ROOT, "public", "data", "elevation-profile-correction-audit.csv");
const CONNECT_GAP_METRES = 10;
const IMPLAUSIBLE_ELEVATION_JUMP_METRES = 50;
const MIN_IMPROVEMENT_METRES = 50;
const BACKUP_DIR = path.join(ROOT, "public", "data", `elevation-profiles-backup-${new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-")}`);

const rad = v => v * Math.PI / 180;
function distanceMetres(a, b) {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function validCoordinate(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])) && Math.abs(Number(p[0])) <= 180 && Math.abs(Number(p[1])) <= 90;
}
function lineLength(line) {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distanceMetres(line[i - 1], line[i]);
  return total;
}
function getLines(geometry) {
  if (!geometry) return [];
  const raw = geometry.type === "LineString" ? [geometry.coordinates] : geometry.type === "MultiLineString" ? (geometry.coordinates || []) : [];
  return raw.map(line => line.filter(validCoordinate).map(p => [Number(p[0]), Number(p[1])])).filter(line => line.length >= 2 && lineLength(line) >= 10);
}
// Exact reproduction of build-elevation-profiles.mjs orderLines(): first source line
// remains first; each subsequent line is the nearest endpoint, reversed if needed.
function originalOrder(lines) {
  const remaining = lines.map(line => line.map(p => [...p]));
  if (remaining.length < 2) return remaining;
  const ordered = [remaining.shift()];
  while (remaining.length) {
    const end = ordered.at(-1).at(-1);
    let bestIndex = 0, reverse = false, bestDistance = Infinity;
    remaining.forEach((line, index) => {
      const ds = distanceMetres(end, line[0]), de = distanceMetres(end, line.at(-1));
      if (ds < bestDistance) { bestDistance = ds; bestIndex = index; reverse = false; }
      if (de < bestDistance) { bestDistance = de; bestIndex = index; reverse = true; }
    });
    const next = remaining.splice(bestIndex, 1)[0];
    if (reverse) next.reverse();
    ordered.push(next);
  }
  return ordered;
}
function elevationAtEnd(samples, fromStart) {
  const values = fromStart ? samples : [...samples].reverse();
  for (const p of values) if (p && p.elevation !== null && p.elevation !== undefined && Number.isFinite(Number(p.elevation))) return Number(p.elevation);
  return null;
}
function maxElevationJoinJump(order) {
  let max = 0;
  for (let i = 1; i < order.length; i++) {
    const a = elevationAtEnd(order[i - 1].samples, false), b = elevationAtEnd(order[i].samples, true);
    if (a !== null && b !== null) max = Math.max(max, Math.abs(b - a));
  }
  return max;
}
function buildGreedyCandidate(segments, startIndex, startReversed) {
  const used = new Set([startIndex]);
  const first = segments[startIndex];
  const ordered = [{
    ...first, reversed: startReversed,
    line: startReversed ? [...first.line].reverse() : first.line,
    samples: startReversed ? [...first.samples].reverse() : first.samples
  }];
  while (ordered.length < segments.length) {
    const end = ordered.at(-1).line.at(-1);
    let best = null;
    for (let i = 0; i < segments.length; i++) {
      if (used.has(i)) continue;
      const candidate = segments[i];
      const ds = distanceMetres(end, candidate.line[0]);
      const de = distanceMetres(end, candidate.line.at(-1));
      const option = { index: i, reverse: de < ds, gap: Math.min(ds, de) };
      if (!best || option.gap < best.gap) best = option;
    }
    used.add(best.index);
    const candidate = segments[best.index];
    ordered.push({
      ...candidate, reversed: best.reverse,
      line: best.reverse ? [...candidate.line].reverse() : candidate.line,
      samples: best.reverse ? [...candidate.samples].reverse() : candidate.samples
    });
  }
  return ordered;
}
function findBestOrder(segments) {
  let best = null;
  for (let i = 0; i < segments.length; i++) for (const reversed of [false, true]) {
    const order = buildGreedyCandidate(segments, i, reversed);
    const gaps = order.slice(1).map((s, j) => distanceMetres(order[j].line.at(-1), s.line[0]));
    const maxGap = Math.max(0, ...gaps), maxJump = maxElevationJoinJump(order);
    if (!best || maxGap < best.maxGap || (maxGap === best.maxGap && maxJump < best.maxJump)) best = { order, maxGap, maxJump };
  }
  return best;
}

function connectedComponents(segments) {
  const adjacency = segments.map(() => []);
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i].line, b = segments[j].line;
      const gap = Math.min(
        distanceMetres(a[0], b[0]), distanceMetres(a[0], b.at(-1)),
        distanceMetres(a.at(-1), b[0]), distanceMetres(a.at(-1), b.at(-1))
      );
      if (gap <= CONNECT_GAP_METRES) {
        adjacency[i].push(j); adjacency[j].push(i);
      }
    }
  }
  const seen = new Set(), groups = [];
  for (let i = 0; i < segments.length; i++) {
    if (seen.has(i)) continue;
    const stack = [i], group = [];
    seen.add(i);
    while (stack.length) {
      const k = stack.pop(); group.push(segments[k]);
      for (const n of adjacency[k]) if (!seen.has(n)) { seen.add(n); stack.push(n); }
    }
    group.sort((a,b) => a.originalIndex - b.originalIndex);
    groups.push(group);
  }
  return groups.sort((a,b) => Math.min(...a.map(x=>x.originalIndex)) - Math.min(...b.map(x=>x.originalIndex)));
}
function optimiseComponent(group) {
  if (group.length < 2) return {
    order: group.map(s => ({...s, reversed:false, line:s.line, samples:s.samples})),
    originalJump: 0, maxJump: 0, maxGap: 0, maxGap: 0
  };
  const original = group.map(s => ({...s, reversed:false, line:s.line, samples:s.samples}));
  const originalJump = maxElevationJoinJump(original);
  const best = findBestOrder(group);
  return {...best, originalJump, maxGap: Number.isFinite(best.maxGap) ? best.maxGap : 0, maxJump: Number.isFinite(best.maxJump) ? best.maxJump : 0};
}

function csv(v) { return `"${String(v ?? "").replaceAll('"', '""')}"`; }

async function main() {
  const geo = JSON.parse(await fs.readFile(GEOJSON_PATH, "utf8"));
  const byTrail = new Map();
  for (const feature of geo.features || []) {
    const cn = String(feature.properties?.trail_cn ?? "").trim();
    if (!cn) continue;
    if (!byTrail.has(cn)) byTrail.set(cn, []);
    byTrail.get(cn).push(feature);
  }
  const files = (await fs.readdir(PROFILE_DIR)).filter(f => f.endsWith(".json"));
  // Make a full backup before touching the live folder.
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  for (const file of files) await fs.copyFile(path.join(PROFILE_DIR, file), path.join(BACKUP_DIR, file));

  const audit = [["trail_cn", "status", "segments", "original_max_join_jump_m", "proposed_max_join_jump_m", "proposed_max_endpoint_gap_m", "original_order", "proposed_order", "proposed_orientation", "reason"].join(",")];
  let corrected = 0, unchanged = 0, flagged = 0, errors = 0, mappingFailures = 0;

  for (const file of files) {
    const filePath = path.join(PROFILE_DIR, file);
    try {
      const profile = JSON.parse(await fs.readFile(filePath, "utf8"));
      const cn = String(profile.trailCN ?? path.basename(file, ".json"));
      const lines = originalOrder((byTrail.get(cn) || []).flatMap(f => getLines(f.geometry)));
      const data = Array.isArray(profile.data) ? profile.data : [];
      if (!lines.length) {
        unchanged++;
        audit.push([cn, "unchanged", 0, "", "", "", "", "", "", "No matching source geometry"].map(csv).join(","));
        continue;
      }
      const spacing = Number(profile.sampleSpacingMetres) || 100;
      const segments = [];
      let cursor = 0, mappingError = "";
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const expectedCount = Math.max(2, Math.ceil(lineLength(line) / spacing) + 1);
        const samples = data.slice(cursor, cursor + expectedCount);
        if (samples.length !== expectedCount) { mappingError = `Expected ${expectedCount} samples for segment ${i + 1}, found ${samples.length}`; break; }
        cursor += expectedCount;
        segments.push({ line, samples, originalIndex: i + 1, reversed: false });
        // IMPORTANT: downloader inserts a null separator AFTER this segment only
        // when the NEXT segment is disconnected. Do not infer separators from the
        // current segment's connection to its predecessor, or from null elevations
        // alone (valid samples can themselves be null after spike filtering).
        if (i < lines.length - 1 && distanceMetres(line.at(-1), lines[i + 1][0]) > CONNECT_GAP_METRES) {
          const marker = data[cursor];
          const endDistance = Number(samples.at(-1)?.distance);
          if (!marker || marker.elevation !== null || !Number.isFinite(Number(marker.distance)) || Math.abs(Number(marker.distance) - endDistance) > 1e-8) {
            mappingError = `Expected explicit disconnected-part separator after segment ${i + 1}`; break;
          }
          cursor++;
        }
      }
      if (!mappingError && cursor !== data.length) mappingError = `Sample mapping left ${data.length - cursor} unassigned data points`;
      if (mappingError) {
        mappingFailures++; flagged++; unchanged++;
        audit.push([cn, "review_required", lines.length, "", "", "", segments.map(s => s.originalIndex).join("-"), "", "", mappingError].map(csv).join(","));
        continue;
      }


      // Optimise each geographically connected component independently.
      // A disconnected component elsewhere in the trail must not prevent safe
      // corrections within a component that is internally connected.
      const components = connectedComponents(segments);
      const componentResults = components.map((group, index) => ({
        componentIndex: index + 1,
        ...optimiseComponent(group)
      }));
      const correctedSegments = componentResults.flatMap(c => c.order);
      const changedComponents = componentResults.filter(c =>
        c.order.length > 1 &&
        c.originalJump >= IMPLAUSIBLE_ELEVATION_JUMP_METRES &&
        c.maxGap <= CONNECT_GAP_METRES &&
        c.maxJump <= c.originalJump - MIN_IMPROVEMENT_METRES &&
        c.maxJump < IMPLAUSIBLE_ELEVATION_JUMP_METRES
      );
      const originalJump = Math.max(0, ...componentResults.map(c => c.originalJump));
      const proposedJump = Math.max(0, ...componentResults.map(c => c.maxJump));
      const maxComponentGap = Math.max(0, ...componentResults.map(c => c.maxGap));
      const originalLabel = segments.map(s => s.originalIndex).join("-");
      const proposedLabel = correctedSegments.map(s => s.originalIndex).join("-");
      const orientation = correctedSegments.map(s => `${s.originalIndex}:${s.reversed ? "reversed" : "forward"}`).join(";");
      const anyImplausible = originalJump >= IMPLAUSIBLE_ELEVATION_JUMP_METRES;

      if (!changedComponents.length) {
        unchanged++;
        if (anyImplausible) {
          flagged++;
          audit.push([cn, "review_required", segments.length, originalJump.toFixed(1), proposedJump.toFixed(1), maxComponentGap.toFixed(1), originalLabel, proposedLabel, orientation, "No connected component met conservative correction criteria; genuine gaps between components were retained"].map(csv).join(","));
        } else {
          audit.push([cn, "unchanged", segments.length, originalJump.toFixed(1), proposedJump.toFixed(1), maxComponentGap.toFixed(1), originalLabel, proposedLabel, orientation, "No implausible elevation join within connected components"].map(csv).join(","));
        }
        continue;
      }

      let distanceMiles = 0, ascent = 0, high = -Infinity, successful = 0, totalSamples = 0;
      const correctedData = [];
      let connectedParts = 0, disconnectedParts = 0;
      for (let i = 0; i < correctedSegments.length; i++) {
        const segment = correctedSegments[i], previous = correctedSegments[i - 1];
        const length = lineLength(segment.line);
        const gap = previous ? distanceMetres(previous.line.at(-1), segment.line[0]) : 0;
        const connected = !!previous && gap <= CONNECT_GAP_METRES;
        if (i > 0 && connected) {
          connectedParts++;
          const a = elevationAtEnd(previous.samples, false), b = elevationAtEnd(segment.samples, true);
          if (a !== null && b !== null && b > a) ascent += b - a;
        } else if (i > 0) {
          disconnectedParts++;
          correctedData.push({ distance: distanceMiles, elevation: null });
        }
        totalSamples += segment.samples.length;
        for (let j = 0; j < segment.samples.length; j++) {
          const raw = segment.samples[j]?.elevation;
          const value = raw === null || raw === undefined ? null : Number(raw);
          const elevation = Number.isFinite(value) ? value : null;
          const localDistance = segment.samples.length > 1 ? (length * j / (segment.samples.length - 1)) / 1609.344 : 0;
          if (elevation !== null) { successful++; high = Math.max(high, elevation); }
          if (j > 0) {
            const priorRaw = segment.samples[j - 1]?.elevation;
            const prior = priorRaw === null || priorRaw === undefined ? null : Number(priorRaw);
            if (elevation !== null && Number.isFinite(prior) && elevation > prior) ascent += elevation - prior;
          }
          correctedData.push({ distance: distanceMiles + localDistance, elevation });
        }
        distanceMiles += length / 1609.344;
      }
      const result = {
        ...profile, data: correctedData, ascent: Math.round(ascent), high: Math.round(high),
        routeLengthMiles: distanceMiles, successfulSamples: successful, totalSamples,
        geometryParts: correctedSegments.length, connectedParts, disconnectedParts,
        postProcessed: true, postProcessingMethod: "Independent endpoint-connected component reordering",
        postProcessingDetails: correctedSegments.map(s => ({ sourceSegmentIndex: s.originalIndex, reversed: s.reversed })),
        postProcessedAt: new Date().toISOString(),
      };
      await fs.writeFile(filePath, JSON.stringify(result));
      corrected++;
      audit.push([cn, "corrected", segments.length, originalJump.toFixed(1), proposedJump.toFixed(1), maxComponentGap.toFixed(1), originalLabel, proposedLabel, orientation, `${changedComponents.length} connected component(s) corrected; disconnected components retained`].map(csv).join(","));
    } catch (error) {
      errors++; unchanged++;
      audit.push([path.basename(file, ".json"), "error", "", "", "", "", "", "", "", error instanceof Error ? error.message : String(error)].map(csv).join(","));
    }
  }
  await fs.writeFile(AUDIT_PATH, audit.join("\n") + "\n", "utf8");
  console.log(`Processed ${files.length} existing profiles.`);
  console.log(`${corrected} corrected; ${unchanged} unchanged; ${flagged} flagged; ${mappingFailures} sample-mapping failures; ${errors} errors.`);
  console.log(`Original profiles backed up to: ${BACKUP_DIR}`);
  console.log(`Live profiles updated in: ${PROFILE_DIR}`);
  console.log(`Audit: ${AUDIT_PATH}`);
  console.log("No USGS requests were made.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
