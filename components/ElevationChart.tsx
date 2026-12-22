"use client"

import { useMemo, useState } from "react"
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts"

interface Props {
  data: { distance: number; elevation: number | null }[]
  ascent?: number
  high?: number
  distanceLabel?: string
  distanceMaxMiles?: number | null
}

function niceStep(range: number, targetTicks = 5): number {
  const raw = Math.max(range / targetTicks, 0.01)
  const power = Math.pow(10, Math.floor(Math.log10(raw)))
  const fraction = raw / power
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10
  return nice * power
}

function makeTicks(maxValue: number, targetIntervals = 4): { domainMax: number; ticks: number[] } {
  if (!Number.isFinite(maxValue) || maxValue <= 0) {
    return { domainMax: 1, ticks: [0, 0.25, 0.5, 0.75, 1] }
  }

  const step = niceStep(maxValue, targetIntervals)
  const domainMax = Math.ceil(maxValue / step) * step
  const ticks: number[] = []
  for (let value = 0; value <= domainMax + step * 0.001; value += step) {
    ticks.push(Number(value.toFixed(8)))
  }
  return { domainMax, ticks }
}

function formatDistance(value: number, step: number, endpoint: number): string {
  // Always show the true final trail distance, even when intermediate
  // ticks are rounded to whole miles.
  if (Math.abs(value - endpoint) < 0.0001) {
    return Number(endpoint.toFixed(2)).toString()
  }
  const decimals = step < 0.1 ? 2 : step < 1 ? 1 : 0
  return Number(value).toFixed(decimals)
}

export default function ElevationChart({
  data,
  ascent,
  high,
  distanceLabel = "Distance (mi)",
  distanceMaxMiles = null,
}: Props) {
  const [unit, setUnit] = useState<"m" | "ft">("m")
  const factor = unit === "ft" ? 3.28084 : 1
  const unitLabel = unit === "ft" ? "ft" : "m"

  const chartData = useMemo(
    () => data
      .filter((point) => Number.isFinite(point.distance))
      .map((point) => ({
        distance: point.distance,
        elevation: point.elevation === null || !Number.isFinite(point.elevation)
          ? null
          : point.elevation * factor,
      })),
    [data, factor],
  )

  const xAxis = useMemo(() => {
    const measuredMax = chartData.length
      ? Math.max(...chartData.map((point) => point.distance))
      : 1
    const maxDistance = distanceMaxMiles && distanceMaxMiles > 0
      ? distanceMaxMiles
      : measuredMax
    const step = niceStep(maxDistance, 4)
    const ticks: number[] = [0]

    // Keep the axis endpoint exactly at the trail length, while using
    // sensible intermediate tick intervals.
    // Do not add a rounded intermediate tick immediately before the
    // exact endpoint: e.g. avoid both "4" and "4.04" at the right edge.
    const endpointGap = Math.max(step * 0.25, 0.05)
    for (let value = step; value < maxDistance - endpointGap; value += step) {
      ticks.push(Number(value.toFixed(8)))
    }
    if (maxDistance > 0) ticks.push(Number(maxDistance.toFixed(8)))

    return { domainMax: maxDistance, ticks, step }
  }, [chartData, distanceMaxMiles])

  const yAxis = useMemo(() => {
    if (!chartData.length) {
      return { min: 0, max: 100, ticks: [0, 20, 40, 60, 80, 100] }
    }

    const values = chartData
      .map((point) => point.elevation)
      .filter((value): value is number => value !== null)
    const min = Math.min(...values)
    const max = Math.max(...values)
    const range = max - min

    // Keep a useful vertical range even for unusually flat trails.
    const step = niceStep(Math.max(range, unit === "ft" ? 100 : 30), 5)
    let low = Math.floor(min / step) * step
    let highBound = Math.ceil(max / step) * step

    // Avoid a zero-height domain when all sampled elevations are identical
    // or happen to fall exactly on the same rounded boundary.
    if (highBound <= low) {
      low -= step
      highBound += step
    }

    const ticks: number[] = []
    for (let value = low; value <= highBound + step * 0.001; value += step) {
      ticks.push(Math.round(value))
    }

    return { min: low, max: highBound, ticks }
  }, [chartData, unit])

  const shownAscent = ascent === undefined ? null : ascent * factor
  const shownHigh = high === undefined ? null : high * factor

  return (
    <div className="recreation-elevation">
      <div className="recreation-elevation__toolbar">
        <div className="recreation-elevation__summary-cards">
          {shownAscent !== null && (
            <div className="recreation-panel__stat">
              <strong>{Math.round(shownAscent).toLocaleString()} {unitLabel}</strong>
              <span>Estimated ascent</span>
            </div>
          )}
          {shownHigh !== null && (
            <div className="recreation-panel__stat">
              <strong>{Math.round(shownHigh).toLocaleString()} {unitLabel}</strong>
              <span>High point</span>
            </div>
          )}
        </div>

        <div className="recreation-elevation__toggle" role="group" aria-label="Elevation units">
          <button
            type="button"
            className={unit === "m" ? "is-active" : ""}
            aria-pressed={unit === "m"}
            onClick={() => setUnit("m")}
          >
            m
          </button>
          <button
            type="button"
            className={unit === "ft" ? "is-active" : ""}
            aria-pressed={unit === "ft"}
            onClick={() => setUnit("ft")}
          >
            ft
          </button>
        </div>
      </div>

      <div className="recreation-elevation__axis-title">
        Elevation ({unitLabel})
      </div>

      <div className="recreation-elevation-chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={chartData}
            margin={{ top: 8, right: 18, left: 12, bottom: 8 }}
          >
            <CartesianGrid stroke="#e7e9e3" vertical={false} />

            <XAxis
              dataKey="distance"
              type="number"
              domain={[0, xAxis.domainMax]}
              ticks={xAxis.ticks}
              allowDataOverflow={false}
              tickLine={false}
              axisLine={{ stroke: "#cfd6ce" }}
              tickMargin={8}
              height={30}
              minTickGap={8}
              tick={{ fill: "#68766d", fontSize: 11 }}
              tickFormatter={(value: number) => formatDistance(Number(value), xAxis.step, xAxis.domainMax)}
            />

            <YAxis
              width={66}
              type="number"
              domain={[yAxis.min, yAxis.max]}
              ticks={yAxis.ticks}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              orientation="left"
              tick={{ fill: "#68766d", fontSize: 11 }}
              tickFormatter={(value: number) =>
                Math.round(Number(value)).toLocaleString()
              }
            />

            <Tooltip
              formatter={(value) => [
                value === null || value === undefined
                  ? "No elevation sample"
                  : `${Math.round(Number(value)).toLocaleString()} ${unitLabel}`,
                "Elevation",
              ]}
              labelFormatter={(label) =>
                `${Number(label).toFixed(2)} mi`
              }
              contentStyle={{
                borderRadius: 9,
                border: "1px solid #dce2da",
                fontSize: 12,
              }}
            />

            <Area
              type="linear"
              dataKey="elevation"
              connectNulls={false}
              stroke="#347fc4"
              fill="#dce9f5"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="recreation-elevation__distance-title">
        {distanceLabel}
      </div>
    </div>
  )
}
