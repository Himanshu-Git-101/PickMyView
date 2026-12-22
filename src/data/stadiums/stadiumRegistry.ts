import type { VenueConfig } from '../../types/venue';
import { NARENDRA_MODI_VENUE } from './narendraModi';
import { WANKHEDE_VENUE } from './wankhede';
import { CHINNASWAMY_VENUE } from './chinnaswamy';
import { EDEN_GARDENS_VENUE } from './edenGardens';
import { CHEPAUK_VENUE } from './chepauk';
import { ARUN_JAITLEY_VENUE } from './arunJaitley';
import { RAJIV_GANDHI_VENUE } from './rajivGandhi';
import { EKANA_VENUE } from './ekana';
import { SAWAY_MANSINGH_VENUE } from './sawaiMansingh';
import { MULLANPUR_VENUE } from './mullanpur';
import { HPCA_DHARAMSALA_VENUE } from './hpcaDharamsala';
import { BARSAPARA_VENUE } from './barsapara';
import { ACA_VDCA_VENUE } from './acaVdca';

const CUSTOM_VENUES_STORAGE_KEY = 'pickmyview:v1:custom-venues';

export const BUILTIN_STADIUMS: VenueConfig[] = [
  NARENDRA_MODI_VENUE,
  WANKHEDE_VENUE,
  CHINNASWAMY_VENUE,
  EDEN_GARDENS_VENUE,
  CHEPAUK_VENUE,
  ARUN_JAITLEY_VENUE,
  RAJIV_GANDHI_VENUE,
  EKANA_VENUE,
  SAWAY_MANSINGH_VENUE,
  MULLANPUR_VENUE,
  HPCA_DHARAMSALA_VENUE,
  BARSAPARA_VENUE,
  ACA_VDCA_VENUE,
];

function loadCustomVenues(): VenueConfig[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_VENUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is VenueConfig =>
        Boolean(v && typeof v.venueId === 'string' && Array.isArray(v.stands) && v.stands.length >= 4)
    );
  } catch {
    return [];
  }
}

export const STADIUM_REGISTRY: VenueConfig[] = [
  ...BUILTIN_STADIUMS,
  ...loadCustomVenues(),
];

export const DEFAULT_VENUE_ID = NARENDRA_MODI_VENUE.venueId;

export function registerCustomVenue(venue: VenueConfig): VenueConfig[] {
  const existingIdx = STADIUM_REGISTRY.findIndex((v) => v.venueId === venue.venueId);
  if (existingIdx >= 0) {
    STADIUM_REGISTRY[existingIdx] = venue;
  } else {
    STADIUM_REGISTRY.push(venue);
  }
  try {
    const customOnly = STADIUM_REGISTRY.filter((v) => v.isProceduralRuntime);
    window.localStorage.setItem(CUSTOM_VENUES_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore storage quota errors
  }
  return [...STADIUM_REGISTRY];
}

export function getVenueById(venueId: string): VenueConfig {
  return (
    STADIUM_REGISTRY.find((v) => v.venueId === venueId) ?? NARENDRA_MODI_VENUE
  );
}
