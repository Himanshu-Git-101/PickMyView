import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createCorporateInteriorTexture,
  createLedRibbonTexture,
  createRoofCanopyPBR,
  createScoreboardTexture,
  createStructuralSteelPBR,
  createVenueArchitecturePBR,
} from '../../utils/pbrTextures';
import {
  applyArchitecturalConcreteShader,
  applyTranslucentRoofShader,
} from '../../utils/stadiumShaders';
import { ovalPoint, tierHeightMod } from '../../data/stadiums/seatGenerator';
import type {
  CameraStage,
  IplMatchFixture,
  StandConfig,
  TierConfig,
  TimeOfDay,
  VenueConfig,
} from '../../types/venue';

interface ProceduralStadiumBowlProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  cameraStage?: CameraStage;
  focusedStand?: StandConfig | null;
  activeMatch?: IplMatchFixture | null;
  onOccludePointer?: () => void;
}

export function roofHeightModAtV(venue: VenueConfig, theta: number, v: number): number {
  switch (venue.roofStyle) {
    case 'ptfe-pleated-ring':
      return Math.sin(v * Math.PI) * 1.6;
    case 'wankhede-cantilever':
      return Math.sin(v * Math.PI) * 1.1 + Math.cos(2.0 * theta) * 2.1;
    case 'chinnaswamy-solar-truss':
      return Math.sin(v * Math.PI) * 0.9;
    case 'eden-cantilever-cauldron':
      return Math.sin(v * Math.PI) * 1.25;
    case 'chepauk-hopkins-arch': {
      const westDip = Math.max(0.0, -Math.sin(theta)) * 2.8;
      const archWave = Math.abs(Math.sin(theta * 5.0)) * (2.8 * Math.sin(v * Math.PI * 0.9) + 1.0);
      return Math.sin(v * Math.PI) * 2.0 + archWave - westDip;
    }
    case 'rajiv-gandhi-wing-canopy':
      return Math.sin(v * Math.PI) * 2.2 + Math.abs(Math.sin(theta * 6.0)) * 1.6;
    case 'ekana-bowl-canopy':
      return Math.sin(v * Math.PI) * 1.45 + Math.cos(2.0 * theta) * 1.1;
    case 'mullanpur-modern-truss':
      return Math.sin(v * Math.PI) * 1.15 + Math.abs(Math.sin(theta * 18.0)) * 0.45;
    case 'barsapara-curved-truss':
      return Math.sin(v * Math.PI) * 1.35 + Math.sin(theta * 4.0) * 1.15;
    case 'arun-jaitley-cantilever':
    case 'sawai-mansingh-open':
    case 'aca-vdca-coastal-open':
      return Math.sin(v * Math.PI) * 1.1;
    case 'hpca-himachali-pagoda':
    default:
      return Math.sin(v * Math.PI) * 1.0;
  }
}

function buildOvalLoftGeometry(
  venue: VenueConfig,
  profile: [number, number][],
  segments: number,
  uRepeat: number,
  heightFn?: (theta: number, v: number) => number
): THREE.BufferGeometry {
  const plen = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const th = i === segments ? 0 : u * Math.PI * 2;
    for (let j = 0; j < plen; j++) {
      const [r, y] = profile[j];
      const v = j / Math.max(1, plen - 1);
      const dy = heightFn ? heightFn(th, v) : 0;
      const [px, py, pz] = ovalPoint(r, th, y + dy, venue);
      positions.push(px, py, pz);
      uvs.push(u * uRepeat, v);
    }
  }
  for (let i = 0; i < segments; i++) {
    const rowA = i * plen;
    const rowB = (i + 1) * plen;
    for (let j = 0; j < plen - 1; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildRiserBowlGeometry(
  venue: VenueConfig,
  tier: TierConfig,
  baseY: number,
  segments = 96
): THREE.BufferGeometry {
  const dr = (tier.radialEndMeters - tier.radialStartMeters) / Math.max(1, tier.rows - 1);
  const dy = (tier.elevationEndMeters - tier.elevationStartMeters) / Math.max(1, tier.rows - 1);
  const profile: [number, number, number][] = [
    [tier.radialStartMeters - 1.1, baseY, 0],
    [tier.radialStartMeters - 1.1, tier.elevationStartMeters - 0.15, 0],
  ];
  for (let s = 0; s < tier.rows; s++) {
    const sr = tier.radialStartMeters + s * dr - dr * 0.45;
    const sy = tier.elevationStartMeters + s * dy;
    const tStep = s / Math.max(1, tier.rows - 1);
    profile.push([sr, sy - 0.08, tStep], [sr + 0.08, sy, tStep], [sr + dr * 0.92, sy, tStep]);
  }
  profile.push(
    [tier.radialEndMeters + 1.8, tier.elevationEndMeters + 0.3, 1],
    [tier.radialEndMeters + 1.8, baseY, 1]
  );

  const plen = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const th = i === segments ? 0 : u * Math.PI * 2;
    for (let j = 0; j < plen; j++) {
      const [r, y, tR] = profile[j];
      const v = j / Math.max(1, plen - 1);
      const dyMod = tierHeightMod(venue, th, tR, tier.id);
      const [px, py, pz] = ovalPoint(r, th, y + dyMod, venue);
      positions.push(px, py, pz);
      uvs.push(u * 20, v);
    }
  }
  for (let i = 0; i < segments; i++) {
    const rowA = i * plen;
    const rowB = (i + 1) * plen;
    for (let j = 0; j < plen - 1; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Full runtime parametric 3D stadium shell sharing 100% of PickMyView's PBR textures,
 * GLSL concrete/overhang/aerial shaders, PTFE subsurface roof shader, warm 3000K corporate
 * suites, crystal-clear glass balustrades, LED ribbons, scoreboards & floodlights.
 * Used automatically whenever a new stadium is created from photos/videos without a pre-baked .glb.
 */
export function ProceduralStadiumBowl({
  venue,
  timeOfDay,
  cameraStage = 'overview',
  focusedStand = null,
  activeMatch = null,
  onOccludePointer,
}: ProceduralStadiumBowlProps) {
  const isNight = timeOfDay === 'night';
  const isTowerVenue = venue.floodlightStyle === 'four-corner-towers';
  const isMetalRoof =
    venue.roofStyle === 'chinnaswamy-solar-truss' ||
    venue.roofStyle === 'eden-cantilever-cauldron';

  const columnsRef = useRef<THREE.InstancedMesh>(null);
  const roofRingLedsRef = useRef<THREE.InstancedMesh>(null);

  const lowerTier = venue.tiers.find((t) => t.id === 'lower') ?? venue.tiers[0];
  const upperTier = venue.tiers[venue.tiers.length - 1];
  const { architecture } = venue;

  const venuePBR = useMemo(() => createVenueArchitecturePBR(venue), [venue]);
  const roofPBR = useMemo(() => createRoofCanopyPBR(isMetalRoof), [isMetalRoof]);
  const steelPBR = useMemo(() => createStructuralSteelPBR(), []);
  const corpTex = useMemo(() => createCorporateInteriorTexture(), []);
  const midLedTex = useMemo(
    () => createLedRibbonTexture('midtier', venue, activeMatch),
    [venue, activeMatch]
  );
  const scoreboardTex = useMemo(
    () => createScoreboardTexture(venue, activeMatch),
    [venue, activeMatch]
  );

  useFrame((_, rawDelta) => {
    midLedTex.offset.x = (midLedTex.offset.x + Math.min(rawDelta, 0.05) * 0.022) % 1;
  });

  const geoms = useMemo(() => {
    const corpR0 = architecture.corporateRingRadialInner;
    const corpY0 = architecture.corporateRingBaseY;
    const corpY1 = architecture.corporateRingTopY;
    const rr0 = architecture.roofInnerRadialOffset;
    const rr1 = architecture.roofOuterRadialOffset;
    const ry0 = architecture.roofInnerHeightY;
    const ry1 = architecture.roofOuterHeightY;

    const roofProfile: [number, number][] = Array.from({ length: 6 }, (_, i) => {
      const t = i / 5;
      return [rr0 + t * (rr1 - rr0), ry0 + t * (ry1 - ry0)];
    });

    return {
      lowerBowl: buildRiserBowlGeometry(venue, lowerTier, 0, 96),
      upperBowl: buildRiserBowlGeometry(venue, upperTier, corpY1 - 0.8, 96),
      corpRing: buildOvalLoftGeometry(
        venue,
        [
          [corpR0 - 0.6, corpY0 - 1.0],
          [corpR0 - 0.6, corpY0 - 0.2],
          [corpR0 + 3.0, corpY0 + 1.2],
          [corpR0 + 7.2, corpY0 + 1.2],
          [corpR0 + 7.2, corpY1],
          [corpR0 + 2.6, corpY1],
        ],
        96,
        16
      ),
      corpGlass: buildOvalLoftGeometry(
        venue,
        [
          [corpR0 + 3.1, corpY0 + 1.2],
          [corpR0 + 3.1, corpY1 - 0.2],
        ],
        96,
        1
      ),
      facadeSkirt: buildOvalLoftGeometry(
        venue,
        [
          [upperTier.radialEndMeters + 0.8, -architecture.podiumHeightMeters],
          [upperTier.radialEndMeters + 0.8, upperTier.elevationEndMeters + 0.55],
        ],
        96,
        8,
        (th, v) => {
          if (v < 0.5) return 0;
          const crestMod = tierHeightMod(venue, th, 1.0, 'upper');
          if (architecture.hasFullRoofRing !== false) {
            return Math.max(crestMod, ry1 - 1.0 - (upperTier.elevationEndMeters + 0.55));
          }
          const deg = (((th * 180) / Math.PI) % 360 + 360) % 360;
          const covered = (architecture.coveredAngleRangesDeg ?? []).some(([s, e]) => {
            const sn = ((s % 360) + 360) % 360;
            const en = ((e % 360) + 360) % 360;
            return sn <= en ? deg >= sn && deg <= en : deg >= sn || deg <= en;
          });
          return covered
            ? Math.max(crestMod, ry1 - 1.0 - (upperTier.elevationEndMeters + 0.55))
            : crestMod;
        }
      ),
      roof: buildOvalLoftGeometry(venue, roofProfile, 128, 36, (th, v) =>
        roofHeightModAtV(venue, th, v)
      ),
      balLower: buildOvalLoftGeometry(
        venue,
        [
          [1.55, lowerTier.elevationStartMeters - 0.15],
          [1.55, lowerTier.elevationStartMeters + 0.9],
        ],
        96,
        1
      ),
      balClub: buildOvalLoftGeometry(
        venue,
        [
          [corpR0 - 0.5, corpY0 - 0.3],
          [corpR0 - 0.5, corpY0 + 0.75],
        ],
        96,
        1
      ),
      balUpper: buildOvalLoftGeometry(
        venue,
        [
          [upperTier.radialStartMeters - 0.7, upperTier.elevationStartMeters - 0.3],
          [upperTier.radialStartMeters - 0.7, upperTier.elevationStartMeters + 0.75],
        ],
        96,
        1,
        (th) => tierHeightMod(venue, th, 0, 'upper')
      ),
      midLed: buildOvalLoftGeometry(
        venue,
        [
          [corpR0 - 0.55, corpY0 - 0.85],
          [corpR0 - 0.55, corpY0 - 0.07],
        ],
        112,
        1
      ),
    };
  }, [venue, lowerTier, upperTier, architecture]);

  const mats = useMemo(() => {
    const floorMat = new THREE.MeshStandardMaterial({
      map: venuePBR.floor.map,
      roughnessMap: venuePBR.floor.roughnessMap,
      normalMap: venuePBR.floor.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      aoMap: venuePBR.floor.aoMap,
      aoMapIntensity: 0.72,
      roughness: 0.88,
      metalness: 0.03,
      color: '#eef2f6',
      side: THREE.DoubleSide,
    });
    const floorShader = applyArchitecturalConcreteShader(floorMat, 'floor', venue);

    const wallMat = new THREE.MeshStandardMaterial({
      map: venuePBR.wall.map,
      roughnessMap: venuePBR.wall.roughnessMap,
      normalMap: venuePBR.wall.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      aoMap: venuePBR.wall.aoMap,
      aoMapIntensity: 0.75,
      roughness: 0.82,
      metalness: 0.06,
      color: '#f4f4f2',
      side: THREE.DoubleSide,
    });
    const wallShader = applyArchitecturalConcreteShader(wallMat, 'wall', venue);

    const fasciaMat = new THREE.MeshStandardMaterial({
      map: venuePBR.fascia.map,
      roughnessMap: venuePBR.fascia.roughnessMap,
      normalMap: venuePBR.fascia.normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      aoMap: venuePBR.fascia.aoMap,
      aoMapIntensity: 0.65,
      roughness: 0.38,
      metalness: 0.48,
      color: '#e6ecf2',
      side: THREE.DoubleSide,
    });
    const fasciaShader = applyArchitecturalConcreteShader(fasciaMat, 'fascia', venue);

    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPBR.map,
      roughnessMap: roofPBR.roughnessMap,
      normalMap: roofPBR.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      aoMap: roofPBR.aoMap,
      aoMapIntensity: 0.6,
      color: isMetalRoof ? '#cbd5e1' : '#dce4ed',
      roughness: isMetalRoof ? 0.56 : 0.72,
      metalness: isMetalRoof ? 0.34 : 0.04,
      envMapIntensity: 0.44,
      side: THREE.DoubleSide,
    });
    const roofShader = applyTranslucentRoofShader(roofMat, venue, isMetalRoof);

    const corpGlassMat = new THREE.MeshPhysicalMaterial({
      map: corpTex,
      emissiveMap: corpTex,
      emissive: new THREE.Color('#ffcf78'),
      emissiveIntensity: 1.18,
      roughness: 0.09,
      metalness: 0.18,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
    });

    const balGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#d8ebf8',
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    return {
      floorMat,
      wallMat,
      fasciaMat,
      roofMat,
      corpGlassMat,
      balGlassMat,
      shaders: { floorShader, wallShader, fasciaShader, roofShader },
    };
  }, [venue, venuePBR, roofPBR, corpTex, isMetalRoof]);

  useEffect(() => {
    const nightVal = isNight ? 1.0 : 0.0;
    mats.shaders.floorShader.uniforms.uIsNight.value = nightVal;
    mats.shaders.wallShader.uniforms.uIsNight.value = nightVal;
    mats.shaders.fasciaShader.uniforms.uIsNight.value = nightVal;
    mats.shaders.roofShader.uniforms.uIsNight.value = nightVal;
    mats.shaders.roofShader.uniforms.uLightDirWorld.value.copy(
      isNight ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(-185, 92, 108).normalize()
    );
    mats.shaders.roofShader.uniforms.uSubsurfaceColor.value.set(isNight ? '#d8ecff' : '#fff4de');
    mats.shaders.roofShader.uniforms.uTranslucency.value = isNight ? 0.34 : 0.62;
    mats.corpGlassMat.emissiveIntensity = isNight ? 1.18 : 0.08;
    mats.corpGlassMat.color.set(isNight ? '#ffffff' : '#647c94');
    mats.balGlassMat.opacity = isNight ? 0.26 : 0.22;
  }, [isNight, mats]);

  useEffect(() => {
    const active = cameraStage === 'block' && focusedStand !== null;
    const centerRad = focusedStand
      ? (focusedStand.centerAngleDeg * Math.PI) / 180
      : 0;
    const halfSpanRad = focusedStand
      ? (Math.abs(focusedStand.angleEndDeg - focusedStand.angleStartDeg) * Math.PI) /
        360
      : 0.3;
    for (const sh of [mats.shaders.floorShader, mats.shaders.fasciaShader]) {
      sh.uniforms.uFocusActive.value = active ? 1.0 : 0.0;
      sh.uniforms.uFocusCenterRad.value = centerRad;
      sh.uniforms.uFocusHalfSpanRad.value = halfSpanRad;
    }
  }, [cameraStage, focusedStand, mats]);

  useEffect(() => {
    return () => {
      Object.values(geoms).forEach((g) => g.dispose());
      mats.floorMat.dispose();
      mats.wallMat.dispose();
      mats.fasciaMat.dispose();
      mats.roofMat.dispose();
      mats.corpGlassMat.dispose();
      mats.balGlassMat.dispose();
      venuePBR.dispose();
      roofPBR.dispose();
      steelPBR.dispose();
      corpTex.dispose();
      midLedTex.dispose();
      scoreboardTex.dispose();
    };
  }, [geoms, mats, venuePBR, roofPBR, steelPBR, corpTex, midLedTex, scoreboardTex]);

  // Populate perimeter structural steel columns & 360° inner-rim LED pods
  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (columnsRef.current) {
      const colCount = 32;
      for (let i = 0; i < colCount; i++) {
        const th = (i / colCount) * Math.PI * 2;
        const r = architecture.roofOuterRadialOffset + 1.1;
        const hTop = architecture.roofOuterHeightY + roofHeightModAtV(venue, th, 1);
        const hTot = hTop + architecture.podiumHeightMeters;
        const [cx, , cz] = ovalPoint(r, th, 0, venue);
        dummy.position.set(cx, -architecture.podiumHeightMeters + hTot / 2, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, hTot, 1);
        dummy.updateMatrix();
        columnsRef.current.setMatrixAt(i, dummy.matrix);
      }
      columnsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (roofRingLedsRef.current && !isTowerVenue) {
      const podCount = 48;
      for (let i = 0; i < podCount; i++) {
        const th = (i / podCount) * Math.PI * 2;
        const [lx, ly, lz] = ovalPoint(
          architecture.roofInnerRadialOffset - 0.5,
          th,
          architecture.roofInnerHeightY - 0.65 + roofHeightModAtV(venue, th, 0),
          venue
        );
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, Math.atan2(-lx, -lz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        roofRingLedsRef.current.setMatrixAt(i, dummy.matrix);
      }
      roofRingLedsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [venue, architecture, isTowerVenue]);

  const stopOpaque = {
    onPointerMove: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onOccludePointer?.();
    },
    onClick: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
    },
  };

  return (
    <group name={`procedural-${venue.referenceSlug}`}>
      <mesh geometry={geoms.lowerBowl} material={mats.floorMat} receiveShadow {...stopOpaque} />
      <mesh geometry={geoms.upperBowl} material={mats.floorMat} receiveShadow {...stopOpaque} />
      <mesh geometry={geoms.corpRing} material={mats.fasciaMat} castShadow receiveShadow {...stopOpaque} />
      <mesh geometry={geoms.corpGlass} material={mats.corpGlassMat} receiveShadow {...stopOpaque} />
      <mesh geometry={geoms.facadeSkirt} material={mats.wallMat} castShadow receiveShadow {...stopOpaque} />
      <mesh geometry={geoms.roof} material={mats.roofMat} castShadow {...stopOpaque} />

      <mesh geometry={geoms.balLower} material={mats.balGlassMat} raycast={() => null} />
      <mesh geometry={geoms.balClub} material={mats.balGlassMat} raycast={() => null} />
      <mesh geometry={geoms.balUpper} material={mats.balGlassMat} raycast={() => null} />

      <mesh geometry={geoms.midLed}>
        <meshStandardMaterial
          map={midLedTex}
          emissiveMap={midLedTex}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.15 : 0.32}
          toneMapped={!isNight}
          roughness={0.32}
          side={THREE.DoubleSide}
        />
      </mesh>

      <instancedMesh
        ref={columnsRef}
        args={[undefined, undefined, 32]}
        frustumCulled={false}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.62, 0.84, 1, 8]} />
        <meshStandardMaterial
          color="#8a97a6"
          roughnessMap={steelPBR.roughnessMap}
          normalMap={steelPBR.normalMap}
          roughness={0.44}
          metalness={0.62}
        />
      </instancedMesh>

      {isTowerVenue ? (
        [45, 135, 225, 315].map((deg) => {
          const th = (deg * Math.PI) / 180;
          const [tx, , tz] = ovalPoint(architecture.roofOuterRadialOffset + 8, th, 0, venue);
          const rotY = Math.atan2(-tx, -tz);
          const mastH = 60 + architecture.podiumHeightMeters;
          return (
            <group key={deg} position={[tx, 0, tz]} rotation={[0, rotY, 0]}>
              <mesh position={[0, -architecture.podiumHeightMeters + mastH / 2, 0]} castShadow>
                <cylinderGeometry args={[1.0, 2.0, mastH, 8]} />
                <meshStandardMaterial color="#7d8a98" roughness={0.42} metalness={0.65} />
              </mesh>
              <mesh position={[0, 61.5, 0]}>
                <boxGeometry args={[15.2, 8.6, 1.6]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.5} />
              </mesh>
              <mesh position={[0, 61.5, 0.95]}>
                <boxGeometry args={[14.0, 7.4, 0.3]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive="#eef6ff"
                  emissiveIntensity={isNight ? 3.0 : 0.35}
                  toneMapped={!isNight}
                />
              </mesh>
            </group>
          );
        })
      ) : (
        <instancedMesh ref={roofRingLedsRef} args={[undefined, undefined, 48]} frustumCulled={false}>
          <boxGeometry args={[3.2, 0.85, 0.45]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#eef6ff"
            emissiveIntensity={isNight ? 3.0 : 0.35}
            toneMapped={!isNight}
          />
        </instancedMesh>
      )}

      {/* 2 High Roof-Crown Broadcast LED Scoreboards */}
      {(venue.scoreboardAnglesDeg.length ? venue.scoreboardAnglesDeg.slice(0, 2) : [55, 235]).map((deg) => {
        const th = (deg * Math.PI) / 180;
        const pos = ovalPoint(
          architecture.roofInnerRadialOffset + 1.5,
          th,
          architecture.roofInnerHeightY + 3.4 + roofHeightModAtV(venue, th, 0),
          venue
        );
        const rotY = Math.atan2(-pos[0], -pos[2]);
        return (
          <group key={`psb-${deg}`} position={pos} rotation={[0.14, rotY, 0]}>
            <mesh castShadow>
              <boxGeometry args={[16.8, 7.0, 0.75]} />
              <meshStandardMaterial color="#1a2230" roughness={0.46} metalness={0.62} />
            </mesh>
            <mesh position={[0, 0, 0.4]}>
              <planeGeometry args={[15.8, 6.2]} />
              <meshStandardMaterial
                map={scoreboardTex}
                emissiveMap={scoreboardTex}
                emissive="#ffffff"
                emissiveIntensity={isNight ? 1.32 : 0.48}
                toneMapped={!isNight}
                roughness={0.28}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
