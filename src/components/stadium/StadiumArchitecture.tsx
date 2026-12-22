import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ovalPoint } from '../../data/stadiums/seatGenerator';
import {
  createBroadcastInteriorTexture,
  createCorporateInteriorTexture,
  createEndSignTexture,
  createFloodlightGlowTexture,
  createLedRibbonTexture,
  createPrecastConcretePBR,
  createPtfeFabricPBR,
  createScoreboardTexture,
} from '../../utils/pbrTextures';
import type { TimeOfDay, VenueConfig } from '../../types/venue';

interface StadiumArchitectureProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
}

function buildOvalProfileGeometry(
  profile: [number, number][],
  venue: VenueConfig,
  radialSegments = 160
): THREE.BufferGeometry {
  const ringLen = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= radialSegments; i++) {
    const u = i / radialSegments;
    const theta = u * Math.PI * 2;
    for (let j = 0; j < ringLen; j++) {
      const [offset, y] = profile[j];
      const [x, py, z] = ovalPoint(offset, theta, y, venue);
      positions.push(x, py, z);
      uvs.push(u, j / Math.max(1, ringLen - 1));
    }
  }

  for (let i = 0; i < radialSegments; i++) {
    const rowA = i * ringLen;
    const rowB = (i + 1) * ringLen;
    for (let j = 0; j < ringLen - 1; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j;
      const d = rowB + j + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildSteppedTierProfile(
  rStart: number,
  rEnd: number,
  yStart: number,
  yEnd: number,
  steps: number,
  baseY: number,
  backThickness = 1.6
): [number, number][] {
  const profile: [number, number][] = [];
  profile.push([rStart - 0.8, baseY]);
  profile.push([rStart - 0.8, yStart]);

  const dr = (rEnd - rStart) / steps;
  const dy = (yEnd - yStart) / steps;

  for (let s = 0; s < steps; s++) {
    const r0 = rStart + s * dr;
    const r1 = r0 + dr;
    const y0 = yStart + s * dy;
    const y1 = y0 + dy;
    profile.push([r0, y0]);
    profile.push([r1, y0]);
    profile.push([r1, y1]);
  }

  profile.push([rEnd + backThickness, yEnd]);
  profile.push([rEnd + backThickness, baseY]);
  return profile;
}

/**
 * Builds each stadium's signature roof geometry:
 * - ptfe-pleated-ring: Narendra Modi's 48-bay radial pleated PTFE membrane
 * - chepauk-hopkins-arch: Chepauk's sweeping Hopkins-designed linked-arch curved roof
 * - wankhede-cantilever: Wankhede's sleek 25m cantilevered roof
 * - chinnaswamy-solar-truss / eden-cantilever-cauldron: Cantilevered metal-clad roofs
 */
function buildVenueRoofGeometry(venue: VenueConfig): THREE.BufferGeometry {
  const {
    roofInnerRadialOffset,
    roofOuterRadialOffset,
    roofInnerHeightY,
    roofOuterHeightY,
    roofPleatCount,
  } = venue.architecture;

  const isHopkinsArch = venue.roofStyle === 'chepauk-hopkins-arch';
  const isPleatedPtfe = venue.roofStyle === 'ptfe-pleated-ring';
  const angularSteps = isHopkinsArch ? 192 : roofPleatCount * 5;
  const radialSteps = 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= angularSteps; i++) {
    const u = i / angularSteps;
    const theta = u * Math.PI * 2;
    const waveFreq = isHopkinsArch ? 10 : roofPleatCount;
    const waveVal = isHopkinsArch
      ? Math.abs(Math.sin(theta * (waveFreq / 2)))
      : Math.cos(theta * waveFreq);

    for (let j = 0; j <= radialSteps; j++) {
      const v = j / radialSteps;
      const offset =
        roofInnerRadialOffset + v * (roofOuterRadialOffset - roofInnerRadialOffset);
      const archCurve = Math.sin(v * Math.PI) * (isHopkinsArch ? 2.4 : 1.4);
      const baseY =
        roofInnerHeightY + v * (roofOuterHeightY - roofInnerHeightY) + archCurve;

      let y = baseY;
      if (isPleatedPtfe) {
        const pleatAmp = (0.35 + 1.15 * Math.sin(v * Math.PI * 0.85)) * 1.25;
        y += waveVal * pleatAmp;
      } else if (isHopkinsArch) {
        // Hopkins linked-arch vaulted wave across interconnected stands
        y += waveVal * (2.6 * Math.sin(v * Math.PI * 0.9) + 0.9);
      } else {
        // Subtle rib modulation for cantilevered steel/membrane roofs
        y += waveVal * 0.22;
      }

      const [x, py, z] = ovalPoint(offset, theta, y, venue);
      positions.push(x, py, z);
      uvs.push(u * roofPleatCount, v * 2);
    }
  }

  const stride = radialSteps + 1;
  for (let i = 0; i < angularSteps; i++) {
    for (let j = 0; j < radialSteps; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildOvalRibbonGeometry(
  radialOffset: number,
  yBottom: number,
  yTop: number,
  venue: VenueConfig,
  segments = 160
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const [x, , z] = ovalPoint(radialOffset, theta, 0, venue);
    positions.push(x, yBottom, z);
    uvs.push(u, 0);
    positions.push(x, yTop, z);
    uvs.push(u, 1);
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

function GiantScoreboard({
  angleDeg,
  venue,
  texture,
  isNight,
}: {
  angleDeg: number;
  venue: VenueConfig;
  texture: THREE.CanvasTexture;
  isNight: boolean;
}) {
  const angleRad = (angleDeg * Math.PI) / 180;
  const r = venue.architecture.roofOuterRadialOffset - 6.2;
  const y = venue.architecture.roofInnerHeightY - 5.3;
  const [x, py, z] = ovalPoint(r, angleRad, y, venue);
  const rotY = Math.atan2(-x, -z);
  const scale = venue.field.semiMajorZ / 80;

  return (
    <group position={[x, py, z]} rotation={[0, rotY, 0]} scale={[scale, scale, 1]}>
      <mesh castShadow>
        <boxGeometry args={[22.8, 10.6, 1.4]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.65} />
      </mesh>
      {[-8.5, 8.5].map((lx, i) => (
        <mesh key={i} position={[lx, -5.6, -0.4]}>
          <boxGeometry args={[0.9, 3.2, 0.9]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, 0, 0.74]}>
        <planeGeometry args={[21.6, 9.6]} />
        <meshStandardMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.4 : 0.6}
          toneMapped={!isNight}
          roughness={0.25}
        />
      </mesh>
    </group>
  );
}

/**
 * 4 Tall Corner Stadium Floodlight Towers (Wankhede, Chinnaswamy, Eden Gardens, Chepauk)
 */
function FourCornerFloodlightTowers({
  venue,
  isNight,
}: {
  venue: VenueConfig;
  isNight: boolean;
}) {
  const towerAngles = [45, 135, 225, 315];
  const rTower = venue.architecture.roofOuterRadialOffset + 8;

  return (
    <group name="four-corner-floodlight-towers">
      {towerAngles.map((deg) => {
        const theta = (deg * Math.PI) / 180;
        const [tx, , tz] = ovalPoint(rTower, theta, 0, venue);
        const rotY = Math.atan2(-tx, -tz);
        return (
          <group key={deg} position={[tx, 0, tz]} rotation={[0, rotY, 0]}>
            {/* Tapered Steel Mast */}
            <mesh position={[0, 30, 0]} castShadow>
              <cylinderGeometry args={[1.05, 1.9, 64, 10]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.4} metalness={0.72} />
            </mesh>
            {/* Cross-brace Collar */}
            <mesh position={[0, 56, 0.6]}>
              <boxGeometry args={[14.5, 1.2, 1.4]} />
              <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.75} />
            </mesh>
            {/* Tilted High-Intensity LED Headframe */}
            <group position={[0, 61.5, 1.6]} rotation={[0.36, 0, 0]}>
              <mesh castShadow>
                <boxGeometry args={[15.5, 8.8, 1.4]} />
                <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[0, 0, 0.8]}>
                <planeGeometry args={[14.2, 7.6]} />
                <meshStandardMaterial
                  color={isNight ? '#ffffff' : '#cbd5e1'}
                  emissive={isNight ? '#f0f9ff' : '#94a3b8'}
                  emissiveIntensity={isNight ? 4.4 : 0.25}
                  toneMapped={!isNight}
                />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

export function StadiumArchitecture({ venue, timeOfDay }: StadiumArchitectureProps) {
  const { architecture, tiers } = venue;
  const isNight = timeOfDay === 'night';
  const isRingFloodlights = venue.floodlightStyle === 'roof-ring-360';
  const lowerTier = tiers.find((t) => t.id === 'lower')!;
  const upperTier = tiers.find((t) => t.id === 'upper')!;

  const corporateGlassRef = useRef<THREE.InstancedMesh>(null);
  const corporateMullionRef = useRef<THREE.InstancedMesh>(null);
  const yColStemRef = useRef<THREE.InstancedMesh>(null);
  const yColArmLeftRef = useRef<THREE.InstancedMesh>(null);
  const yColArmRightRef = useRef<THREE.InstancedMesh>(null);
  const facadeFinRef = useRef<THREE.InstancedMesh>(null);
  const compRingStrutsRef = useRef<THREE.InstancedMesh>(null);
  const vomitoryRef = useRef<THREE.InstancedMesh>(null);
  const lowerVomitoryRef = useRef<THREE.InstancedMesh>(null);
  const roofRibRef = useRef<THREE.InstancedMesh>(null);
  const roofRidgeCableRef = useRef<THREE.InstancedMesh>(null);
  const ledPodRef = useRef<THREE.InstancedMesh>(null);
  const ledGlowRef = useRef<THREE.InstancedMesh>(null);
  const solarPanelRef = useRef<THREE.InstancedMesh>(null);

  const lowerConcretePBR = useMemo(() => createPrecastConcretePBR(true), []);
  const upperConcretePBR = useMemo(() => createPrecastConcretePBR(false), []);
  const ptfePBR = useMemo(() => createPtfeFabricPBR(), []);
  const corporateInteriorTex = useMemo(() => createCorporateInteriorTexture(), []);
  const broadcastInteriorTex = useMemo(() => createBroadcastInteriorTexture(), []);
  const midLedTex = useMemo(() => createLedRibbonTexture('midtier', venue), [venue]);
  const scoreboardTex = useMemo(() => createScoreboardTexture(venue), [venue]);
  const floodGlowTex = useMemo(() => createFloodlightGlowTexture(), []);
  const northSignTex = useMemo(
    () => createEndSignTexture(venue.ends.north.toUpperCase(), `${venue.name.toUpperCase()} | NORTH END`),
    [venue.ends.north, venue.name]
  );
  const southSignTex = useMemo(
    () => createEndSignTexture(venue.ends.south.toUpperCase(), `${venue.name.toUpperCase()} | SOUTH END`),
    [venue.ends.south, venue.name]
  );

  useEffect(() => {
    return () => {
      lowerConcretePBR.dispose();
      upperConcretePBR.dispose();
      ptfePBR.dispose();
      corporateInteriorTex.dispose();
      broadcastInteriorTex.dispose();
      midLedTex.dispose();
      scoreboardTex.dispose();
      floodGlowTex.dispose();
      northSignTex.dispose();
      southSignTex.dispose();
    };
  }, [
    lowerConcretePBR,
    upperConcretePBR,
    ptfePBR,
    corporateInteriorTex,
    broadcastInteriorTex,
    midLedTex,
    scoreboardTex,
    floodGlowTex,
    northSignTex,
    southSignTex,
  ]);

  useFrame((_, rawDelta) => {
    midLedTex.offset.x = (midLedTex.offset.x - Math.min(rawDelta, 0.05) * 0.025 + 1) % 1;
  });

  // Dynamic stepped bowl geometries for the active venue
  const lowerBowlGeom = useMemo(() => {
    const profile = buildSteppedTierProfile(
      lowerTier.radialStartMeters - 0.5,
      lowerTier.radialEndMeters + 0.8,
      lowerTier.elevationStartMeters - 0.3,
      lowerTier.elevationEndMeters + 0.3,
      lowerTier.rows,
      0,
      1.8
    );
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [lowerTier, venue]);

  const corporateOverhangGeom = useMemo(() => {
    const rIn = architecture.corporateRingRadialInner;
    const rOut = architecture.corporateRingRadialOuter;
    const yBase = architecture.corporateRingBaseY;
    const yTop = architecture.corporateRingTopY;
    const profile: [number, number][] = [
      [rIn - 0.4, yBase - 0.3],
      [rIn - 0.4, yBase + 0.5],
      [rIn + 4.2, yBase + 2.4],
      [rOut, yBase + 2.4],
      [rOut, yTop + 0.3],
      [rIn + 5.2, yTop + 0.3],
      [rIn + 5.2, yTop - 0.3],
      [rOut - 1.2, yTop - 0.3],
      [rOut - 1.2, yBase + 0.1],
      [rIn - 0.4, yBase - 0.3],
    ];
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [architecture, venue]);

  const upperBowlGeom = useMemo(() => {
    const profile = buildSteppedTierProfile(
      upperTier.radialStartMeters - 0.6,
      upperTier.radialEndMeters + 0.8,
      upperTier.elevationStartMeters - 0.4,
      upperTier.elevationEndMeters + 0.4,
      upperTier.rows,
      architecture.corporateRingTopY - 0.5,
      2.2
    );
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [upperTier, architecture.corporateRingTopY, venue]);

  const podiumDeckGeom = useMemo(() => {
    const rOuter = architecture.roofOuterRadialOffset;
    const yRim = upperTier.elevationEndMeters + 0.4;
    const yPodium = -architecture.podiumHeightMeters;
    const profile: [number, number][] = [
      [rOuter - 0.8, yRim],
      [rOuter + 1.2, yRim],
      [rOuter + 4.2, yRim * 0.45],
      [rOuter + 6.0, 1.0],
      [rOuter + 20.0, 0.3],
      [rOuter + 23.0, yPodium],
      [rOuter - 0.8, yPodium],
    ];
    return buildOvalProfileGeometry(profile, venue, 144);
  }, [architecture, upperTier.elevationEndMeters, venue]);

  const midTierLedGeom = useMemo(
    () =>
      buildOvalRibbonGeometry(
        upperTier.radialStartMeters - 1.1,
        architecture.corporateRingTopY - 0.4,
        architecture.corporateRingTopY + 0.7,
        venue,
        160
      ),
    [upperTier.radialStartMeters, architecture.corporateRingTopY, venue]
  );

  const lowerBalustradeGeom = useMemo(
    () =>
      buildOvalRibbonGeometry(
        1.55,
        lowerTier.elevationStartMeters - 0.3,
        lowerTier.elevationStartMeters + 0.75,
        venue,
        160
      ),
    [lowerTier.elevationStartMeters, venue]
  );
  const clubBalustradeGeom = useMemo(
    () =>
      buildOvalRibbonGeometry(
        architecture.corporateRingRadialInner - 0.3,
        architecture.corporateRingBaseY + 0.5,
        architecture.corporateRingBaseY + 1.55,
        venue,
        160
      ),
    [architecture, venue]
  );
  const upperBalustradeGeom = useMemo(
    () =>
      buildOvalRibbonGeometry(
        upperTier.radialStartMeters - 0.8,
        upperTier.elevationStartMeters - 0.4,
        upperTier.elevationStartMeters + 0.65,
        venue,
        160
      ),
    [upperTier, venue]
  );

  const roofCanopyGeom = useMemo(() => buildVenueRoofGeometry(venue), [venue]);

  const innerTensionRingGeom = useMemo(() => {
    const { roofInnerRadialOffset, roofInnerHeightY } = architecture;
    const profile: [number, number][] = [
      [roofInnerRadialOffset - 0.9, roofInnerHeightY - 0.8],
      [roofInnerRadialOffset + 0.8, roofInnerHeightY - 0.8],
      [roofInnerRadialOffset + 0.8, roofInnerHeightY + 0.6],
      [roofInnerRadialOffset - 0.9, roofInnerHeightY + 0.6],
      [roofInnerRadialOffset - 0.9, roofInnerHeightY - 0.8],
    ];
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [architecture, venue]);

  const outerCompRingUpperGeom = useMemo(() => {
    const { roofOuterRadialOffset, roofOuterHeightY } = architecture;
    const profile: [number, number][] = [
      [roofOuterRadialOffset - 1.0, roofOuterHeightY + 0.5],
      [roofOuterRadialOffset + 1.2, roofOuterHeightY + 0.5],
      [roofOuterRadialOffset + 1.2, roofOuterHeightY + 1.9],
      [roofOuterRadialOffset - 1.0, roofOuterHeightY + 1.9],
      [roofOuterRadialOffset - 1.0, roofOuterHeightY + 0.5],
    ];
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [architecture, venue]);

  const outerCompRingLowerGeom = useMemo(() => {
    const { roofOuterRadialOffset, roofOuterHeightY } = architecture;
    const profile: [number, number][] = [
      [roofOuterRadialOffset - 1.0, roofOuterHeightY - 2.3],
      [roofOuterRadialOffset + 1.2, roofOuterHeightY - 2.3],
      [roofOuterRadialOffset + 1.2, roofOuterHeightY - 1.1],
      [roofOuterRadialOffset - 1.0, roofOuterHeightY - 1.1],
      [roofOuterRadialOffset - 1.0, roofOuterHeightY - 2.3],
    ];
    return buildOvalProfileGeometry(profile, venue, 160);
  }, [architecture, venue]);

  // Clean GPU geometry disposal when switching between the 5 stadiums
  useEffect(() => {
    return () => {
      lowerBowlGeom.dispose();
      corporateOverhangGeom.dispose();
      upperBowlGeom.dispose();
      podiumDeckGeom.dispose();
      midTierLedGeom.dispose();
      lowerBalustradeGeom.dispose();
      clubBalustradeGeom.dispose();
      upperBalustradeGeom.dispose();
      roofCanopyGeom.dispose();
      innerTensionRingGeom.dispose();
      outerCompRingUpperGeom.dispose();
      outerCompRingLowerGeom.dispose();
    };
  }, [
    lowerBowlGeom,
    corporateOverhangGeom,
    upperBowlGeom,
    podiumDeckGeom,
    midTierLedGeom,
    lowerBalustradeGeom,
    clubBalustradeGeom,
    upperBalustradeGeom,
    roofCanopyGeom,
    innerTensionRingGeom,
    outerCompRingUpperGeom,
    outerCompRingLowerGeom,
  ]);

  // Populate all InstancedMeshes dynamically for the active venue
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const {
      corporateBoxCount,
      corporateRingRadialInner,
      corporateRingBaseY,
      roofPleatCount,
      roofInnerRadialOffset,
      roofOuterRadialOffset,
      roofInnerHeightY,
      roofOuterHeightY,
    } = architecture;

    // 1. Corporate Executive Boxes & Mullions
    if (corporateGlassRef.current && corporateMullionRef.current) {
      const boxR = corporateRingRadialInner + 4.0;
      const boxY = corporateRingBaseY + 3.8;
      for (let i = 0; i < corporateBoxCount; i++) {
        const theta = (i / corporateBoxCount) * Math.PI * 2;
        const [gx, gy, gz] = ovalPoint(boxR, theta, boxY, venue);
        dummy.position.set(gx, gy, gz);
        dummy.rotation.set(0, Math.atan2(-gx, -gz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        corporateGlassRef.current.setMatrixAt(i, dummy.matrix);

        const mTheta = ((i + 0.5) / corporateBoxCount) * Math.PI * 2;
        const [mx, my, mz] = ovalPoint(boxR - 0.4, mTheta, boxY, venue);
        dummy.position.set(mx, my, mz);
        dummy.rotation.set(0, Math.atan2(-mx, -mz), 0);
        dummy.updateMatrix();
        corporateMullionRef.current.setMatrixAt(i, dummy.matrix);
      }
      corporateGlassRef.current.instanceMatrix.needsUpdate = true;
      corporateMullionRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Exterior Y-Columns (Zero Interior Columns)
    if (yColStemRef.current && yColArmLeftRef.current && yColArmRightRef.current) {
      const stemH = roofOuterHeightY * 0.65;
      for (let i = 0; i < roofPleatCount; i++) {
        const theta = (i / roofPleatCount) * Math.PI * 2;
        const [cx, , cz] = ovalPoint(roofOuterRadialOffset + 1.4, theta, 0, venue);
        const facingYaw = Math.atan2(-cx, -cz);

        dummy.position.set(cx, stemH * 0.46, cz);
        dummy.rotation.set(0, facingYaw, 0);
        dummy.scale.set(1, stemH / 34, 1);
        dummy.updateMatrix();
        yColStemRef.current.setMatrixAt(i, dummy.matrix);

        const tangentX = Math.cos(theta);
        const tangentZ = Math.sin(theta);

        dummy.position.set(cx + tangentX * 2.0, roofOuterHeightY * 0.82, cz + tangentZ * 2.0);
        dummy.rotation.set(0, facingYaw, -0.24);
        dummy.scale.set(1, roofOuterHeightY / 49.5, 1);
        dummy.updateMatrix();
        yColArmLeftRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(cx - tangentX * 2.0, roofOuterHeightY * 0.82, cz - tangentZ * 2.0);
        dummy.rotation.set(0, facingYaw, 0.24);
        dummy.updateMatrix();
        yColArmRightRef.current.setMatrixAt(i, dummy.matrix);
      }
      yColStemRef.current.instanceMatrix.needsUpdate = true;
      yColArmLeftRef.current.instanceMatrix.needsUpdate = true;
      yColArmRightRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Exterior Aluminum Facade Fins
    if (facadeFinRef.current) {
      const finCount = 84;
      for (let i = 0; i < finCount; i++) {
        const theta = (i / finCount) * Math.PI * 2;
        const wave = Math.sin(theta * 4) * 2.2;
        const [fx, , fz] = ovalPoint(roofOuterRadialOffset + 3.0, theta, 0, venue);
        dummy.position.set(fx, roofOuterHeightY * 0.48 + wave * 0.4, fz);
        dummy.rotation.set(0, Math.atan2(-fx, -fz), 0);
        dummy.scale.set(1, (roofOuterHeightY / 49.5) * (1 + Math.sin(theta * 4) * 0.14), 1);
        dummy.updateMatrix();
        facadeFinRef.current.setMatrixAt(i, dummy.matrix);
      }
      facadeFinRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Vomitory Entry Tunnels aligned to rear concourse aisles
    if (vomitoryRef.current && lowerVomitoryRef.current) {
      for (let i = 0; i < 16; i++) {
        const theta = ((i * 22.5) * Math.PI) / 180;
        const [vx, vy, vz] = ovalPoint(
          upperTier.radialEndMeters + 1.2,
          theta,
          upperTier.elevationEndMeters + 1.4,
          venue
        );
        dummy.position.set(vx, vy, vz);
        dummy.rotation.set(0, Math.atan2(-vx, -vz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vomitoryRef.current.setMatrixAt(i, dummy.matrix);

        const [lx, ly, lz] = ovalPoint(
          lowerTier.radialEndMeters + 1.4,
          theta,
          lowerTier.elevationEndMeters + 0.6,
          venue
        );
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, Math.atan2(-lx, -lz), 0);
        dummy.updateMatrix();
        lowerVomitoryRef.current.setMatrixAt(i, dummy.matrix);
      }
      vomitoryRef.current.instanceMatrix.needsUpdate = true;
      lowerVomitoryRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Perimeter Compression Truss Web Struts
    if (compRingStrutsRef.current) {
      for (let i = 0; i < 96; i++) {
        const theta = (i / 96) * Math.PI * 2;
        const [sx, , sz] = ovalPoint(roofOuterRadialOffset + 0.1, theta, 0, venue);
        dummy.position.set(sx, roofOuterHeightY - 0.3, sz);
        dummy.rotation.set(0, Math.atan2(-sx, -sz), i % 2 === 0 ? 0.42 : -0.42);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        compRingStrutsRef.current.setMatrixAt(i, dummy.matrix);
      }
      compRingStrutsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 6. Spoke-Wheel Radial Trusses & Ridge Cables
    if (roofRibRef.current && roofRidgeCableRef.current) {
      for (let i = 0; i < roofPleatCount; i++) {
        const vTheta = ((i + 0.5) / roofPleatCount) * Math.PI * 2;
        const pIn = new THREE.Vector3(...ovalPoint(roofInnerRadialOffset, vTheta, roofInnerHeightY - 0.5, venue));
        const pOut = new THREE.Vector3(...ovalPoint(roofOuterRadialOffset, vTheta, roofOuterHeightY - 1.4, venue));
        dummy.position.copy(pIn.clone().add(pOut).multiplyScalar(0.5));
        dummy.lookAt(pOut);
        dummy.scale.set(1, 1, pOut.distanceTo(pIn));
        dummy.updateMatrix();
        roofRibRef.current.setMatrixAt(i, dummy.matrix);

        const rTheta = (i / roofPleatCount) * Math.PI * 2;
        const rIn = new THREE.Vector3(...ovalPoint(roofInnerRadialOffset, rTheta, roofInnerHeightY + 0.45, venue));
        const rOut = new THREE.Vector3(...ovalPoint(roofOuterRadialOffset, rTheta, roofOuterHeightY + 1.3, venue));
        dummy.position.copy(rIn.clone().add(rOut).multiplyScalar(0.5));
        dummy.lookAt(rOut);
        dummy.scale.set(1, 1, rOut.distanceTo(rIn));
        dummy.updateMatrix();
        roofRidgeCableRef.current.setMatrixAt(i, dummy.matrix);
      }
      roofRibRef.current.instanceMatrix.needsUpdate = true;
      roofRidgeCableRef.current.instanceMatrix.needsUpdate = true;
    }

    // 7. Inner-Rim 360° Roof LED Floodlights (Narendra Modi Stadium)
    if (isRingFloodlights && ledPodRef.current && ledGlowRef.current) {
      for (let i = 0; i < 192; i++) {
        const theta = (i / 192) * Math.PI * 2;
        const [lx, ly, lz] = ovalPoint(roofInnerRadialOffset - 0.55, theta, roofInnerHeightY - 0.9, venue);
        dummy.position.set(lx, ly, lz);
        dummy.lookAt(0, 1.5, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ledPodRef.current.setMatrixAt(i, dummy.matrix);

        if (i % 2 === 0) {
          const [gx, gy, gz] = ovalPoint(roofInnerRadialOffset - 1.2, theta, roofInnerHeightY - 1.1, venue);
          dummy.position.set(gx, gy, gz);
          dummy.lookAt(0, 12, 0);
          dummy.updateMatrix();
          ledGlowRef.current.setMatrixAt(i / 2, dummy.matrix);
        }
      }
      ledPodRef.current.instanceMatrix.needsUpdate = true;
      ledGlowRef.current.instanceMatrix.needsUpdate = true;
    }

    // 8. Chinnaswamy Rooftop Solar Panel Arrays on East & West Roof Decks
    if (venue.hasSolarRoof && solarPanelRef.current) {
      let idx = 0;
      const rMid = (roofInnerRadialOffset + roofOuterRadialOffset) * 0.5;
      const yMid = (roofInnerHeightY + roofOuterHeightY) * 0.5 + 2.1;
      for (const sideBase of [62, 242]) {
        for (let i = 0; i < 16; i++) {
          const deg = sideBase + (i / 15) * 56;
          const theta = (deg * Math.PI) / 180;
          const [sx, sy, sz] = ovalPoint(rMid, theta, yMid, venue);
          dummy.position.set(sx, sy, sz);
          dummy.rotation.set(0, Math.atan2(-sx, -sz), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          solarPanelRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      solarPanelRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [venue, architecture, lowerTier, upperTier, isRingFloodlights]);

  const roofColor =
    venue.roofStyle === 'chinnaswamy-solar-truss' ||
    venue.roofStyle === 'eden-cantilever-cauldron'
      ? '#d8dee6'
      : '#F8FAFC';

  return (
    <group name="stadium-architecture" key={venue.venueId}>
      {/* Surrounding Ground Plane */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -architecture.podiumHeightMeters - 0.05, 0]}
        receiveShadow
      >
        <circleGeometry args={[620, 72]} />
        <meshStandardMaterial color={isNight ? '#080e1a' : '#263445'} roughness={0.96} />
      </mesh>

      {/* Elevated Podium & Concourse Plaza Ring */}
      <mesh geometry={podiumDeckGeom} castShadow receiveShadow>
        <meshStandardMaterial color="#364152" roughness={0.82} metalness={0.14} />
      </mesh>

      {/* Stepped Lower Bowl */}
      <mesh geometry={lowerBowlGeom} castShadow receiveShadow>
        <meshStandardMaterial
          map={lowerConcretePBR.map}
          bumpMap={lowerConcretePBR.bumpMap}
          bumpScale={0.14}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>

      {/* Mid-Tier Corporate Ring Overhang */}
      <mesh geometry={corporateOverhangGeom} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.62} metalness={0.28} />
      </mesh>

      {/* 360° Mid-Tier Digital LED Ribbon Fascia */}
      <mesh geometry={midTierLedGeom}>
        <meshStandardMaterial
          map={midLedTex}
          emissiveMap={midLedTex}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.35 : 0.45}
          toneMapped={!isNight}
          roughness={0.3}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 1.05m Tempered Glass Safety Balustrades */}
      {[lowerBalustradeGeom, clubBalustradeGeom, upperBalustradeGeom].map((geom, idx) => (
        <mesh key={idx} geometry={geom}>
          <meshPhysicalMaterial
            color="#d8f0ff"
            roughness={0.08}
            metalness={0.14}
            clearcoat={1.0}
            clearcoatRoughness={0.06}
            transparent
            opacity={0.34}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* Corporate Executive Boxes & Mullions */}
      <instancedMesh
        ref={corporateGlassRef}
        args={[undefined, undefined, architecture.corporateBoxCount]}
      >
        <boxGeometry args={[7.2, 3.3, 0.35]} />
        <meshPhysicalMaterial
          map={corporateInteriorTex}
          emissiveMap={corporateInteriorTex}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.18 : 0.25}
          roughness={0.1}
          metalness={0.55}
          clearcoat={1.0}
          clearcoatRoughness={0.08}
        />
      </instancedMesh>
      <instancedMesh
        ref={corporateMullionRef}
        args={[undefined, undefined, architecture.corporateBoxCount]}
      >
        <boxGeometry args={[0.45, 3.65, 0.72]} />
        <meshStandardMaterial color="#0f172a" roughness={0.42} metalness={0.72} />
      </instancedMesh>

      {/* North Main Pavilion & Broadcast Gallery (set behind Club Deck rows for zero seat clipping) */}
      <group
        position={[
          0,
          architecture.corporateRingBaseY + 4.4,
          -(venue.field.semiMajorZ + architecture.corporateRingRadialInner + 5.6),
        ]}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[36, 5.2, 4.0]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.62} />
        </mesh>
        <mesh position={[0, 2.85, 1.1]} castShadow>
          <boxGeometry args={[39, 0.55, 6.0]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.75} />
        </mesh>
        <mesh position={[0, 0.3, 2.05]}>
          <planeGeometry args={[32, 3.2]} />
          <meshPhysicalMaterial
            map={broadcastInteriorTex}
            emissiveMap={broadcastInteriorTex}
            emissive="#ffffff"
            emissiveIntensity={isNight ? 1.25 : 0.32}
            roughness={0.08}
            metalness={0.6}
            clearcoat={1}
          />
        </mesh>
        <mesh position={[0, -3.6, 3.8]}>
          <planeGeometry args={[20, 3.4]} />
          <meshStandardMaterial
            map={northSignTex}
            emissiveMap={northSignTex}
            emissive="#ffffff"
            emissiveIntensity={isNight ? 1.25 : 0.35}
          />
        </mesh>
      </group>

      {/* Eden Gardens Iconic Western B.C. Roy Club House (set cleanly behind Club Deck rows) */}
      {venue.clubHouseAngleDeg !== undefined && (
        <group
          position={[
            -(venue.field.semiMinorX + architecture.corporateRingRadialInner + 6.4),
            architecture.corporateRingBaseY + 5.0,
            0,
          ]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[42, 7.6, 5.5]} />
            <meshStandardMaterial color="#e7dfd0" roughness={0.65} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.4, 2.85]}>
            <planeGeometry args={[36, 4.4]} />
            <meshPhysicalMaterial
              map={broadcastInteriorTex}
              emissiveMap={broadcastInteriorTex}
              emissive="#ffffff"
              emissiveIntensity={isNight ? 1.1 : 0.25}
              roughness={0.12}
              clearcoat={0.9}
            />
          </mesh>
        </group>
      )}

      {/* South End Fascia Signage */}
      <group
        position={[
          0,
          architecture.corporateRingBaseY + 0.9,
          venue.field.semiMajorZ + architecture.corporateRingRadialInner - 0.1,
        ]}
        rotation={[0, Math.PI, 0]}
      >
        <mesh>
          <planeGeometry args={[18, 3.2]} />
          <meshStandardMaterial
            map={southSignTex}
            emissiveMap={southSignTex}
            emissive="#ffffff"
            emissiveIntensity={isNight ? 1.25 : 0.35}
          />
        </mesh>
      </group>

      {/* Stepped Upper Bowl */}
      <mesh geometry={upperBowlGeom} castShadow receiveShadow>
        <meshStandardMaterial
          map={upperConcretePBR.map}
          bumpMap={upperConcretePBR.bumpMap}
          bumpScale={0.14}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>

      {/* Recessed Vomitory Entry Tunnels */}
      <instancedMesh ref={vomitoryRef} args={[undefined, undefined, 16]}>
        <boxGeometry args={[3.4, 2.8, 1.4]} />
        <meshStandardMaterial
          color="#0a0f1c"
          emissive={isNight ? '#f59e0b' : '#334155'}
          emissiveIntensity={isNight ? 0.42 : 0.08}
          roughness={0.82}
        />
      </instancedMesh>
      <instancedMesh ref={lowerVomitoryRef} args={[undefined, undefined, 16]}>
        <boxGeometry args={[3.2, 2.2, 1.2]} />
        <meshStandardMaterial
          color="#0a0f1c"
          emissive={isNight ? '#f59e0b' : '#334155'}
          emissiveIntensity={isNight ? 0.35 : 0.06}
          roughness={0.82}
        />
      </instancedMesh>

      {/* Giant HD LED Scoreboards */}
      {venue.scoreboardAnglesDeg.map((deg) => (
        <GiantScoreboard
          key={deg}
          angleDeg={deg}
          venue={venue}
          texture={scoreboardTex}
          isNight={isNight}
        />
      ))}

      {/* Exterior Tubular Y-Columns */}
      <instancedMesh
        ref={yColStemRef}
        args={[undefined, undefined, architecture.roofPleatCount]}
        castShadow
      >
        <cylinderGeometry args={[0.72, 0.95, 34, 10]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.34} metalness={0.72} />
      </instancedMesh>
      <instancedMesh
        ref={yColArmLeftRef}
        args={[undefined, undefined, architecture.roofPleatCount]}
      >
        <cylinderGeometry args={[0.52, 0.65, 19.8, 10]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.34} metalness={0.72} />
      </instancedMesh>
      <instancedMesh
        ref={yColArmRightRef}
        args={[undefined, undefined, architecture.roofPleatCount]}
      >
        <cylinderGeometry args={[0.52, 0.65, 19.8, 10]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.34} metalness={0.72} />
      </instancedMesh>

      {/* Exterior Aluminum Facade Fins */}
      <instancedMesh ref={facadeFinRef} args={[undefined, undefined, 84]}>
        <boxGeometry args={[0.45, 28, 3.6]} />
        <meshStandardMaterial
          color="#cbd5e1"
          emissive={isNight ? '#1d4ed8' : '#000000'}
          emissiveIntensity={isNight ? 0.25 : 0}
          roughness={0.32}
          metalness={0.78}
        />
      </instancedMesh>

      {/* Two-Chord Perimeter Compression Truss Ring */}
      <mesh geometry={outerCompRingUpperGeom} castShadow>
        <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.75} />
      </mesh>
      <mesh geometry={outerCompRingLowerGeom}>
        <meshStandardMaterial color="#94a3b8" roughness={0.4} metalness={0.75} />
      </mesh>
      <instancedMesh ref={compRingStrutsRef} args={[undefined, undefined, 96]}>
        <cylinderGeometry args={[0.24, 0.24, 3.8, 6]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.38} metalness={0.78} />
      </instancedMesh>

      {/* Radial Trusses & Tension Cables */}
      <instancedMesh
        ref={roofRibRef}
        args={[undefined, undefined, architecture.roofPleatCount]}
      >
        <boxGeometry args={[0.42, 0.72, 1]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.38} metalness={0.75} />
      </instancedMesh>
      <instancedMesh
        ref={roofRidgeCableRef}
        args={[undefined, undefined, architecture.roofPleatCount]}
      >
        <boxGeometry args={[0.24, 0.24, 1]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} metalness={0.82} />
      </instancedMesh>

      {/* Signature Venue Roof Canopy */}
      <mesh geometry={roofCanopyGeom} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={ptfePBR.map}
          bumpMap={ptfePBR.bumpMap}
          bumpScale={0.08}
          color={roofColor}
          sheen={0.6}
          sheenRoughness={0.45}
          sheenColor="#fffbeb"
          emissive={isNight ? '#e0f2fe' : '#fff8eb'}
          emissiveIntensity={isNight ? 0.16 : 0.08}
          roughness={0.35}
          metalness={venue.roofStyle === 'ptfe-pleated-ring' ? 0.04 : 0.18}
          transparent
          opacity={0.93}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Chinnaswamy Rooftop Photovoltaic Solar Panel Arrays */}
      {venue.hasSolarRoof && (
        <instancedMesh ref={solarPanelRef} args={[undefined, undefined, 32]}>
          <boxGeometry args={[6.5, 0.25, 11.5]} />
          <meshPhysicalMaterial
            color="#0f2544"
            roughness={0.14}
            metalness={0.72}
            clearcoat={0.9}
          />
        </instancedMesh>
      )}

      {/* Inner Tension Ring */}
      <mesh geometry={innerTensionRingGeom} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.75} />
      </mesh>

      {/* Floodlighting System: 360° Roof-Ring LEDs (Motera) OR 4 Tall Corner Floodlight Towers */}
      {isRingFloodlights ? (
        <>
          <instancedMesh ref={ledPodRef} args={[undefined, undefined, 192]}>
            <boxGeometry args={[1.95, 0.85, 0.45]} />
            <meshStandardMaterial
              color={isNight ? '#ffffff' : '#cbd5e1'}
              emissive={isNight ? '#f0f9ff' : '#94a3b8'}
              emissiveIntensity={isNight ? 4.2 : 0.2}
              roughness={0.18}
              metalness={0.5}
              toneMapped={!isNight}
            />
          </instancedMesh>
          {isNight && (
            <instancedMesh ref={ledGlowRef} args={[undefined, undefined, 96]}>
              <planeGeometry args={[11, 11]} />
              <meshBasicMaterial
                map={floodGlowTex}
                color="#e0f2fe"
                transparent
                opacity={0.34}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </instancedMesh>
          )}
        </>
      ) : (
        <FourCornerFloodlightTowers venue={venue} isNight={isNight} />
      )}
    </group>
  );
}
