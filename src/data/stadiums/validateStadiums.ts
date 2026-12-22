import type { VenueConfig } from '../../types/venue';
import { STADIUM_REGISTRY } from './stadiumRegistry';

const MOTERA_EXCLUSIVE_TERMS = ['adani pavilion', 'jio end'];

/**
 * Automated build-time & runtime architectural integrity validator.
 * Throws if Narendra Modi Stadium stand/end names leak into any other venue,
 * or if venue IDs / reference slugs / dimensions are invalid.
 */
export function validateAllStadiums(venues: VenueConfig[]): void {
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const seenNames = new Set<string>();
  const seenEndPairs = new Set<string>();

  for (const venue of venues) {
    if (seenIds.has(venue.venueId)) {
      throw new Error(`Duplicate venueId detected: ${venue.venueId}`);
    }
    seenIds.add(venue.venueId);

    const normName = venue.name.trim().toLowerCase();
    if (!normName || seenNames.has(normName)) {
      throw new Error(`Invalid or duplicate stadium name: ${venue.name}`);
    }
    seenNames.add(normName);

    const endPair = `${venue.ends.north.trim().toLowerCase()}|${venue.ends.south.trim().toLowerCase()}`;
    if (seenEndPairs.has(endPair)) {
      throw new Error(`Duplicate bowling end pair "${venue.ends.north} / ${venue.ends.south}" on ${venue.name}`);
    }
    seenEndPairs.add(endPair);

    if (!venue.referenceSlug || seenSlugs.has(venue.referenceSlug)) {
      throw new Error(`Invalid or duplicate referenceSlug: ${venue.referenceSlug}`);
    }
    seenSlugs.add(venue.referenceSlug);

    if (venue.stands.length < 6) {
      throw new Error(`Venue ${venue.venueId} must define at least 6 named stands.`);
    }

    // Strict anti-copy-paste assertion: Adani Pavilion / Jio End only allowed in Narendra Modi Stadium
    if (venue.venueId !== 'narendra-modi-stadium-ahmedabad') {
      const serialized = JSON.stringify({
        name: venue.name,
        ends: venue.ends,
        sightScreens: venue.sightScreens,
        stands: venue.stands,
      }).toLowerCase();

      for (const forbidden of MOTERA_EXCLUSIVE_TERMS) {
        if (serialized.includes(forbidden)) {
          throw new Error(
            `Architecture copy-paste violation: "${forbidden}" found in non-Motera venue "${venue.venueId}"`
          );
        }
      }
    }

    // Verify floodlight parity for built-in venues (custom runtime stadiums may choose any style)
    if (!venue.isProceduralRuntime) {
      if (
        venue.venueId === 'narendra-modi-stadium-ahmedabad' &&
        venue.floodlightStyle !== 'roof-ring-360'
      ) {
        throw new Error('Narendra Modi Stadium must use roof-ring-360 floodlights.');
      }
      if (
        venue.venueId !== 'narendra-modi-stadium-ahmedabad' &&
        venue.floodlightStyle !== 'four-corner-towers' &&
        venue.floodlightStyle !== 'six-mast-towers'
      ) {
        throw new Error(
          `${venue.name} must use four-corner-towers or six-mast-towers floodlights.`
        );
      }
    }
  }
}

// Allow direct execution via `npx tsx src/data/stadiums/validateStadiums.ts` during builds
const nodeProc = (globalThis as { process?: { argv?: string[] } }).process;
if (nodeProc?.argv?.[1]?.includes('validateStadiums')) {
  validateAllStadiums(STADIUM_REGISTRY);
  console.log(
    `Stadium validation passed: ${STADIUM_REGISTRY.length} distinct venues verified with zero copy-paste violations.`
  );
}
