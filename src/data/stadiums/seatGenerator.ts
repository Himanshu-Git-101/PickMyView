import type {
  SeatNode,
  StandConfig,
  TierConfig,
  VenueConfig,
  ViewClassification,
} from '../../types/venue';

export function tierHeightMod(
  venue: VenueConfig,
  angleRad: number,
  tRow: number,
  tierId: TierConfig['id']
): number {
  if (tierId !== 'upper') return 0;
  if (venue.roofStyle === 'wankhede-cantilever') {
    // Matches blender/common_arch.py: 5-level N/S vs 3-level E/W coastal profile
    return Math.cos(2.0 * angleRad) * 2.2 * tRow;
  }
  if (venue.roofStyle === 'chepauk-hopkins-arch') {
    // Matches blender/common_arch.py: lower western stands for coastal airflow
    const westFactor = Math.max(0.0, -Math.sin(angleRad));
    return -westFactor * 3.2 * tRow;
  }
  if (venue.roofStyle === 'sawai-mansingh-open') {
    // Matches blender/common_arch.py: low-slung open East/West wings
    return -Math.abs(Math.sin(angleRad)) * 3.6 * tRow;
  }
  if (venue.roofStyle === 'hpca-himachali-pagoda') {
    // Matches blender/common_arch.py: lower northern/eastern valley side for Dhauladhar peaks
    return -Math.max(0.0, Math.cos(angleRad - 0.55)) * 2.2 * tRow;
  }
  return 0;
}

export function ovalPoint(
  radialOffsetMeters: number,
  angleRad: number,
  y: number,
  venue: VenueConfig
): [number, number, number] {
  const rx = venue.field.semiMinorX + radialOffsetMeters;
  const rz = venue.field.semiMajorZ + radialOffsetMeters;
  const x = rx * Math.sin(angleRad);
  const z = -rz * Math.cos(angleRad);
  return [x, y, z];
}

function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

export function angularDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(diff, 360 - diff);
}

function classifyView(angleDeg: number): ViewClassification {
  const distNorth = angularDistanceDeg(angleDeg, 0);
  const distSouth = angularDistanceDeg(angleDeg, 180);
  if (Math.min(distNorth, distSouth) <= 25) {
    return 'Behind Bowler Arm (Straight)';
  }
  const distEast = angularDistanceDeg(angleDeg, 90);
  const distWest = angularDistanceDeg(angleDeg, 270);
  if (Math.min(distEast, distWest) <= 25) {
    return 'Square of Wicket';
  }
  return 'Deep Fine / Mid-Wicket';
}

function roundToNearestHundred(amount: number): number {
  return Math.round(amount / 100) * 100;
}

const PAVILION_BAYS_BY_SLUG: Record<string, [number, number][]> = {
  'narendra-modi-stadium': [[0, 12.0], [180, 12.0]],
  'wankhede-stadium': [[0, 12.0], [180, 11.0]],
  'm-chinnaswamy-stadium': [[0, 12.0]],
  'eden-gardens': [[270, 13.0]],
  'ma-chidambaram-stadium': [[0, 11.0], [180, 10.0], [315, 10.0]],
  'arun-jaitley-stadium': [[0, 11.0], [180, 12.0], [225, 9.0]],
  'rajiv-gandhi-stadium': [[0, 11.5], [180, 12.0]],
  'ekana-stadium': [[0, 12.0], [180, 12.0]],
  'sawai-mansingh-stadium': [[0, 11.5], [180, 12.0]],
  'mullanpur-stadium': [[0, 12.0], [180, 10.5]],
  'hpca-stadium': [[180, 11.0]],
  'barsapara-stadium': [[0, 11.5], [180, 11.0]],
  'aca-vdca-stadium': [[0, 11.5], [180, 11.5]],
};

function buildSeatForStandTier(
  venue: VenueConfig,
  stand: StandConfig,
  tier: TierConfig,
  seatsOut: SeatNode[]
): void {
  const { roofInnerRadialOffset, corporateRingRadialInner } = venue.architecture;
  const rawSpan = Math.max(10, stand.angleEndDeg - stand.angleStartDeg);
  const aisleMarginDeg = Math.min(2.2, rawSpan * 0.08);
  const usableStart = stand.angleStartDeg + aisleMarginDeg;
  const usableEnd = stand.angleEndDeg - aisleMarginDeg;
  const angleSpan = usableEnd - usableStart;
  const spanScale = rawSpan / 45;
  const openCorners = venue.openCornerAnglesDeg ?? [];

  for (let rowIdx = 0; rowIdx < tier.rows; rowIdx++) {
    const rowNum = rowIdx + 1;
    const tRow = tier.rows > 1 ? rowIdx / (tier.rows - 1) : 0;
    const radialOffset =
      tier.radialStartMeters + tRow * (tier.radialEndMeters - tier.radialStartMeters);
    const y =
      tier.elevationStartMeters +
      tRow * (tier.elevationEndMeters - tier.elevationStartMeters);

    const rowSeatCount = Math.max(
      6,
      Math.round(tier.seatsPerRowPerStand * spanScale * (0.9 + 0.2 * tRow))
    );
    const tierCode = tier.id === 'lower' ? 'L' : tier.id === 'club' ? 'C' : 'U';

    for (let sIdx = 0; sIdx < rowSeatCount; sIdx++) {
      const tSeat = rowSeatCount > 1 ? sIdx / (rowSeatCount - 1) : 0.5;
      const angleDeg = usableStart + tSeat * angleSpan;

      // Exclude narrow corner aisles if explicitly configured on a venue
      if (openCorners.some((c) => angularDistanceDeg(angleDeg, c) <= 2.2)) {
        continue;
      }

      // Exclude seats occupied by the step-conforming Sight-Screen Gantry & Players' Walk-Out bays
      if (tier.id === 'lower') {
        const blockedBySightScreen = venue.sightScreens.some(
          (screen) =>
            rowNum <= 4 &&
            angularDistanceDeg(angleDeg, screen.angleDeg) <= 4.6
        );
        if (blockedBySightScreen) {
          continue;
        }
        // Eden Gardens West B.C. Roy Players' Tunnel entrance
        if (
          venue.venueId === 'eden-gardens-kolkata' &&
          rowNum <= 3 &&
          angularDistanceDeg(angleDeg, 270) <= 3.8
        ) {
          continue;
        }
      }

      // Carve North Club/Upper bay where HPCA Dharamsala's physical Tibetan Temple-Pagoda Clubhouse sits
      if (venue.roofStyle === 'hpca-himachali-pagoda') {
        if ((tier.id === 'upper' || tier.id === 'club') && angularDistanceDeg(angleDeg, 0) <= 14.2) {
          continue;
        }
      }

      // Carve curved upper-half Pavilion/Clubhouse bays so seats never clip inside monument walls
      if (tier.id === 'upper' && rowIdx >= Math.max(0, Math.ceil(tier.rows * 0.5) - 1)) {
        const bays = PAVILION_BAYS_BY_SLUG[venue.referenceSlug] ?? [];
        if (bays.some(([bDeg, bHalf]) => angularDistanceDeg(angleDeg, bDeg) <= bHalf + 0.8)) {
          continue;
        }
      }

      const angleRad = (angleDeg * Math.PI) / 180;
      const yWithMod = y + tierHeightMod(venue, angleRad, tRow, tier.id);
      const position = ovalPoint(radialOffset, angleRad, yWithMod, venue);
      const facingAngleRad = Math.atan2(-position[0], -position[2]);
      // Realistic seated adult eye position: +1.52m above riser tread, +0.38m forward of backrest
      // so the seat's own backrest never clips into the first-person POV camera
      const eyePosition: [number, number, number] = [
        position[0] + Math.sin(facingAngleRad) * 0.38,
        position[1] + 1.52,
        position[2] + Math.cos(facingAngleRad) * 0.38,
      ];
      const lookAt: [number, number, number] = [0, 0.85, 0];

      const dx = lookAt[0] - eyePosition[0];
      const dy = eyePosition[1] - lookAt[1];
      const dz = lookAt[2] - eyePosition[2];
      const horizDist = Math.hypot(dx, dz);
      const distanceToPitchMeters = Math.round(Math.hypot(horizDist, dy) * 10) / 10;
      const elevationDeg =
        Math.round(((Math.atan2(dy, horizDist) * 180) / Math.PI) * 10) / 10;

      const customTierPrefix = stand.tierBlockCodes?.[tier.id];
      const bayCount = stand.bayCount ?? 2;
      const bayNum = Math.min(bayCount, Math.floor(tSeat * bayCount) + 1);
      const subBlock = tSeat < 0.5 ? 'A' : 'B';
      const blockCode = customTierPrefix
        ? `${customTierPrefix}-B${bayNum}`
        : `${stand.blockCodePrefix}-${tierCode}${subBlock}`;
      const effectiveTierName = stand.tierLabels?.[tier.id] ?? tier.name;

      const underCorporateOverhang =
        tier.id === 'lower' && radialOffset >= corporateRingRadialInner - 0.6;
      const coveredRanges = venue.architecture.coveredAngleRangesDeg;
      const inCoveredArc = (() => {
        if (coveredRanges && coveredRanges.length > 0) {
          const normAng = normalizeDeg(angleDeg);
          return coveredRanges.some(([startDeg, endDeg]) => {
            const s = normalizeDeg(startDeg);
            const e = normalizeDeg(endDeg);
            return s <= e
              ? normAng >= s && normAng <= e
              : normAng >= s || normAng <= e;
          });
        }
        return venue.architecture.hasFullRoofRing !== false;
      })();
      const isShadedByCanopy =
        underCorporateOverhang ||
        (inCoveredArc && radialOffset >= roofInnerRadialOffset);

      let obstructionLabel = 'Unobstructed Sightline';
      if (underCorporateOverhang) {
        obstructionLabel = 'Clear Pitch View: Corporate Overhang';
      } else if (tier.id === 'upper' && rowNum >= Math.max(6, tier.rows - 3)) {
        obstructionLabel = 'Panoramic View: Roof Canopy Overhead';
      } else if (tier.id === 'club') {
        obstructionLabel = 'Hospitality Deck: Clear Sightline';
      }

      const rowProximityFactor =
        tier.id === 'lower'
          ? 1.18 - 0.25 * tRow
          : tier.id === 'upper'
            ? 1.15 - 0.25 * tRow
            : 1.05 - 0.05 * tRow;
      const tierMult =
        stand.tierPriceMultipliers?.[tier.id] ?? stand.priceMultiplier;
      const basePriceINR = roundToNearestHundred(
        tier.basePriceINR * tierMult * rowProximityFactor
      );

      const seatNumber = sIdx + 1;
      const id = `${venue.venueId}:${blockCode}-R${rowNum}-S${seatNumber}`;

      seatsOut.push({
        id,
        standId: stand.id,
        standName: stand.name,
        tierId: tier.id,
        tierName: effectiveTierName,
        blockCode,
        row: rowNum,
        seatNumber,
        position,
        eyePosition,
        lookAt,
        distanceToPitchMeters,
        elevationDeg,
        viewClassification: classifyView(angleDeg),
        isShadedByCanopy,
        obstructionLabel,
        basePriceINR,
        facingAngleRad,
      });
    }
  }
}

const seatCache = new Map<string, SeatNode[]>();

export function getSeatsForVenue(venue: VenueConfig): SeatNode[] {
  const existing = seatCache.get(venue.venueId);
  if (existing) return existing;

  const seats: SeatNode[] = [];
  for (const stand of venue.stands) {
    for (const tier of venue.tiers) {
      buildSeatForStandTier(venue, stand, tier, seats);
    }
  }
  seatCache.set(venue.venueId, seats);
  return seats;
}

export function getStandBadgePosition(
  stand: StandConfig,
  venue: VenueConfig
): [number, number, number] {
  const angleRad = (stand.centerAngleDeg * Math.PI) / 180;
  return ovalPoint(
    venue.architecture.seatingDepthMeters * 0.72,
    angleRad,
    venue.architecture.roofOuterHeightY + 9.5,
    venue
  );
}

export function getStandFocusCamera(
  stand: StandConfig,
  venue: VenueConfig
): {
  position: [number, number, number];
  target: [number, number, number];
} {
  const angleRad = (stand.centerAngleDeg * Math.PI) / 180;
  // Aim at the vertical center of the stand so Lower, Club, and Upper tiers all frame cleanly
  const target = ovalPoint(
    venue.architecture.seatingDepthMeters * 0.48,
    angleRad,
    venue.architecture.corporateRingBaseY + 5.5,
    venue
  );
  // Position camera just past center pitch facing the stand so all 3 tiers + row markers are visible
  const camOppositeAngle = angleRad + Math.PI;
  const camR = Math.min(venue.field.semiMinorX, venue.field.semiMajorZ) * 0.16;
  const camX = camR * Math.sin(camOppositeAngle) + 6 * Math.cos(angleRad);
  const camZ = -camR * Math.cos(camOppositeAngle) + 6 * Math.sin(angleRad);
  const camY = Math.min(
    venue.architecture.corporateRingBaseY + 14,
    venue.architecture.roofInnerHeightY - 5
  );
  return {
    position: [camX, camY, camZ],
    target,
  };
}
