import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ovalPoint, tierHeightMod } from '../../data/stadiums/seatGenerator';
import { createPavedFootpathPBR, type SurfacePBR } from '../../utils/pbrTextures';
import type { TimeOfDay, VenueConfig } from '../../types/venue';

// Module-level cached granite/precast concourse paver PBR
let sharedPavedPBR: SurfacePBR | null = null;
function getPavedFootpathPBR(): SurfacePBR {
  if (!sharedPavedPBR) {
    sharedPavedPBR = createPavedFootpathPBR();
  }
  return sharedPavedPBR;
}
const PAVED_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);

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
  return new THREE.TubeGeometry(curve, segments, 0.048, 8, true);
}

/**
 * Builds a flat paved 360° oval footpath ring at a given radial range and elevation.
 */
function buildOvalWalkwayRingGeometry(
  rInner: number,
  rOuter: number,
  y: number,
  venue: VenueConfig,
  segments = 160
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const [xIn, , zIn] = ovalPoint(rInner, theta, y, venue);
    const [xOut, , zOut] = ovalPoint(rOuter, theta, y, venue);

    positions.push(xIn, y, zIn);
    uvs.push(u * 48, 0);
    positions.push(xOut, y, zOut);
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
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#10b981';
  ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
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
  const upperTier = tiers.find((t) => t.id === 'upper')!;

  // Refs for high-efficiency InstancedMeshes
  const lowerStairStepsRef = useRef<THREE.InstancedMesh>(null);
  const upperStairStepsRef = useRef<THREE.InstancedMesh>(null);
  const stairStepLightsRef = useRef<THREE.InstancedMesh>(null);
  const handrailsRef = useRef<THREE.InstancedMesh>(null);
  const soffitBeamsRef = useRef<THREE.InstancedMesh>(null);
  const soffitLightsRef = useRef<THREE.InstancedMesh>(null);
  const parapetPostsRef = useRef<THREE.InstancedMesh>(null);
  const groundLampsRef = useRef<THREE.InstancedMesh>(null);
  const groundLampBulbsRef = useRef<THREE.InstancedMesh>(null);
  const vomitoryFramesRef = useRef<THREE.InstancedMesh>(null);
  const vomitoryThroatsRef = useRef<THREE.InstancedMesh>(null);

  const pavedPBR = useMemo(() => getPavedFootpathPBR(), []);

  // Cycle 5: 360° Brushed Stainless-Steel Balustrade Top Cap Handrails
  const balustradeCapGeoms = useMemo(
    () => [
      buildBalustradeCapTubeGeometry(1.55, lowerTier.elevationStartMeters + 0.9, venue, 'lower'),
      buildBalustradeCapTubeGeometry(
        architecture.corporateRingRadialInner - 0.5,
        architecture.corporateRingBaseY + 0.75,
        venue,
        'club'
      ),
      buildBalustradeCapTubeGeometry(
        upperTier.radialStartMeters - 0.7,
        upperTier.elevationStartMeters + 0.75,
        venue,
        'upper'
      ),
    ],
    [venue, lowerTier, upperTier, architecture]
  );

  // 1. All 360° Circumferential Footpaths & Concourse Walkways
  const fieldServiceWalkwayGeom = useMemo(
    () => buildOvalWalkwayRingGeometry(0.1, 2.5, 0.08, venue, 160),
    [venue]
  );
  const lowerFrontFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        1.5,
        lowerTier.radialStartMeters - 0.1,
        lowerTier.elevationStartMeters - 0.3,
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
        lowerTier.elevationEndMeters + 0.35,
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
        architecture.corporateRingBaseY + 0.55,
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
        upperTier.elevationStartMeters - 0.4,
        venue,
        160
      ),
    [upperTier, venue]
  );
  const upperRearFootpathGeom = useMemo(
    () =>
      buildOvalWalkwayRingGeometry(
        upperTier.radialEndMeters + 0.4,
        upperTier.radialEndMeters + 2.6,
        upperTier.elevationEndMeters + 0.45,
        venue,
        160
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

  // Radial Staircase Aisles strictly along stand boundaries (never cutting through middle of seats)
  const aisleAnglesDeg = useMemo(() => {
    const angles: number[] = [];
    for (const stand of stands) {
      angles.push(stand.angleStartDeg);
    }
    return angles;
  }, [stands]);

  const lowerStepCount = aisleAnglesDeg.length * 22; // 352 individual concrete steps
  const upperStepCount = aisleAnglesDeg.length * 24; // 384 individual concrete steps
  const totalStepLightCount = aisleAnglesDeg.length * 22; // 352 glowing step-nosing strips
  const handrailCount = aisleAnglesDeg.length * 2; // 32 brushed-steel center handrails

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const lowerTier = tiers.find((t) => t.id === 'lower')!;
    const upperTier = tiers.find((t) => t.id === 'upper')!;

    // 1. Lower Bowl Radial 3D Staircases (22 crisp steps per aisle across all 16 aisles)
    if (lowerStairStepsRef.current) {
      let idx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        for (let s = 0; s < 22; s++) {
          const t = s / 21;
          const r =
            lowerTier.radialStartMeters -
            0.2 +
            t * (lowerTier.radialEndMeters - lowerTier.radialStartMeters + 0.4);
          const y =
            lowerTier.elevationStartMeters -
            0.25 +
            t * (lowerTier.elevationEndMeters - lowerTier.elevationStartMeters + 0.35);
          const [x, py, z] = ovalPoint(r, theta, y, venue);
          dummy.position.set(x, py, z);
          dummy.rotation.set(0, Math.atan2(-x, -z), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lowerStairStepsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      lowerStairStepsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Upper Bowl Radial 3D Staircases (24 crisp steps per aisle across all 16 aisles)
    if (upperStairStepsRef.current) {
      let idx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        for (let s = 0; s < 24; s++) {
          const t = s / 23;
          const r =
            upperTier.radialStartMeters -
            0.3 +
            t * (upperTier.radialEndMeters - upperTier.radialStartMeters + 0.6);
          const y =
            upperTier.elevationStartMeters -
            0.3 +
            t * (upperTier.elevationEndMeters - upperTier.elevationStartMeters + 0.45);
          const [x, py, z] = ovalPoint(r, theta, y, venue);
          dummy.position.set(x, py, z);
          dummy.rotation.set(0, Math.atan2(-x, -z), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          upperStairStepsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      upperStairStepsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Illuminated Recessed LED Stair-Nosing Strips along every stand's footpaths
    if (stairStepLightsRef.current) {
      let idx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        // 11 lights on lower aisle + 11 on upper aisle
        for (let s = 0; s < 11; s++) {
          const t = s / 10;
          const rL =
            lowerTier.radialStartMeters +
            t * (lowerTier.radialEndMeters - lowerTier.radialStartMeters);
          const yL =
            lowerTier.elevationStartMeters +
            t * (lowerTier.elevationEndMeters - lowerTier.elevationStartMeters) +
            0.05;
          const [xl, yl, zl] = ovalPoint(rL, theta, yL, venue);
          dummy.position.set(xl, yl, zl);
          dummy.rotation.set(0, Math.atan2(-xl, -zl), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          stairStepLightsRef.current.setMatrixAt(idx++, dummy.matrix);

          const rU =
            upperTier.radialStartMeters +
            t * (upperTier.radialEndMeters - upperTier.radialStartMeters);
          const yU =
            upperTier.elevationStartMeters +
            t * (upperTier.elevationEndMeters - upperTier.elevationStartMeters) +
            0.08;
          const [xu, yu, zu] = ovalPoint(rU, theta, yU, venue);
          dummy.position.set(xu, yu, zu);
          dummy.rotation.set(0, Math.atan2(-xu, -zu), 0);
          dummy.updateMatrix();
          stairStepLightsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      stairStepLightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Stainless-Steel Center Staircase Handrails (Lower + Upper Bowls)
    if (handrailsRef.current) {
      let idx = 0;
      for (const deg of aisleAnglesDeg) {
        const theta = (deg * Math.PI) / 180;
        for (const tier of [lowerTier, upperTier]) {
          const p0 = new THREE.Vector3(
            ...ovalPoint(tier.radialStartMeters, theta, tier.elevationStartMeters + 0.95, venue)
          );
          const p1 = new THREE.Vector3(
            ...ovalPoint(tier.radialEndMeters, theta, tier.elevationEndMeters + 0.95, venue)
          );
          const mid = p0.clone().add(p1).multiplyScalar(0.5);
          dummy.position.copy(mid);
          dummy.lookAt(p1);
          dummy.scale.set(1, 1, p1.distanceTo(p0));
          dummy.updateMatrix();
          handrailsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      handrailsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Corporate Overhang Structural Soffit Beams & Warm Recessed Downlights (visible from Lower Bowl back rows!)
    if (soffitBeamsRef.current && soffitLightsRef.current) {
      const beamCount = 48;
      for (let i = 0; i < beamCount; i++) {
        const theta = (i / beamCount) * Math.PI * 2;
        const pIn = new THREE.Vector3(
          ...ovalPoint(architecture.corporateRingRadialInner - 0.2, theta, architecture.corporateRingBaseY - 0.45, venue)
        );
        const pOut = new THREE.Vector3(
          ...ovalPoint(architecture.corporateRingRadialOuter - 1.5, theta, architecture.corporateRingBaseY - 0.2, venue)
        );
        const mid = pIn.clone().add(pOut).multiplyScalar(0.5);
        dummy.position.copy(mid);
        dummy.lookAt(pOut);
        dummy.scale.set(1, 1, pOut.distanceTo(pIn));
        dummy.updateMatrix();
        soffitBeamsRef.current.setMatrixAt(i, dummy.matrix);

        // Recessed ceiling downlight centered between beams over the Lower Bowl rear footpath
        const lTheta = ((i + 0.5) / beamCount) * Math.PI * 2;
        const [lx, ly, lz] = ovalPoint(
          architecture.corporateRingRadialInner + 3.0,
          lTheta,
          architecture.corporateRingBaseY - 0.32,
          venue
        );
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        soffitLightsRef.current.setMatrixAt(i, dummy.matrix);
      }
      soffitBeamsRef.current.instanceMatrix.needsUpdate = true;
      soffitLightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 6. Stainless-Steel Front Parapet Stanchion Posts (Lower, Club, Upper front walkways)
    if (parapetPostsRef.current) {
      let idx = 0;
      const ringSpecs: [number, number][] = [
        [1.55, lowerTier.elevationStartMeters + 0.2],
        [architecture.corporateRingRadialInner - 0.25, architecture.corporateRingBaseY + 1.0],
        [upperTier.radialStartMeters - 0.8, upperTier.elevationStartMeters + 0.1],
        [upperTier.radialEndMeters + 2.2, upperTier.elevationEndMeters + 0.95],
      ];
      for (const [r, y] of ringSpecs) {
        for (let i = 0; i < 48; i++) {
          const theta = (i / 48) * Math.PI * 2;
          const [px, py, pz] = ovalPoint(r, theta, y, venue);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          parapetPostsRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      parapetPostsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 7. Ground-Level Approach Sidewalk Streetlamps around outer perimeter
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

    // Cycle 5: Recessed Architectural Vomitory Entry Tunnels strictly along stand boundary aisles
    if (vomitoryFramesRef.current && vomitoryThroatsRef.current) {
      let vIdx = 0;
      for (const deg of aisleAnglesDeg) {
        const th = (deg * Math.PI) / 180;
        for (const [tierCfg, tRow] of [
          [lowerTier, 0.48],
          [upperTier, 0.45],
        ] as const) {
          const rOff =
            tierCfg.radialStartMeters +
            tRow * (tierCfg.radialEndMeters - tierCfg.radialStartMeters);
          const baseElev =
            tierCfg.elevationStartMeters +
            tRow * (tierCfg.elevationEndMeters - tierCfg.elevationStartMeters);
          const yElev = baseElev + tierHeightMod(venue, th, tRow, tierCfg.id);
          const [vx, vy, vz] = ovalPoint(rOff, th, yElev, venue);
          const yaw = Math.atan2(-vx, -vz);

          // Recessed concrete portal hood tucked into aisle slope
          dummy.position.set(vx, vy + 0.42, vz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          vomitoryFramesRef.current.setMatrixAt(vIdx, dummy.matrix);

          // Deep matte-black concourse tunnel throat slightly forward facing the pitch
          dummy.position.set(
            vx + Math.sin(yaw) * 0.08,
            vy + 0.34,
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
  }, [aisleAnglesDeg, tiers, venue, architecture, lowerTier, upperTier]);

  // 8 Grand Exterior Pedestrian Entry Ramps & Gate Arches (one per stand connecting 12m podium to ground footpath)
  const gateRamps = useMemo(() => {
    return stands.map((stand, i) => ({
      stand,
      gateNum: i + 1,
      angleRad: (stand.centerAngleDeg * Math.PI) / 180,
      signTex: createGateSignTexture(i + 1, stand.shortName),
    }));
  }, [stands]);

  // Clean GPU geometry & gate texture disposal on venue switch / unmount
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
      {/* 360° Field-Side Service Footpath & Drainage Apron */}
      <mesh geometry={fieldServiceWalkwayGeom} receiveShadow>
        <meshStandardMaterial color="#1f2937" roughness={0.9} />
      </mesh>

      {/* 360° Lower Bowl Front Walkway, Rear Concourse, Club Promenade, Upper Front & Rear Footpaths */}
      {[
        lowerFrontFootpathGeom,
        lowerBackConcourseGeom,
        clubPromenadeFootpathGeom,
        upperFrontFootpathGeom,
        upperRearFootpathGeom,
        podiumPromenadeGeom,
        groundOuterSidewalkGeom,
      ].map((geom, idx) => (
        <mesh key={idx} geometry={geom} receiveShadow>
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
      ))}

      {/* Ground-Level Perimeter Approach Roadway */}
      <mesh geometry={groundApproachRoadGeom} receiveShadow>
        <meshStandardMaterial color="#1e2430" roughness={0.92} />
      </mesh>

      {/* Sight-Screen Rear Technical & Broadcast Camera Decks (North & South Dead Zones) */}
      {[-1, 1].map((dir) => (
        <mesh
          key={dir}
          position={[0, 3.6, dir * (venue.field.semiMajorZ + 8.0)]}
          receiveShadow
        >
          <boxGeometry args={[16, 0.5, 9.0]} />
          <meshStandardMaterial color="#1e293b" roughness={0.82} metalness={0.2} />
        </mesh>
      ))}

      {/* 3D Radial Concrete Staircases — Lower Bowl (1.2m crisp aisles, 352 steps) */}
      <instancedMesh
        ref={lowerStairStepsRef}
        args={[undefined, undefined, lowerStepCount]}
        receiveShadow
      >
        <boxGeometry args={[1.28, 0.42, 1.15]} />
        <meshStandardMaterial color="#64748b" roughness={0.84} metalness={0.08} />
      </instancedMesh>

      {/* 3D Radial Concrete Staircases — Upper Bowl (1.2m crisp aisles, 384 steps) */}
      <instancedMesh
        ref={upperStairStepsRef}
        args={[undefined, undefined, upperStepCount]}
        receiveShadow
      >
        <boxGeometry args={[1.32, 0.65, 1.2]} />
        <meshStandardMaterial color="#64748b" roughness={0.84} metalness={0.08} />
      </instancedMesh>

      {/* Anti-Slip Yellow/White LED Stair-Nosing Strips on Every Footpath */}
      <instancedMesh
        ref={stairStepLightsRef}
        args={[undefined, undefined, totalStepLightCount]}
      >
        <boxGeometry args={[1.2, 0.07, 0.12]} />
        <meshStandardMaterial
          color="#fef08a"
          emissive={isNight ? '#fbbf24' : '#ca8a04'}
          emissiveIntensity={isNight ? 1.45 : 0.18}
          toneMapped={!isNight}
        />
      </instancedMesh>

      {/* Stainless-steel aisle handrails kept recessed so they never slice across Seat POV */}
      <instancedMesh
        ref={handrailsRef}
        args={[undefined, undefined, handrailCount]}
        visible={false}
      >
        <boxGeometry args={[0.09, 0.09, 1]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.85} />
      </instancedMesh>

      {/* Corporate Deck Overhang Radial Soffit Beams */}
      <instancedMesh ref={soffitBeamsRef} args={[undefined, undefined, 48]}>
        <boxGeometry args={[0.45, 0.45, 1]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} metalness={0.35} />
      </instancedMesh>

      {/* Warm Recessed Soffit Downlights Illuminating Lower Bowl Back-Row Footpaths */}
      <instancedMesh ref={soffitLightsRef} args={[undefined, undefined, 48]}>
        <cylinderGeometry args={[0.42, 0.42, 0.12, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fde68a"
          emissiveIntensity={isNight ? 2.2 : 0.35}
          toneMapped={!isNight}
        />
      </instancedMesh>

      {/* Brushed-Steel Balustrade Stanchion Posts around All 4 Tier Walkways */}
      <instancedMesh ref={parapetPostsRef} args={[undefined, undefined, 192]}>
        <cylinderGeometry args={[0.06, 0.06, 1.05, 6]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.85} />
      </instancedMesh>

      {/* Cycle 5: 360° Brushed Stainless-Steel Balustrade Top Cap Handrails */}
      {balustradeCapGeoms.map((geom, idx) => (
        <mesh key={`cap-${idx}`} geometry={geom}>
          <meshStandardMaterial color="#dbe4ee" roughness={0.22} metalness={0.9} />
        </mesh>
      ))}

      {/* Cycle 5: Recessed Architectural Vomitory Entry Tunnels on Radial Aisles */}
      <instancedMesh
        ref={vomitoryFramesRef}
        args={[undefined, undefined, aisleAnglesDeg.length * 2]}
        receiveShadow
      >
        <boxGeometry args={[1.55, 1.45, 1.65]} />
        <meshStandardMaterial color="#64748b" roughness={0.82} metalness={0.12} />
      </instancedMesh>
      <instancedMesh
        ref={vomitoryThroatsRef}
        args={[undefined, undefined, aisleAnglesDeg.length * 2]}
      >
        <boxGeometry args={[1.18, 1.18, 1.72]} />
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
        const slopeAngle = Math.atan2(pTop.y - pBot.y, Math.hypot(pBot.x - pTop.x, pBot.z - pTop.z));
        const [gx, , gz] = ovalPoint(architecture.roofOuterRadialOffset + 21.5, angleRad, 0, venue);

        return (
          <group key={stand.id}>
            {/* Sloped Pedestrian Ramp Deck */}
            <group position={[mid.x, mid.y, mid.z]} rotation={[0, rotY, 0]}>
              <mesh rotation={[slopeAngle, 0, 0]} receiveShadow castShadow>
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
              {/* Ramp Safety Side Walls */}
              {[-6.1, 6.1].map((sideX, sIdx) => (
                <mesh
                  key={sIdx}
                  position={[sideX, 0.75, 0]}
                  rotation={[slopeAngle, 0, 0]}
                >
                  <boxGeometry args={[0.35, 1.15, rampLen]} />
                  <meshStandardMaterial color="#94a3b8" roughness={0.45} metalness={0.55} />
                </mesh>
              ))}
            </group>

            {/* Illuminated Gate Portal Arch on the 12m Podium Promenade */}
            <group position={[gx, 4.4, gz]} rotation={[0, rotY, 0]}>
              <mesh position={[-6.4, -0.4, 0]}>
                <boxGeometry args={[0.85, 6.8, 0.95]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[6.4, -0.4, 0]}>
                <boxGeometry args={[0.85, 6.8, 0.95]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[0, 3.1, 0]}>
                <boxGeometry args={[13.8, 1.9, 1.1]} />
                <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.6} />
              </mesh>
              {/* Front & Back Illuminated Gate Sign */}
              <mesh position={[0, 3.1, 0.58]}>
                <planeGeometry args={[12.4, 1.6]} />
                <meshStandardMaterial
                  map={signTex}
                  emissiveMap={signTex}
                  emissive="#ffffff"
                  emissiveIntensity={isNight ? 1.3 : 0.35}
                  toneMapped={!isNight}
                />
              </mesh>
              <mesh position={[0, 3.1, -0.58]} rotation={[0, Math.PI, 0]}>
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
      <instancedMesh ref={groundLampsRef} args={[undefined, undefined, 40]}>
        <cylinderGeometry args={[0.14, 0.2, 7.6, 6]} />
        <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.7} />
      </instancedMesh>
      <instancedMesh ref={groundLampBulbsRef} args={[undefined, undefined, 40]}>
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
