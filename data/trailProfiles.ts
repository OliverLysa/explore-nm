import trailProfilesJson from "./trailProfiles.json";

export type TrailProfile = {
  name: string;
  district?: string | null;
  status?: string | null;
  listingDescription?: string | null;
  locationText?: string | null;
  sourceUrl?: string | null;
  extractionStatus?: string | null;
  pageTitle?: string | null;
  currentConditions?: string | null;
  fullDescription?: string | null;
  trailNumber?: string | null;
  accessibility?: string | null;
  closestServices?: string | null;
  connectingTrails?: string | null;
  seasonsOfUse?: string | null;
  fees?: string | null;
  permits?: string | null;
  waterAvailability?: string | null;
  restrictions?: string | null;
  contactPhone?: string | null;
  officeRangerDistrict?: string | null;
  officeAddress?: string | null;
  officePhone?: string | null;
  officeHours?: string | null;
  trailheadStartingPoints?: string | null;
  parking?: string | null;
  directions?: string | null;
  operatedBy?: string | null;
  recreationOpportunities?: string | null;
  pageLastUpdated?: string | null;
  pageImages?: string[];
  additionalLinks?: { label: string; url: string }[];
  httpStatus?: string | null;
};

export const trailProfiles = trailProfilesJson as TrailProfile[];
export const trailProfilesByName: Record<string, TrailProfile> =
  Object.fromEntries(trailProfiles.map((profile) => [profile.name, profile]));
