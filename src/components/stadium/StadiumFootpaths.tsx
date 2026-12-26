import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  angularDistanceDeg,
  ovalPoint,
  tierHeightMod,
} from '../../data/stadiums/seatGenerator';
import {
  createPavedFootpathPBR,
  createStairTreadPBR,
  createSyntheticApronPBR,
  type SurfacePBR,
} from '../../utils/pbrTextures';
import type { TimeOfDay, VenueConfig } from '../../types/venue';

let sharedPavedPBR: SurfacePBR | null = null;
let sharedStairTreadPBR: SurfacePBR | null = null;
let sharedServiceApronPBR: SurfacePBR | null = null;

function getPavedFootpathPBR(): SurfacePBR {
  if (!sharedPavedPBR) sharedPavedPBR = createPavedFootpathPBR();
  return sharedPavedPBR;
}

function getStairTreadPBR(): SurfacePBR {
  if (!sharedStairTreadPBR) sharedStairTreadPBR = createStairTreadPBR();
  return sharedStairTreadPBR;
}

function getServiceApronPBR(): SurfacePBR {
  if (!sharedServiceApronPBR) sharedServiceApronPBR = createSyntheticApronPBR();
  return sharedServiceApronPBR;
}

const PAVED_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
const STAIR_NORMAL_SCALE = new THREE.Vector2(0.42, 0.42);
const APRON_NORMAL_SCALE = new THREE.Vector2(0.28, 0.28);

const PAVILION_UPPER_BAYS: Record<string, [number, number][]> = {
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

function isUpperAisleCarvedByMonument(
  venue: VenueConfig,
  deg: number,
  tRow: number
): boolean {
  if (venue.roofStyle === 'hpca-himachali-pagoda' && angularDistanceDeg(deg, 0) <= 14.5) {
    return true;
  }
  if (tRow >= 0.46) {
    const bays = PAVILION_UPPER_BAYS[venue.referenceSlug] ?? [];
    if (bays.some(([bDeg, bHalf]) => angularDistanceDeg(deg, bDeg) <= bHalf + 0.6)) {
      return true;
    }
  }
  return false;
}

interface StadiumFootpathsProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
}

function buildBalustradeCapTubeGeometry(
  rOff: number,
  baseY: number,
  venue: VenueConfig,
  tierId: 'lower' | 'club' | 'upper',
  segments = 160
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const th = (i / segments) * Math.PI * 2;
    const mod = tierId === 'upper' ? tierHeightMod(venue, th, 0, 'upper') : 0;
    const [x, y, z] = ovalPoint(rOff, th, baseY + mod, venue);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, segments, 0.046, 8, true);
}

/**
 * Builds a paved 360° oval footpath ring at a given radial range and elevation,
 * optionally conforming to upper-tier crest modulation (`useUpperCrestMod`).
 */
function buildOvalWalkwayRingGeometry(
  rInner: number,
  rOuter: number,
  y: number,
  venue: VenueConfig,
  segments = 160,
  useUpperCrestMod = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const yEff = y + (useUpperCrestMod ? tierHeightMod(venue, theta, 1.0, 'upper') : 0);
    const [xIn, , zIn] = ovalPoint(rInner, theta, yEff, venue);
    const [xOut, , zOut] = ovalPoint(rOuter, theta, yEff, venue);

    positions.push(xIn, yEff, zIn);
    uvs.push(u * 48, 0);
    positions.push(xOut, yEff, zOut);
    uvs.push(u * 48, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createGateSignTexture(gateNum: number, standShort: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#7ef2b8';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GATE ${gateNum} • ${standShort.toUpperCase()}`, 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function StadiumFootpaths({ venue, timeOfDay }: StadiumFootpathsProps) {
  const isNight = timeOfDay === 'night';
  const { stands, tiers, architecture } = venue;
  const lowerTier = tiers.find((t) => t.id === 'lower')!;
  const clubTier = tiers.find((t) => t.id === 'club');
  const upperTier = tiers.find((t) => t.id === 'upper')!;

  const lowerStairStepsRef = useRef<THREE.InstancedMesh>(null);
  const upperStairStepsRef = useRef<THREE.InstancedMesh>(null);
  const stairStepLightsRef = useRef<THREE.InstancedMesh>(null);
  const handrailsRef = useRef<THREE.InstancedMesh>(null);
  const handrailPostsRef = useRef<THREE.InstancedMesh>(null);
  const soffitBeamsRef = useRef<THREE.InstancedMesh>(null);
  const soffitLightsRef = useRef<THREE.InstancedMesh>(null);
  const parapetPostsRef = useRef<THREE.InstancedMesh>(null);
  const groundLampsRef = useRef<THREE.InstancedMesh>(null);
  const groundLampBulbsRef = useRef<THREE.InstancedMesh>(null);
  const vomitoryFramesRef = useRef<THREE.InstancedMesh>(null);
  const vomitoryThroatsRef = useRef<THREE.InstancedMesh>(null);

  const pavedPBR = useMemo(() => getPavedFootpathPBR(), []);
  const stairPBR = useMemo(() => getStairTreadPBR(), []);
  const apronPBR = useMemo(() => getServiceApronPBR(), []);

  // Low-profile 360° Brushed Stainless-Steel Balustrade Top Cap Handrails
  const balustradeCapGeoms = useMemo(
    () => [
      buildBalustradeCapTubeGeometry(1.55, lowerTier.elevationStartMeters + 0.72, venue, 'lower'),
      buildBalustradeCapTubeGeometry(
        (clubTier?.radialStartMeters ?? architecture.corporateRingRadialInner) - 0.62,
        (clubTier?.elevationStartMeters ?? architecture.corporateRingBaseY + 0.5) + 0.66,
        venue,
        'club'
      ),
      buildBalustradeCapTubeGeometry(
        upperTier.radialStartMeters - 0.72,
        upperTier.elevationStartMeters + 0.68,
        venue,
        'upper'
      ),
    ],
    [venue, lowerTier, clubTier, upperTier, architecture]
  );

  // Circumferential Footpaths & Concourse Walkways
  const fieldServiceWalkwayGeom = useMemo(
    () => buildOvalWalkwayRingGeometry(0.1, 2.5, 0.06, venue, 160),
    [venue]
  );
  const lowerFrontFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        1.5,
        lowerTier.radialStartMeters - 0.1,
        lowerTier.elevationStartMeters - 0.28,
        venue,
        160
      ),
    [lowerTier, venue]
  );
  const lowerBackConcourseGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        lowerTier.radialEndMeters + 0.4,
        lowerTier.radialEndMeters + 2.4,
        lowerTier.elevationEndMeters + 0.32,
        venue,
        160
      ),
    [lowerTier, venue]
  );
  const clubPromenadeFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        architecture.corporateRingRadialInner - 0.3,
        architecture.corporateRingRadialInner + 0.8,
        architecture.corporateRingBaseY + 0.52,
        venue,
        160
      ),
    [architecture, venue]
  );
  const upperFrontFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        upperTier.radialStartMeters - 1.0,
        upperTier.radialStartMeters + 0.1,
        upperTier.elevationStartMeters - 0.35,
        venue,
        160
      ),
    [upperTier, venue]
  );
  const upperRearFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        upperTier.radialEndMeters + 0.4,
        upperTier.radialEndMeters + 2.5,
        upperTier.elevationEndMeters + 0.35,
        venue,
        160,
        true
      ),
    [upperTier, venue]
  );
  const podiumPromenadeGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        architecture.roofOuterRadialOffset + 5.5,
        architecture.roofOuterRadialOffset + 20.0,
        0.85,
        venue,
        160
      ),
    [architecture.roofOuterRadialOffset, venue]
  );
  const groundApproachRoadGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        architecture.roofOuterRadialOffset + 24.0,
        architecture.roofOuterRadialOffset + 38.0,
        -architecture.podiumHeightMeters + 0.08,
        venue,
        160
      ),
    [architecture, venue]
  );
  const groundOuterSidewalkGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        architecture.roofOuterRadialOffset + 38.0,
        architecture.roofOuterRadialOffset + 46.5,
        -architecture.podiumHeightMeters + 0.14,
        venue,
        160
      ),
    [architecture, venue]
  );

  // Radial Staircase Aisles strictly along stand boundaries
  const aisleAnglesDeg = useMemo(() => stands.map((stand) => stand.angleStartDeg), [stands]);

  // 2 ergonomic half-riser granite steps per seating row
  const stepsPerLowerAisle = Math.max(16, lowerTier.rows * 2);
  const stepsPerUpperAisle = Math.max(18, upperTier.rows * 2);
  const lowerStepCount = aisleAnglesDeg.length * stepsPerLowerAisle;
  const upperStepCount = aisleAnglesDeg.length * stepsPerUpperAisle;
  const totalStepLightCount =
    aisleAnglesDeg.length * (lowerTier.rows + upperTier.rows);
  const handrailSegsPerTier = 4;
  const handrailCount = aisleAnglesDeg.length * 2 * handrailSegsPerTier;
  const handrailPostCount = aisleAnglesDeg.length * 2 * (handrailSegsPerTier + 1);

  useEffect(() => {
    const dummy = new THREE.Object3D();

    // 1. Lower Bowl Radial Granite Staircases (conforms flush to concrete risers, +0.035m proud)
    if (lowerStairStepsRef.current) {
      let idx = 0;
      const rSpan = lowerTier.radialEndMeters - lowerTier.radialStartMeters + 0.3;
      const stepDepth = Math.max(0.54, Math.min(0.92, (rSpan / stepsPerLowerAisle) * 1.04));
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        const blockedBySight = venue.sightScreens.some(
          (sc) => angularDistanceDeg(deg, sc.angleDeg) <= 4.8
        );
        for (let s = 0; s < stepsPerLowerAisle; s++) {
          const t = s / Math.max(1, stepsPerLowerAisle - 1);
          const skipSight = blockedBySight && t < 0.36;
          const r = lowerTier.radialStartMeters - 0.15 + t * rSpan;
          const yBase =
            lowerTier.elevationStartMeters +
            t * (lowerTier.elevationEndMeters - lowerTier.elevationStartMeters) +
            tierHeightMod(venue, theta, t, 'lower');
          const [x, py, z] = ovalPoint(r, theta, yBase + 0.035, venue);
          dummy.position.set(x, py, z);
          dummy.rotation.set(0, Math.atan2(-x, -z), 0);
          dummy.scale.set(skipSight ? 0 : 1.16, skipSight ? 0 : 0.14, skipSight ? 0 : stepDepth);
          dummy.updateMatrix();
          lowerStairStepsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      lowerStairStepsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Upper Bowl Radial Granite Staircases (exact tierHeightMod conformance — ZERO floating dark blocks!)
    if (upperStairStepsRef.current) {
      let idx = 0;
      const rSpan = upperTier.radialEndMeters - upperTier.radialStartMeters + 0.3;
      const stepDepth = Math.max(0.54, Math.min(0.95, (rSpan / stepsPerUpperAisle) * 1.04));
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        for (let s = 0; s < stepsPerUpperAisle; s++) {
          const t = s / Math.max(1, stepsPerUpperAisle - 1);
          const carved = isUpperAisleCarvedByMonument(venue, deg, t);
          const r = upperTier.radialStartMeters - 0.15 + t * rSpan;
          const yBase =
            upperTier.elevationStartMeters +
            t * (upperTier.elevationEndMeters - upperTier.elevationStartMeters) +
            tierHeightMod(venue, theta, t, 'upper');
          const [x, py, z] = ovalPoint(r, theta, yBase + 0.035, venue);
          dummy.position.set(x, py, z);
          dummy.rotation.set(0, Math.atan2(-x, -z), 0);
          dummy.scale.set(carved ? 0 : 1.18, carved ? 0 : 0.14, carved ? 0 : stepDepth);
          dummy.updateMatrix();
          upperStairStepsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      upperStairStepsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Slim Recessed Step-Edge LED / Photoluminescent Nosing Strips (exact tierHeightMod conformance)
    if (stairStepLightsRef.current) {
      let idx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        const blockedBySight = venue.sightScreens.some(
          (sc) => angularDistanceDeg(deg, sc.angleDeg) <= 4.8
        );
        for (let s = 0; s < lowerTier.rows; s++) {
          const t = s / Math.max(1, lowerTier.rows - 1);
          const skip = blockedBySight && t < 0.36;
          const rL =
            lowerTier.radialStartMeters -
            0.22 +
            t * (lowerTier.radialEndMeters - lowerTier.radialStartMeters);
          const yL =
            lowerTier.elevationStartMeters +
            t * (lowerTier.elevationEndMeters - lowerTier.elevationStartMeters) +
            tierHeightMod(venue, theta, t, 'lower') +
            0.105;
          const [xl, yl, zl] = ovalPoint(rL, theta, yL, venue);
          dummy.position.set(xl, yl, zl);
          dummy.rotation.set(0, Math.atan2(-xl, -zl), 0);
          dummy.scale.set(skip ? 0 : 1, skip ? 0 : 1, skip ? 0 : 1);
          dummy.updateMatrix();
          stairStepLightsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
        for (let s = 0; s < upperTier.rows; s++) {
          const t = s / Math.max(1, upperTier.rows - 1);
          const carved = isUpperAisleCarvedByMonument(venue, deg, t);
          const rU =
            upperTier.radialStartMeters -
            0.22 +
            t * (upperTier.radialEndMeters - upperTier.radialStartMeters);
          const yU =
            upperTier.elevationStartMeters +
            t * (upperTier.elevationEndMeters - upperTier.elevationStartMeters) +
            tierHeightMod(venue, theta, t, 'upper') +
            0.105;
          const [xu, yu, zu] = ovalPoint(rU, theta, yU, venue);
          dummy.position.set(xu, yu, zu);
          dummy.rotation.set(0, Math.atan2(-xu, -zu), 0);
          dummy.scale.set(carved ? 0 : 1, carved ? 0 : 1, carved ? 0 : 1);
          dummy.updateMatrix();
          stairStepLightsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      stairStepLightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Brushed Stainless-Steel Central Staircase Handrails + Vertical Stanchion Posts
    if (handrailsRef.current && handrailPostsRef.current) {
      let rIdx = 0;
      let pIdx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        const blockedBySight = venue.sightScreens.some(
          (sc) => angularDistanceDeg(deg, sc.angleDeg) <= 4.8
        );
        for (const tier of [lowerTier, upperTier]) {
          for (let seg = 0; seg < handrailSegsPerTier; seg++) {
            const t0 = seg / handrailSegsPerTier;
            const t1 = (seg + 1) / handrailSegsPerTier;
            const hide =
              (tier.id === 'lower' && blockedBySight && t0 < 0.36) ||
              (tier.id === 'upper' && isUpperAisleCarvedByMonument(venue, deg, t1));

            const r0 = tier.radialStartMeters + t0 * (tier.radialEndMeters - tier.radialStartMeters);
            const r1 = tier.radialStartMeters + t1 * (tier.radialEndMeters - tier.radialStartMeters);
            const y0 =
              tier.elevationStartMeters +
              t0 * (tier.elevationEndMeters - tier.elevationStartMeters) +
              tierHeightMod(venue, theta, t0, tier.id) +
              0.82;
            const y1 =
              tier.elevationStartMeters +
              t1 * (tier.elevationEndMeters - tier.elevationStartMeters) +
              tierHeightMod(venue, theta, t1, tier.id) +
              0.82;

            const p0 = new THREE.Vector3(...ovalPoint(r0, theta, y0, venue));
            const p1 = new THREE.Vector3(...ovalPoint(r1, theta, y1, venue));
            const mid = p0.clone().add(p1).multiplyScalar(0.5);
            dummy.position.copy(mid);
            dummy.lookAt(p1);
            dummy.scale.set(hide ? 0 : 1, hide ? 0 : 1, hide ? 0 : p1.distanceTo(p0));
            dummy.updateMatrix();
            handrailsRef.current.setMatrixAt(rIdx++, dummy.matrix);

            // Vertical handrail post at segment start
            dummy.position.set(p0.x, p0.y - 0.38, p0.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(hide ? 0 : 1, hide ? 0 : 1, hide ? 0 : 1);
            dummy.updateMatrix();
            handrailPostsRef.current.setMatrixAt(pIdx++, dummy.matrix);

            if (seg === handrailSegsPerTier - 1) {
              dummy.position.set(p1.x, p1.y - 0.38, p1.z);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.set(hide ? 0 : 1, hide ? 0 : 1, hide ? 0 : 1);
              dummy.updateMatrix();
              handrailPostsRef.current.setMatrixAt(pIdx++, dummy.matrix);
            }
          }
        }
      }
      handrailsRef.current.instanceMatrix.needsUpdate = true;
      handrailPostsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Corporate Overhang Thin Structural Soffit Ribs & Warm Downlights
    if (soffitBeamsRef.current && soffitLightsRef.current) {
      const beamCount = 48;
      const soffitY =
        (clubTier?.elevationStartMeters ?? architecture.corporateRingBaseY + 0.5) - 0.82;
      const soffitRIn =
        (clubTier?.radialStartMeters ?? architecture.corporateRingRadialInner) - 0.4;
      const soffitROut = Math.max(soffitRIn + 1.4, lowerTier.radialEndMeters + 1.2);
      for (let i = 0; i < beamCount; i++) {
        const theta = (i / beamCount) * Math.PI * 2;
        const pIn = new THREE.Vector3(...ovalPoint(soffitRIn, theta, soffitY, venue));
        const pOut = new THREE.Vector3(...ovalPoint(soffitROut, theta, soffitY, venue));
        const mid = pIn.clone().add(pOut).multiplyScalar(0.5);
        dummy.position.copy(mid);
        dummy.lookAt(pOut);
        dummy.scale.set(1, 1, pOut.distanceTo(pIn));
        dummy.updateMatrix();
        soffitBeamsRef.current.setMatrixAt(i, dummy.matrix);

        const lTheta = ((i + 0.5) / beamCount) * Math.PI * 2;
        const [lx, ly, lz] = ovalPoint(soffitRIn + 1.6, lTheta, soffitY + 0.04, venue);
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        soffitLightsRef.current.setMatrixAt(i, dummy.matrix);
      }
      soffitBeamsRef.current.instanceMatrix.needsUpdate = true;
      soffitLightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 6. Stainless-Steel Front Parapet Stanchion Posts
    if (parapetPostsRef.current) {
      let idx = 0;
      const ringSpecs: [number, number, 'none' | 'upperFront' | 'upperRear'][] = [
        [1.55, lowerTier.elevationStartMeters + 0.24, 'none'],
        [
          (clubTier?.radialStartMeters ?? architecture.corporateRingRadialInner) - 0.62,
          (clubTier?.elevationStartMeters ?? architecture.corporateRingBaseY + 0.5) + 0.18,
          'none',
        ],
        [upperTier.radialStartMeters - 0.72, upperTier.elevationStartMeters + 0.2, 'upperFront'],
        [upperTier.radialEndMeters + 2.0, upperTier.elevationEndMeters + 0.65, 'upperRear'],
      ];
      for (const [r, y, modMode] of ringSpecs) {
        for (let i = 0; i < 48; i++) {
          const theta = (i / 48) * Math.PI * 2;
          const yMod =
            modMode === 'upperRear'
              ? tierHeightMod(venue, theta, 1.0, 'upper')
              : modMode === 'upperFront'
                ? tierHeightMod(venue, theta, 0.0, 'upper')
                : 0;
          const [px, py, pz] = ovalPoint(r, theta, y + yMod, venue);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          parapetPostsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      parapetPostsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 7. Ground-Level Approach Sidewalk Streetlamps
    if (groundLampsRef.current && groundLampBulbsRef.current) {
      const lampCount = 40;
      const lampR = architecture.roofOuterRadialOffset + 40.5;
      const baseY = -architecture.podiumHeightMeters;
      for (let i = 0; i < lampCount; i++) {
        const theta = (i / lampCount) * Math.PI * 2;
        const [lx, , lz] = ovalPoint(lampR, theta, 0, venue);
        dummy.position.set(lx, baseY + 3.8, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        groundLampsRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lx, baseY + 7.7, lz);
        dummy.updateMatrix();
        groundLampBulbsRef.current.setMatrixAt(i, dummy.matrix);
      }
      groundLampsRef.current.instanceMatrix.needsUpdate = true;
      groundLampBulbsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 8. Recessed Precast Concrete Vomitory Entry Tunnels on Radial Aisles
    if (vomitoryFramesRef.current && vomitoryThroatsRef.current) {
      let vIdx = 0;
      for (const deg of aisleAnglesDeg) {
        const th = (deg * Math.PI) / 180;
        for (const [tierCfg, tRow] of [
          [lowerTier, 0.48],
          [upperTier, 0.44],
        ] as const) {
          const hide =
            tierCfg.id === 'upper' && isUpperAisleCarvedByMonument(venue, deg, tRow);
          const rOff =
            tierCfg.radialStartMeters +
            tRow * (tierCfg.radialEndMeters - tierCfg.radialStartMeters);
          const baseElev =
            tierCfg.elevationStartMeters +
            tRow * (tierCfg.elevationEndMeters - tierCfg.elevationStartMeters);
          const yElev = baseElev + tierHeightMod(venue, th, tRow, tierCfg.id);
          const [vx, vy, vz] = ovalPoint(rOff, th, yElev, venue);
          const yaw = Math.atan2(-vx, -vz);

          dummy.position.set(vx, vy + 0.14, vz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(hide ? 0 : 1, hide ? 0 : 1, hide ? 0 : 1);
          dummy.updateMatrix();
          vomitoryFramesRef.current.setMatrixAt(vIdx, dummy.matrix);

          dummy.position.set(
            vx + Math.sin(yaw) * 0.08,
            vy + 0.09,
            vz + Math.cos(yaw) * 0.08
          );
          dummy.updateMatrix();
          vomitoryThroatsRef.current.setMatrixAt(vIdx, dummy.matrix);
          vIdx++;
        }
      }
      vomitoryFramesRef.current.instanceMatrix.needsUpdate = true;
      vomitoryThroatsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [
    aisleAnglesDeg,
    tiers,
    venue,
    architecture,
    lowerTier,
    clubTier,
    upperTier,
    stepsPerLowerAisle,
    stepsPerUpperAisle,
  ]);

  const gateRamps = useMemo(() => {
    return stands.map((stand, i) => ({
      stand,
      gateNum: i + 1,
      angleRad: (stand.centerAngleDeg * Math.PI) / 180,
      signTex: createGateSignTexture(i + 1, stand.shortName),
    }));
  }, [stands]);

  useEffect(() => {
    return () => {
      fieldServiceWalkwayGeom.dispose();
      lowerFrontFootpathGeom.dispose();
      lowerBackConcourseGeom.dispose();
      clubPromenadeFootpathGeom.dispose();
      upperFrontFootpathGeom.dispose();
      upperRearFootpathGeom.dispose();
      podiumPromenadeGeom.dispose();
      groundApproachRoadGeom.dispose();
      groundOuterSidewalkGeom.dispose();
      for (const cg of balustradeCapGeoms) cg.dispose();
      for (const g of gateRamps) g.signTex.dispose();
    };
  }, [
    fieldServiceWalkwayGeom,
    lowerFrontFootpathGeom,
    lowerBackConcourseGeom,
    clubPromenadeFootpathGeom,
    upperFrontFootpathGeom,
    upperRearFootpathGeom,
    podiumPromenadeGeom,
    groundApproachRoadGeom,
    groundOuterSidewalkGeom,
    balustradeCapGeoms,
    gateRamps,
  ]);

  return (
    <group name="stadium-footpaths-and-circulation">
      {/* 360° Field-Side Textured EPDM Service Footpath & Drainage Apron */}
      <mesh geometry={fieldServiceWalkwayGeom} frustumCulled={false} receiveShadow>
        <meshStandardMaterial
          map={apronPBR.map}
          roughnessMap={apronPBR.roughnessMap}
          normalMap={apronPBR.normalMap}
          normalScale={APRON_NORMAL_SCALE}
          color="#46584f"
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {/* 360° Honed Granite Concourses, Tier Front Walkways & Podium Promenade */}
      {[
        lowerFrontFootpathGeom,
        lowerBackConcourseGeom,
        clubPromenadeFootpathGeom,
        upperFrontFootpathGeom,
        upperRearFootpathGeom,
        podiumPromenadeGeom,
        groundOuterSidewalkGeom,
      ].map((geom, idx) => (
        <mesh key={idx} geometry={geom} frustumCulled={false} receiveShadow>
          <meshStandardMaterial
            map={pavedPBR.map}
            roughnessMap={pavedPBR.roughnessMap}
            normalMap={pavedPBR.normalMap}
            normalScale={PAVED_NORMAL_SCALE}
            aoMap={pavedPBR.aoMap}
            aoMapIntensity={0.72}
            roughness={0.85}
            metalness={0.04}
          />
        </mesh>
      ))}

      {/* Ground-Level Perimeter Approach Roadway */}
      <mesh geometry={groundApproachRoadGeom} frustumCulled={false} receiveShadow>
        <meshStandardMaterial color="#1e2430" roughness={0.92} />
      </mesh>

      {/* 3D Radial Bush-Hammered Granite Staircases — Lower Bowl */}
      <instancedMesh
        ref={lowerStairStepsRef}
        args={[undefined, undefined, lowerStepCount]}
        frustumCulled={false}
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          map={stairPBR.map}
          roughnessMap={stairPBR.roughnessMap}
          normalMap={stairPBR.normalMap}
          normalScale={STAIR_NORMAL_SCALE}
          aoMap={stairPBR.aoMap}
          aoMapIntensity={0.75}
          roughness={0.84}
          metalness={0.06}
        />
      </instancedMesh>

      {/* 3D Radial Bush-Hammered Granite Staircases — Upper Bowl */}
      <instancedMesh
        ref={upperStairStepsRef}
        args={[undefined, undefined, upperStepCount]}
        frustumCulled={false}
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          map={stairPBR.map}
          roughnessMap={stairPBR.roughnessMap}
          normalMap={stairPBR.normalMap}
          normalScale={STAIR_NORMAL_SCALE}
          aoMap={stairPBR.aoMap}
          aoMapIntensity={0.75}
          roughness={0.84}
          metalness={0.06}
        />
      </instancedMesh>

      {/* Slim Recessed Photoluminescent / LED Step-Edge Nosing Strips */}
      <instancedMesh
        ref={stairStepLightsRef}
        args={[undefined, undefined, totalStepLightCount]}
        frustumCulled={false}
      >
        <boxGeometry args={[1.12, 0.024, 0.055]} />
        <meshStandardMaterial
          color="#f8e3a1"
          emissive={isNight ? '#f59e0b' : '#b45309'}
          emissiveIntensity={isNight ? 1.15 : 0.08}
          roughness={0.38}
          metalness={0.42}
          toneMapped={!isNight}
        />
      </instancedMesh>

      {/* Brushed Stainless-Steel Radial Aisle Center Handrails + Stanchion Posts */}
      <instancedMesh
        ref={handrailsRef}
        args={[undefined, undefined, handrailCount]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.048, 0.048, 1]} />
        <meshStandardMaterial color="#d4dde7" roughness={0.25} metalness={0.88} />
      </instancedMesh>
      <instancedMesh
        ref={handrailPostsRef}
        args={[undefined, undefined, handrailPostCount]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.024, 0.028, 0.78, 6]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.32} metalness={0.85} />
      </instancedMesh>

      {/* Corporate Deck Overhang Thin Structural Soffit Ribs */}
      <instancedMesh
        ref={soffitBeamsRef}
        args={[undefined, undefined, 48]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.32, 0.16, 1]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} metalness={0.35} />
      </instancedMesh>

      {/* Warm Recessed Soffit Downlights */}
      <instancedMesh
        ref={soffitLightsRef}
        args={[undefined, undefined, 48]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.4, 0.4, 0.1, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fde68a"
          emissiveIntensity={isNight ? 2.1 : 0.3}
          toneMapped={!isNight}
        />
      </instancedMesh>

      {/* Brushed-Steel Balustrade Stanchion Posts */}
      <instancedMesh
        ref={parapetPostsRef}
        args={[undefined, undefined, 192]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.052, 0.056, 1.02, 6]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.86} />
      </instancedMesh>

      {/* 360° Brushed Stainless-Steel Balustrade Top Cap Handrails */}
      {balustradeCapGeoms.map((geom, idx) => (
        <mesh key={`cap-${idx}`} geometry={geom} frustumCulled={false}>
          <meshStandardMaterial color="#dbe4ee" roughness={0.22} metalness={0.9} />
        </mesh>
      ))}

      {/* Recessed Architectural Precast Concrete Vomitory Entry Tunnels */}
      <instancedMesh
        ref={vomitoryFramesRef}
        args={[undefined, undefined, aisleAnglesDeg.length * 2]}
        frustumCulled={false}
        receiveShadow
      >
        <boxGeometry args={[1.36, 0.68, 1.38]} />
        <meshStandardMaterial
          map={pavedPBR.map}
          roughnessMap={pavedPBR.roughnessMap}
          normalMap={pavedPBR.normalMap}
          normalScale={PAVED_NORMAL_SCALE}
          color="#94a3b8"
          roughness={0.82}
          metalness={0.08}
        />
      </instancedMesh>
      <instancedMesh
        ref={vomitoryThroatsRef}
        args={[undefined, undefined, aisleAnglesDeg.length * 2]}
        frustumCulled={false}
      >
        <boxGeometry args={[1.06, 0.56, 1.44]} />
        <meshStandardMaterial color="#050811" roughness={0.98} metalness={0.02} />
      </instancedMesh>

      {/* Grand Exterior Pedestrian Entry Ramps & Illuminated Gate Arches */}
      {gateRamps.map(({ stand, angleRad, signTex }) => {
        const pTop = new THREE.Vector3(
          ...ovalPoint(architecture.roofOuterRadialOffset + 19.0, angleRad, 0.6, venue)
        );
        const pBot = new THREE.Vector3(
          ...ovalPoint(
            architecture.roofOuterRadialOffset + 42.0,
            angleRad,
            -architecture.podiumHeightMeters + 0.1,
            venue
          )
        );
        const mid = pTop.clone().add(pBot).multiplyScalar(0.5);
        const rampLen = pTop.distanceTo(pBot);
        const rotY = Math.atan2(pBot.x - pTop.x, pBot.z - pTop.z);
        const slopeAngle = Math.atan2(
          pTop.y - pBot.y,
          Math.hypot(pBot.x - pTop.x, pBot.z - pTop.z)
        );
        const [gx, , gz] = ovalPoint(architecture.roofOuterRadialOffset + 21.5, angleRad, 0, venue);

        return (
          <group key={stand.id}>
            <group position={[mid.x, mid.y, mid.z]} rotation={[0, rotY, 0]}>
              <mesh rotation={[slopeAngle, 0, 0]} frustumCulled={false} receiveShadow castShadow>
                <boxGeometry args={[12.5, 0.65, rampLen]} />
                <meshStandardMaterial
                  map={pavedPBR.map}
                  roughnessMap={pavedPBR.roughnessMap}
                  normalMap={pavedPBR.normalMap}
                  normalScale={PAVED_NORMAL_SCALE}
                  aoMap={pavedPBR.aoMap}
                  aoMapIntensity={0.7}
                  roughness={0.86}
                  metalness={0.04}
                />
              </mesh>
              {[-6.1, 6.1].map((sideX, sIdx) => (
                <mesh
                  key={sIdx}
                  position={[sideX, 0.75, 0]}
                  rotation={[slopeAngle, 0, 0]}
                  frustumCulled={false}
                >
                  <boxGeometry args={[0.35, 1.15, rampLen]} />
                  <meshStandardMaterial color="#94a3b8" roughness={0.45} metalness={0.55} />
                </mesh>
              ))}
            </group>

            <group position={[gx, 4.4, gz]} rotation={[0, rotY, 0]}>
              <mesh position={[-6.4, -0.4, 0]} frustumCulled={false}>
                <boxGeometry args={[0.85, 6.8, 0.95]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[6.4, -0.4, 0]} frustumCulled={false}>
                <boxGeometry args={[0.85, 6.8, 0.95]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[0, 3.1, 0]} frustumCulled={false}>
                <boxGeometry args={[13.8, 1.9, 1.1]} />
                <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.6} />
              </mesh>
              <mesh position={[0, 3.1, 0.58]} frustumCulled={false}>
                <planeGeometry args={[12.4, 1.6]} />
                <meshStandardMaterial
                  map={signTex}
                  emissiveMap={signTex}
                  emissive="#ffffff"
                  emissiveIntensity={isNight ? 1.3 : 0.35}
                  toneMapped={!isNight}
                />
              </mesh>
              <mesh position={[0, 3.1, -0.58]} rotation={[0, Math.PI, 0]} frustumCulled={false}>
                <planeGeometry args={[12.4, 1.6]} />
                <meshStandardMaterial
                  map={signTex}
                  emissiveMap={signTex}
                  emissive="#ffffff"
                  emissiveIntensity={isNight ? 1.3 : 0.35}
                  toneMapped={!isNight}
                />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* 40 Outer Approach Sidewalk Streetlamps */}
      <instancedMesh ref={groundLampsRef} args={[undefined, undefined, 40]} frustumCulled={false}>
        <cylinderGeometry args={[0.14, 0.2, 7.6, 6]} />
        <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.7} />
      </instancedMesh>
      <instancedMesh
        ref={groundLampBulbsRef}
        args={[undefined, undefined, 40]}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.42, 8, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive={isNight ? '#fde68a' : '#000000'}
          emissiveIntensity={isNight ? 2.6 : 0}
          toneMapped={!isNight}
        />
      </instancedMesh>
    </group>
  );
}
