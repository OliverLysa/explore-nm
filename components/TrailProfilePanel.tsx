"use client";

import type { CSSProperties, ReactNode } from "react";
import type { TrailProfile } from "../data/trailProfiles";

type Props = {
  profiles: TrailProfile[];
  selectedName: string;
  onSelectName: (name: string) => void;
  onClose: () => void;
};

const panelStyle: CSSProperties = {
  position: "absolute",
  top: 80,
  right: 20,
  zIndex: 1300,
  width: "min(410px, calc(100vw - 40px))",
  maxHeight: "calc(100vh - 110px)",
  overflowY: "auto",
  boxSizing: "border-box",
  padding: "18px",
  borderRadius: "16px",
  background: "#fffdf8",
  color: "#24352d",
  boxShadow: "0 5px 24px rgba(0,0,0,0.22)",
  fontSize: "13px",
};

const sectionStyle: CSSProperties = {
  borderTop: "1px solid #e7e5dc",
  paddingTop: "12px",
  marginTop: "12px",
};

function cleanText(value?: string | null) {
  return typeof value === "string" ? value.trim() : "";
}

function Detail({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  const text = cleanText(value);
  if (!text) return null;

  return (
    <div style={{ marginBottom: "10px" }}>
      <div
        style={{
          color: "#66736a",
          fontSize: "10px",
          fontWeight: 700,
          letterSpacing: "0.65px",
          textTransform: "uppercase",
          marginBottom: "3px",
        }}
      >
        {label}
      </div>
      <div style={{ lineHeight: 1.55, whiteSpace: "pre-line" }}>{text}</div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section style={sectionStyle}>
      <h3
        style={{
          margin: "0 0 10px",
          color: "#315344",
          fontSize: "12px",
          fontWeight: 800,
          letterSpacing: "0.7px",
          textTransform: "uppercase",
        }}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

export default function TrailProfilePanel({
  profiles,
  selectedName,
  onSelectName,
  onClose,
}: Props) {
  const profile =
    profiles.find((item) => item.name === selectedName) ?? profiles[0];

  if (!profile) return null;

  return (
    <aside style={panelStyle} aria-label="US Forest Service trail information">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              color: "#9b583d",
              fontSize: "10px",
              fontWeight: 800,
              letterSpacing: "1px",
              textTransform: "uppercase",
              marginBottom: "5px",
            }}
          >
            Gila National Forest · US Forest Service
          </div>
          <h2
            style={{
              margin: 0,
              color: "#183d32",
              fontSize: "21px",
              lineHeight: 1.2,
              overflowWrap: "anywhere",
            }}
          >
            {profile.name}
          </h2>
          <div style={{ marginTop: "6px", color: "#66736a" }}>
            {[profile.district, profile.status].filter(Boolean).join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close trail information"
          style={{
            flex: "0 0 auto",
            border: 0,
            borderRadius: "8px",
            padding: "7px 10px",
            background: "#edf0e9",
            color: "#315344",
            cursor: "pointer",
            fontWeight: 700,
          }}
        >
          ✕
        </button>
      </div>

      {profiles.length > 1 && (
        <div style={{ ...sectionStyle, display: "flex", flexWrap: "wrap", gap: "6px" }}>
          <div style={{ width: "100%", color: "#66736a", fontSize: "11px", marginBottom: "2px" }}>
            Trails at this map location
          </div>
          {profiles.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => onSelectName(item.name)}
              style={{
                border: item.name === profile.name ? "1px solid #315344" : "1px solid #d8ddd5",
                borderRadius: "999px",
                padding: "6px 9px",
                background: item.name === profile.name ? "#315344" : "#fff",
                color: item.name === profile.name ? "#fff" : "#315344",
                cursor: "pointer",
                fontSize: "11px",
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}

      <Section title="Trail overview">
        <Detail label="Forest Service summary" value={profile.listingDescription} />
        <Detail label="Detailed description" value={profile.fullDescription} />
        <Detail label="Trail number" value={profile.trailNumber} />
      </Section>

      {(profile.currentConditions || profile.pageLastUpdated) && (
        <Section title="Current conditions">
          <Detail label="Conditions reported on the USDA page" value={profile.currentConditions} />
          <Detail label="USDA page last updated" value={profile.pageLastUpdated} />
        </Section>
      )}

      <Section title="Trail information">
        <Detail label="Accessibility" value={profile.accessibility} />
        <Detail label="Season of use" value={profile.seasonsOfUse} />
        <Detail label="Connecting trails" value={profile.connectingTrails} />
        <Detail label="Water availability" value={profile.waterAvailability} />
        <Detail label="Fees" value={profile.fees} />
        <Detail label="Permits" value={profile.permits} />
        <Detail label="Restrictions" value={profile.restrictions} />
      </Section>

      <Section title="Access and directions">
        <Detail label="Trailheads / starting points" value={profile.trailheadStartingPoints || profile.locationText} />
        <Detail label="Parking" value={profile.parking} />
        <Detail label="Directions" value={profile.directions} />
        <Detail label="Closest services" value={profile.closestServices} />
      </Section>

      {(profile.officeRangerDistrict || profile.officeAddress || profile.officePhone || profile.contactPhone || profile.officeHours) && (
        <Section title="Forest Service contact">
          <Detail label="Office" value={profile.officeRangerDistrict} />
          <Detail label="Address" value={profile.officeAddress} />
          <Detail label="Office phone" value={profile.officePhone || profile.contactPhone} />
          <Detail label="Office hours" value={profile.officeHours} />
        </Section>
      )}

      <div style={{ ...sectionStyle, paddingBottom: "2px" }}>
        {profile.sourceUrl && (
          <a
            href={profile.sourceUrl}
            target="_blank"
            rel="noreferrer"
            style={{
              display: "inline-block",
              color: "#315344",
              fontWeight: 800,
              textDecoration: "underline",
              textUnderlineOffset: "3px",
            }}
          >
            View official USDA Forest Service page ↗
          </a>
        )}
        <div style={{ marginTop: "8px", color: "#788179", fontSize: "10px" }}>
          Trail details are transcribed from the linked Forest Service page. Check the official page for the latest notices before setting out.
        </div>
      </div>
    </aside>
  );
}
