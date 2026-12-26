import { Component, type ReactNode, useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createCorporateInteriorTexture,
  createLedRibbonTexture,
  createRoofCanopyPBR,
  createScoreboardTexture,
  createStructuralSteelPBR,
  createVenueArchitecturePBR,
  type MoldedSeatPBR,
  type SurfacePBR,
  type VenueArchitecturePBR,
} from '../../utils/pbrTextures';
import {
  applyArchitecturalConcreteShader,
  applyTranslucentRoofShader,
  type ConcreteShaderHandle,
  type RoofShaderHandle,
} from '../../utils/stadiumShaders';
import {
  ProceduralStadiumBowl,
  roofHeightModAtV,
} from './ProceduralStadiumBowl';
import { ovalPoint, tierHeightMod } from '../../data/stadiums/seatGenerator';
import type {
  CameraStage,
  IplMatchFixture,
  RoofStyle,
  StandConfig,
  TimeOfDay,
  VenueConfig,
} from '../../types/venue';

interface StadiumGlbModelProps {
  venue: VenueConfig;
  timeOfDay?: TimeOfDay;
  cameraStage?: CameraStage;
  focusedStand?: StandConfig | null;
  activeMatch?: IplMatchFixture | null;
  onOccludePointer?: () => void;
}

// Bounded LRU GPU texture & GLTF cache (max 2 venues) so switching across 13 stadiums stays lean
const MAX_CACHED_VENUES = 2;
const loadedGlbUrls: string[] = [];
const venuePbrCache = new Map<string, VenueArchitecturePBR>();
const roofPbrCache = new Map<RoofStyle, SurfacePBR>();
const venueMidtierLedCache = new Map<string, THREE.CanvasTexture>();
const venueScoreboardTexCache = new Map<string, THREE.CanvasTexture>();
let sharedSteelPBR: MoldedSeatPBR | null = null;
let sharedLedMatrixTex: THREE.CanvasTexture | null = null;
let sharedCorpInteriorTex: THREE.CanvasTexture | null = null;

function getScoreboardTexture(
  venue: VenueConfig,
  activeMatch?: IplMatchFixture | null
): THREE.CanvasTexture {
  const key = `${venue.venueId}:${activeMatch?.matchId ?? 'default'}`;
  let cached = venueScoreboardTexCache.get(key);
  if (!cached) {
    if (venueScoreboardTexCache.size >= MAX_CACHED_VENUES) {
      const oldestKey = venueScoreboardTexCache.keys().next().value;
      if (oldestKey) {
        venueScoreboardTexCache.get(oldestKey)?.dispose();
        venueScoreboardTexCache.delete(oldestKey);
      }
    }
    cached = createScoreboardTexture(venue, activeMatch);
    venueScoreboardTexCache.set(key, cached);
  }
  return cached;
}

function getCorporateInteriorTexture(): THREE.CanvasTexture {
  if (!sharedCorpInteriorTex) {
    sharedCorpInteriorTex = createCorporateInteriorTexture();
  }
  return sharedCorpInteriorTex;
}

function getMidtierLedTexture(
  venue: VenueConfig,
  activeMatch?: IplMatchFixture | null
): THREE.CanvasTexture {
  const key = `${venue.venueId}:${activeMatch?.matchId ?? 'default'}`;
  let cached = venueMidtierLedCache.get(key);
  if (!cached) {
    if (venueMidtierLedCache.size >= MAX_CACHED_VENUES) {
      const oldestKey = venueMidtierLedCache.keys().next().value;
      if (oldestKey) {
        venueMidtierLedCache.get(oldestKey)?.dispose();
        venueMidtierLedCache.delete(oldestKey);
      }
    }
    cached = createLedRibbonTexture('midtier', venue, activeMatch);
    venueMidtierLedCache.set(key, cached);
  }
  return cached;
}

/**
 * Flush 360° Mid-Tier Club Parapet Digital LED Ribbon positioned just below the Club deck lip
 * so it wraps the bowl in authentic broadcast LED graphics without occluding any seats.
 */
function createMidTierLedRibbonGeometry(venue: VenueConfig): THREE.BufferGeometry {
  const segs = 144;
  const clubTier = venue.tiers.find((t) => t.id === 'club');
  const rOff = (clubTier?.radialStartMeters ?? venue.architecture.corporateRingRadialInner) - 0.64;
  const yTop = (clubTier?.elevationStartMeters ?? venue.architecture.corporateRingBaseY + 0.5) - 0.12;
  const yBot = yTop - 0.68;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const th = u * Math.PI * 2;
    const [x0, , z0] = ovalPoint(rOff, th, yBot, venue);
    const [x1, , z1] = ovalPoint(rOff, th, yTop, venue);
    positions.push(x0, yBot, z0, x1, yTop, z1);
    uvs.push(u, 0, u, 1);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    // Outward normal faces INWARD toward center pitch (0, y, 0)
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

const FLOOR_NORMAL_SCALE = new THREE.Vector2(0.35, 0.35);
const WALL_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);
const FASCIA_NORMAL_SCALE = new THREE.Vector2(0.3, 0.3);
const ROOF_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
const STEEL_NORMAL_SCALE = new THREE.Vector2(0.22, 0.22);

function getVenuePBR(venue: VenueConfig): VenueArchitecturePBR {
  const venueId = venue.venueId;
  const cached = venuePbrCache.get(venueId);
  if (cached) {
    // Refresh LRU order
    venuePbrCache.delete(venueId);
    venuePbrCache.set(venueId, cached);
    return cached;
  }
  if (venuePbrCache.size >= MAX_CACHED_VENUES) {
    const oldestKey = venuePbrCache.keys().next().value;
    if (oldestKey) {
      venuePbrCache.get(oldestKey)?.dispose();
      venuePbrCache.delete(oldestKey);
    }
  }
  const created = createVenueArchitecturePBR(venue);
  venuePbrCache.set(venueId, created);
  return created;
}

function getRoofCanopyPBR(roofStyle: RoofStyle): SurfacePBR {
  const existing = roofPbrCache.get(roofStyle);
  if (existing) return existing;

  const isMetalRoof =
    roofStyle === 'chinnaswamy-solar-truss' ||
    roofStyle === 'eden-cantilever-cauldron';

  const pbr = createRoofCanopyPBR(isMetalRoof);
  roofPbrCache.set(roofStyle, pbr);
  return pbr;
}

function getStructuralSteelPBR(): MoldedSeatPBR {
  if (!sharedSteelPBR) {
    sharedSteelPBR = createStructuralSteelPBR();
  }
  return sharedSteelPBR;
}

function createRoofRingTubeGeometry(
  venue: VenueConfig,
  radialOffset: number,
  baseY: number,
  tubeRadius: number,
  vFraction: number,
  segments = 160
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const th = (i / segments) * Math.PI * 2;
    const [x, y, z] = ovalPoint(
      radialOffset,
      th,
      baseY + roofHeightModAtV(venue, th, vFraction),
      venue
    );
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, segments, tubeRadius, 8, true);
}

function angularDistDeg(a: number, b: number): number {
  const d = Math.abs(((a % 360) + 360) % 360 - (((b % 360) + 360) % 360));
  return Math.min(d, 360 - d);
}

function isAngleCoveredDeg(venue: VenueConfig, deg: number): boolean {
  if (venue.architecture.hasFullRoofRing !== false) return true;
  const ranges = venue.architecture.coveredAngleRangesDeg;
  if (!ranges || ranges.length === 0) return false;
  const norm = ((deg % 360) + 360) % 360;
  return ranges.some(([startDeg, endDeg]) => {
    const s = ((startDeg % 360) + 360) % 360;
    const e = ((endDeg % 360) + 360) % 360;
    return s <= e ? norm >= s && norm <= e : norm >= s || norm <= e;
  });
}

/**
 * Builds an exterior architectural facade skirt cylinder for venues whose .glb
 * does not export a separate PodiumBase mesh (Wankhede, Chinnaswamy, Eden, Chepauk, etc.).
 * Respects per-angle bowl crest elevation and coveredAngleRangesDeg so open-air stands
 * never sprout a tall blind wall above the top row.
 */
function createExteriorFacadeGeometry(venue: VenueConfig): THREE.BufferGeometry {
  const segs = 112;
  const upperTier = venue.tiers[venue.tiers.length - 1];
  const rOuter = (upperTier?.radialEndMeters ?? venue.architecture.seatingDepthMeters) + 0.65;
  const yBot = -venue.architecture.podiumHeightMeters;
  const baseCrest = upperTier?.elevationEndMeters ?? 30;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const deg = (u * 360) % 360;
    const th = u * Math.PI * 2;
    const bowlCrestY = baseCrest + tierHeightMod(venue, th, 1.0, 'upper') + 0.55;
    const yTop = isAngleCoveredDeg(venue, deg)
      ? Math.max(bowlCrestY, venue.architecture.roofOuterHeightY - 1.0)
      : bowlCrestY;
    const [x0, , z0] = ovalPoint(rOuter, th, yBot, venue);
    const [x1, , z1] = ovalPoint(rOuter, th, yTop, venue);
    positions.push(x0, yBot, z0, x1, yTop, z1);
    uvs.push(u * 8, 0, u * 8, 1);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Procedural high-resolution LED stadium floodlight optic matrix texture
 * (individual glowing diode cells inside dark anodized luminaire frames).
 */
function getLedFloodlightMatrixTexture(): THREE.CanvasTexture {
  if (sharedLedMatrixTex) return sharedLedMatrixTex;
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  const cols = 16;
  const rows = 4;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const rad = Math.min(cellW, cellH) * 0.42;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      g.addColorStop(0.0, '#ffffff');
      g.addColorStop(0.45, '#e8f4ff');
      g.addColorStop(0.78, '#93c5fd');
      g.addColorStop(1.0, '#1e293b');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  sharedLedMatrixTex = tex;
  return tex;
}

const DUPLICATE_FIELD_MESHES = new Set([
  'Field_BermudaTurf',
  'Field_CentralPitch',
  'Field_CreasesAndRope',
  'Field_SightScreens',
  'Field_PerimeterWall',
  'Aisles_StepNosings',
]);

const STAND_FLOOR_KEYWORDS = ['Bowl', 'Cauldron'];
const EXTERIOR_WALL_KEYWORDS = ['Podium', 'ClubHouse', 'PavilionWall', 'HeritageWall'];
const FASCIA_WALL_KEYWORDS = [
  'CorporateRing',
  'MidTierRing',
  'HospitalityRing',
  'PavilionBand',
  'ACBoxBand',
];
const ROOF_MESH_KEYWORDS = ['Roof', 'Canopy', 'PTFE', 'Arch'];
const STEEL_STRUCTURE_KEYWORDS = ['Columns', 'Steel', 'Piers', 'FourTowers', 'Mast', 'Truss'];
const RECEIVE_ONLY_KEYWORDS = ['Bowl', 'Cauldron', 'Podium', 'Aisles', 'Balustrade'];

class GlbErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function StadiumGlbMesh({
  venue,
  timeOfDay = 'night',
  cameraStage = 'overview',
  focusedStand = null,
  activeMatch = null,
  onOccludePointer,
}: StadiumGlbModelProps) {
  const isNight = timeOfDay === 'night';
  const hasFullRoofRing = venue.architecture.hasFullRoofRing !== false;
  const url = `/models/stadiums/${venue.referenceSlug}.glb`;
  const { scene } = useGLTF(url, false);

  // Bounded 2-venue LRU GLTF RAM eviction (never clears the active venue)
  useEffect(() => {
    const existingIdx = loadedGlbUrls.indexOf(url);
    if (existingIdx >= 0) loadedGlbUrls.splice(existingIdx, 1);
    loadedGlbUrls.push(url);
    while (loadedGlbUrls.length > MAX_CACHED_VENUES) {
      const oldest = loadedGlbUrls.shift();
      if (oldest && oldest !== url) {
        try {
          useGLTF.clear(oldest);
        } catch {
          // Ignore clear errors during unmount
        }
      }
    }
  }, [url]);

  const ledMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const glassMaterialsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
  const corpGlassMaterialsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
  const roofShadersRef = useRef<RoofShaderHandle[]>([]);
  const concreteShadersRef = useRef<ConcreteShaderHandle[]>([]);
  const roofCablesRef = useRef<THREE.InstancedMesh>(null);

  const venuePBR = useMemo(() => getVenuePBR(venue), [venue]);
  const steelPBR = useMemo(() => getStructuralSteelPBR(), []);
  const midTierLedTex = useMemo(
    () => getMidtierLedTexture(venue, activeMatch),
    [venue, activeMatch]
  );
  const midTierLedGeom = useMemo(() => createMidTierLedRibbonGeometry(venue), [venue]);
  const scoreboardTex = useMemo(
    () => getScoreboardTexture(venue, activeMatch),
    [venue, activeMatch]
  );

  // Cycle 5: Procedural 3D roof tension ring, catwalk chord, outer compression ring & radial cable rig
  const pleatCount = useMemo(
    () => Math.min(64, Math.max(28, venue.architecture.roofPleatCount || 48)),
    [venue.architecture.roofPleatCount]
  );

  const roofSteelRigGeoms = useMemo(() => {
    const {
      roofInnerRadialOffset,
      roofOuterRadialOffset,
      roofInnerHeightY,
      roofOuterHeightY,
    } = venue.architecture;
    return {
      innerTensionRing: createRoofRingTubeGeometry(
        venue,
        roofInnerRadialOffset - 0.35,
        roofInnerHeightY - 0.45,
        0.24,
        0.0,
        160
      ),
      catwalkChord: createRoofRingTubeGeometry(
        venue,
        roofInnerRadialOffset + 1.15,
        roofInnerHeightY - 0.35,
        0.14,
        0.05,
        160
      ),
      outerCompressionRing: createRoofRingTubeGeometry(
        venue,
        roofOuterRadialOffset + 0.3,
        roofOuterHeightY - 0.25,
        0.34,
        1.0,
        160
      ),
    };
  }, [venue]);

  useEffect(() => {
    return () => {
      roofSteelRigGeoms.innerTensionRing.dispose();
      roofSteelRigGeoms.catwalkChord.dispose();
      roofSteelRigGeoms.outerCompressionRing.dispose();
    };
  }, [roofSteelRigGeoms]);

  // Populate radial high-tensile steel tension cables & vertical mid-span king-post struts
  useEffect(() => {
    const mesh = roofCablesRef.current;
    if (!mesh) return;
    const {
      roofInnerRadialOffset,
      roofOuterRadialOffset,
      roofInnerHeightY,
      roofOuterHeightY,
    } = venue.architecture;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const pIn = new THREE.Vector3();
    const pOut = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const mid = new THREE.Vector3();

    for (let i = 0; i < pleatCount; i++) {
      const th = (i / pleatCount) * Math.PI * 2;
      const deg = (i / pleatCount) * 360;
      const nearScoreboard = scoreboardMounts.some((sb) => angularDistDeg(deg, sb.deg) <= 7.0);
      const hIn = roofHeightModAtV(venue, th, 0.0);
      const hMid = roofHeightModAtV(venue, th, 0.5);
      const hOut = roofHeightModAtV(venue, th, 1.0);
      pIn.set(...ovalPoint(roofInnerRadialOffset - 0.3, th, roofInnerHeightY - 0.45 + hIn, venue));
      pOut.set(...ovalPoint(roofOuterRadialOffset, th, roofOuterHeightY - 0.25 + hOut, venue));

      // First half: radial tension cable (skip inside scoreboard bays)
      dir.subVectors(pOut, pIn);
      const len = dir.length();
      mid.addVectors(pIn, pOut).multiplyScalar(0.5);
      dummy.position.copy(mid);
      dummy.quaternion.setFromUnitVectors(up, dir.normalize());
      dummy.scale.set(nearScoreboard ? 0 : 1, nearScoreboard ? 0 : len, nearScoreboard ? 0 : 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Second half: vertical king-post spreader strut at mid-span pushing into exact curved membrane ridge
      const midR = (roofInnerRadialOffset + roofOuterRadialOffset) * 0.5;
      const midY = (roofInnerHeightY + roofOuterHeightY) * 0.5 + hMid - 0.85;
      dummy.position.set(...ovalPoint(midR, th, midY, venue));
      dummy.quaternion.identity();
      dummy.scale.set(1.3, 1.9, 1.3);
      dummy.updateMatrix();
      mesh.setMatrixAt(pleatCount + i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [venue, pleatCount]);

  // Scoreboards: covered arcs hang cleanly BELOW the inner roof ring; open-sky arcs mount on rear-crest twin columns
  const scoreboardMounts = useMemo(() => {
    const upperTier = venue.tiers[venue.tiers.length - 1];
    const rawAngles =
      venue.scoreboardAnglesDeg && venue.scoreboardAnglesDeg.length > 0
        ? venue.scoreboardAnglesDeg.slice(0, 2)
        : [55, 235];
    return rawAngles.map((deg) => {
      let placedDeg = deg;
      for (const st of venue.stands) {
        if (angularDistDeg(placedDeg, st.centerAngleDeg) < 11) {
          placedDeg = st.angleStartDeg;
          break;
        }
      }
      const th = (placedDeg * Math.PI) / 180;
      const covered = isAngleCoveredDeg(venue, placedDeg);
      const rOff = covered
        ? venue.architecture.roofInnerRadialOffset + 2.2
        : (upperTier?.radialEndMeters ?? venue.architecture.seatingDepthMeters) - 0.2;
      const yPos = covered
        ? venue.architecture.roofInnerHeightY + roofHeightModAtV(venue, th, 0.08) - 3.2
        : (upperTier?.elevationEndMeters ?? 28) + tierHeightMod(venue, th, 1.0, 'upper') + 4.2;
      const pos = ovalPoint(rOff, th, yPos, venue);
      const rotY = Math.atan2(-pos[0], -pos[2]);
      return { deg: placedDeg, pos, rotY, covered };
    });
  }, [venue]);

  useEffect(() => {
    return () => {
      midTierLedGeom.dispose();
    };
  }, [midTierLedGeom]);

  useFrame((_, rawDelta) => {
    midTierLedTex.offset.x = (midTierLedTex.offset.x + Math.min(rawDelta, 0.05) * 0.022) % 1;
  });
  // Detect dynamically whether the loaded .glb already includes its own exterior podium/facade mesh
  const needsExteriorSkirt = useMemo(() => {
    let hasPodium = false;
    scene.traverse((c) => {
      if (c.name.includes('Podium')) hasPodium = true;
    });
    return !hasPodium;
  }, [scene]);
  const exteriorSkirtGeom = useMemo(
    () => (needsExteriorSkirt ? createExteriorFacadeGeometry(venue) : null),
    [needsExteriorSkirt, venue]
  );

  // Cycle 2/4: Architectural concrete + ground-contact AO + aerial perspective shader for exterior skirt fallback
  const exteriorSkirtObj = useMemo(() => {
    if (!needsExteriorSkirt) return null;
    const mat = new THREE.MeshStandardMaterial({
      map: venuePBR.wall.map,
      roughnessMap: venuePBR.wall.roughnessMap,
      normalMap: venuePBR.wall.normalMap,
      normalScale: WALL_NORMAL_SCALE,
      aoMap: venuePBR.wall.aoMap,
      aoMapIntensity: 0.75,
      roughness: 0.82,
      metalness: 0.06,
      envMapIntensity: 0.9,
      color: '#f4f4f2',
      side: THREE.DoubleSide,
    });
    const handle = applyArchitecturalConcreteShader(mat, 'wall', venue);
    return { mat, handle };
  }, [needsExteriorSkirt, venuePBR, venue]);

  useEffect(() => {
    return () => {
      exteriorSkirtObj?.mat.dispose();
    };
  }, [exteriorSkirtObj]);

  // Clone scene graph ONCE per venue (NEVER dispose shared GLTF BufferGeometries!)
  const clonedScene = useMemo(() => {
    const ledMatrixTex = getLedFloodlightMatrixTexture();
    const corpInteriorTex = getCorporateInteriorTexture();
    const roofPBR = getRoofCanopyPBR(venue.roofStyle);
    const steelPBR = getStructuralSteelPBR();
    const leds: THREE.MeshStandardMaterial[] = [];
    const glasses: THREE.MeshPhysicalMaterial[] = [];
    const corpGlasses: THREE.MeshPhysicalMaterial[] = [];
    const roofShaders: RoofShaderHandle[] = [];
    const concreteShaders: ConcreteShaderHandle[] = [];

    const clone = scene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.frustumCulled = false;
        if (DUPLICATE_FIELD_MESHES.has(mesh.name)) {
          mesh.visible = false;
          return;
        }

        const isReceiveOnly = RECEIVE_ONLY_KEYWORDS.some((kw) =>
          mesh.name.includes(kw)
        );
        const isPagodaRoof =
          mesh.name.includes('PagodaRoof') || mesh.name.includes('VIPPagodaRoof');
        const isPagodaTrim =
          mesh.name.includes('PagodaTrim') || mesh.name.includes('BrassBell');
        const isCrimsonPillar = mesh.name.includes('CrimsonPillar');
        const isMonasteryWhite = mesh.name.includes('MonasteryWhite');
        const isSandstonePink =
          mesh.name.includes('ChhatriDome') || mesh.name.includes('SandstonePink');
        const isHeritageGreenRoof = mesh.name.includes('HeritageGreenRoof');
        const isSolarMesh = mesh.name.includes('Solar');
        const isRoofMesh =
          !isSolarMesh &&
          !isPagodaRoof &&
          !isPagodaTrim &&
          !isCrimsonPillar &&
          !isMonasteryWhite &&
          !isSandstonePink &&
          !isHeritageGreenRoof &&
          ROOF_MESH_KEYWORDS.some((kw) => mesh.name.includes(kw));
        const isBalustradeMesh = mesh.name.includes('Balustrade');
        const isStepNosingMesh =
          mesh.name.includes('StepNosings') || mesh.name.includes('Aisles');
        const isGlassMesh = !isBalustradeMesh && mesh.name.includes('Glass');
        const isLedFixture = mesh.name.includes('LED');
        const isSteelStructure =
          !isRoofMesh &&
          !isGlassMesh &&
          !isBalustradeMesh &&
          STEEL_STRUCTURE_KEYWORDS.some((kw) => mesh.name.includes(kw));
        const isStandFloor = STAND_FLOOR_KEYWORDS.some((kw) =>
          mesh.name.includes(kw)
        );
        const isExteriorWall =
          !isGlassMesh &&
          !isBalustradeMesh &&
          EXTERIOR_WALL_KEYWORDS.some((kw) => mesh.name.includes(kw));
        const isFasciaWall =
          !isGlassMesh &&
          !isBalustradeMesh &&
          FASCIA_WALL_KEYWORDS.some((kw) => mesh.name.includes(kw));

        if (isLedFixture) {
          const ledMat = new THREE.MeshStandardMaterial({
            map: ledMatrixTex,
            emissiveMap: ledMatrixTex,
            emissive: new THREE.Color('#eef6ff'),
            emissiveIntensity: 3.0,
            roughness: 0.25,
            metalness: 0.4,
            toneMapped: false,
            side: THREE.DoubleSide,
          });
          leds.push(ledMat);
          mesh.material = ledMat;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        } else if (isBalustradeMesh) {
          // Crystal-clear reflective tempered architectural glass safety balustrades
          const balMat = new THREE.MeshPhysicalMaterial({
            color: '#d8ebf8',
            roughness: 0.06,
            metalness: 0.1,
            reflectivity: 0.92,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.85,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          glasses.push(balMat);
          mesh.material = balMat;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        } else if (isGlassMesh) {
          // Executive Hospitality Suite Curtain-Wall Glazing (warm 3000K glowing interiors at night)
          const corpMat = new THREE.MeshPhysicalMaterial({
            map: corpInteriorTex,
            emissiveMap: corpInteriorTex,
            emissive: new THREE.Color('#ffcf78'),
            emissiveIntensity: 1.18,
            color: '#ffffff',
            roughness: 0.09,
            metalness: 0.18,
            reflectivity: 0.96,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
            envMapIntensity: 1.65,
            transparent: false,
            side: THREE.DoubleSide,
          });
          corpGlasses.push(corpMat);
          mesh.material = corpMat;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        } else if (isStepNosingMesh) {
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#94a3b8',
            roughness: 0.52,
            metalness: 0.35,
            envMapIntensity: 0.9,
          });
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        } else if (isPagodaRoof) {
          // Glazed Himachali crimson-terracotta tiered Pagoda Pavilion roof (HPCA Dharamsala)
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#9E2A2B',
            roughness: 0.38,
            metalness: 0.12,
            envMapIntensity: 0.95,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isPagodaTrim) {
          // Brushed golden temple brass eaves, kalash finials & Eden brass bell trim
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#D8A63A',
            roughness: 0.30,
            metalness: 0.78,
            envMapIntensity: 1.5,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        } else if (isCrimsonPillar) {
          // Carved Tibetan/Himachali temple cinnabar-red pillars & crests
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#88191E',
            roughness: 0.45,
            metalness: 0.08,
            envMapIntensity: 0.9,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isMonasteryWhite) {
          // Warm Tibetan monastery lime-stucco pavilion walls
          const monMat = new THREE.MeshStandardMaterial({
            color: '#F4EFE4',
            roughness: 0.74,
            metalness: 0.02,
            envMapIntensity: 0.85,
            side: THREE.DoubleSide,
          });
          concreteShaders.push(applyArchitecturalConcreteShader(monMat, 'wall', venue));
          mesh.material = monMat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isSandstonePink) {
          // Carved Jaipur Dholpur pink-terracotta sandstone (Sawai Mansingh Chhatris & Jharokhas)
          const sandMat = new THREE.MeshStandardMaterial({
            color: '#C87262',
            roughness: 0.68,
            metalness: 0.04,
            envMapIntensity: 0.88,
            side: THREE.DoubleSide,
          });
          concreteShaders.push(applyArchitecturalConcreteShader(sandMat, 'wall', venue));
          mesh.material = sandMat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isHeritageGreenRoof) {
          // Colonial Eden Gardens / Assamese verdigris-forest green pitched roof
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#1B5E3F',
            roughness: 0.44,
            metalness: 0.28,
            envMapIntensity: 1.0,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isSolarMesh) {
          // Photovoltaic solar panel array on Chinnaswamy East roof
          mesh.material = new THREE.MeshPhysicalMaterial({
            color: '#1e3a5f',
            roughness: 0.18,
            metalness: 0.55,
            clearcoat: 0.85,
            envMapIntensity: 1.6,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        } else if (isRoofMesh) {
          // Cycle 2: Translucent PTFE subsurface scattering / corrugated metal aniso shader
          const isMetal =
            venue.roofStyle === 'chinnaswamy-solar-truss' ||
            venue.roofStyle === 'eden-cantilever-cauldron';
          const roofMat = new THREE.MeshStandardMaterial({
            map: roofPBR.map,
            roughnessMap: roofPBR.roughnessMap,
            normalMap: roofPBR.normalMap,
            normalScale: ROOF_NORMAL_SCALE,
            aoMap: roofPBR.aoMap,
            aoMapIntensity: 0.6,
            color: isMetal ? '#cbd5e1' : '#dce4ed',
            roughness: isMetal ? 0.56 : 0.72,
            metalness: isMetal ? 0.34 : 0.04,
            envMapIntensity: 0.44,
            side: THREE.DoubleSide,
          });
          roofShaders.push(applyTranslucentRoofShader(roofMat, venue, isMetal));
          mesh.material = roofMat;
          mesh.castShadow = true;
          mesh.receiveShadow = false;
        } else if (isSteelStructure) {
          // Brushed architectural structural steel for Y-columns, trusses, piers & floodlight masts
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#8a97a6',
            roughnessMap: steelPBR.roughnessMap,
            normalMap: steelPBR.normalMap,
            normalScale: STEEL_NORMAL_SCALE,
            roughness: 0.48,
            metalness: 0.58,
            envMapIntensity: 1.25,
            side: THREE.DoubleSide,
          });
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isStandFloor) {
          const floorMat = new THREE.MeshStandardMaterial({
            map: venuePBR.floor.map,
            roughnessMap: venuePBR.floor.roughnessMap,
            normalMap: venuePBR.floor.normalMap,
            normalScale: FLOOR_NORMAL_SCALE,
            aoMap: venuePBR.floor.aoMap,
            aoMapIntensity: 0.72,
            roughness: 0.88,
            metalness: 0.03,
            envMapIntensity: 0.82,
            color: '#eef2f6',
            side: THREE.DoubleSide,
          });
          concreteShaders.push(applyArchitecturalConcreteShader(floorMat, 'floor', venue));
          mesh.material = floorMat;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        } else if (isExteriorWall) {
          const wallMat = new THREE.MeshStandardMaterial({
            map: venuePBR.wall.map,
            roughnessMap: venuePBR.wall.roughnessMap,
            normalMap: venuePBR.wall.normalMap,
            normalScale: WALL_NORMAL_SCALE,
            aoMap: venuePBR.wall.aoMap,
            aoMapIntensity: 0.75,
            roughness: 0.82,
            metalness: 0.06,
            envMapIntensity: 0.9,
            color: '#f4f4f2',
            side: THREE.DoubleSide,
          });
          concreteShaders.push(applyArchitecturalConcreteShader(wallMat, 'wall', venue));
          mesh.material = wallMat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else if (isFasciaWall) {
          const fasciaMat = new THREE.MeshStandardMaterial({
            map: venuePBR.fascia.map,
            roughnessMap: venuePBR.fascia.roughnessMap,
            normalMap: venuePBR.fascia.normalMap,
            normalScale: FASCIA_NORMAL_SCALE,
            aoMap: venuePBR.fascia.aoMap,
            aoMapIntensity: 0.65,
            roughness: 0.38,
            metalness: 0.48,
            envMapIntensity: 1.45,
            color: '#e6ecf2',
            side: THREE.DoubleSide,
          });
          concreteShaders.push(applyArchitecturalConcreteShader(fasciaMat, 'fascia', venue));
          mesh.material = fasciaMat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else {
          mesh.castShadow = !isReceiveOnly;
          mesh.receiveShadow = true;
        }
      }
    });

    ledMaterialsRef.current = leds;
    glassMaterialsRef.current = glasses;
    corpGlassMaterialsRef.current = corpGlasses;
    roofShadersRef.current = roofShaders;
    concreteShadersRef.current = concreteShaders;
    return clone;
  }, [scene, venue, venuePBR]);

  // Lightweight in-place Day/Night material & GLSL uniform update (zero re-cloning, zero GPU hitch)
  useEffect(() => {
    const nightVal = isNight ? 1.0 : 0.0;
    for (const mat of ledMaterialsRef.current) {
      mat.emissiveIntensity = isNight ? 3.0 : 0.35;
      mat.toneMapped = !isNight;
      mat.needsUpdate = true;
    }
    for (const mat of glassMaterialsRef.current) {
      mat.color.set(isNight ? '#c8dff2' : '#d8ebf8');
      mat.opacity = isNight ? 0.26 : 0.22;
      mat.needsUpdate = true;
    }
    for (const mat of corpGlassMaterialsRef.current) {
      mat.emissiveIntensity = isNight ? 1.18 : 0.08;
      mat.color.set(isNight ? '#ffffff' : '#647c94');
      mat.envMapIntensity = isNight ? 1.65 : 2.25;
      mat.needsUpdate = true;
    }
    const daySunDir = new THREE.Vector3(-185, 92, 108).normalize();
    const nightBounceDir = new THREE.Vector3(0, -1, 0);
    for (const rs of roofShadersRef.current) {
      rs.uniforms.uIsNight.value = nightVal;
      rs.uniforms.uLightDirWorld.value.copy(isNight ? nightBounceDir : daySunDir);
      rs.uniforms.uSubsurfaceColor.value.set(isNight ? '#d8ecff' : '#fff4de');
      rs.uniforms.uTranslucency.value = isNight ? 0.34 : 0.62;
    }
    for (const cs of concreteShadersRef.current) {
      cs.uniforms.uIsNight.value = nightVal;
    }
    if (exteriorSkirtObj) {
      exteriorSkirtObj.handle.uniforms.uIsNight.value = nightVal;
    }
  }, [isNight, clonedScene, exteriorSkirtObj]);

  // Update exact radial wedge spotlight mask uniforms whenever stand focus changes
  useEffect(() => {
    const active = cameraStage === 'block' && focusedStand !== null;
    const centerRad = focusedStand
      ? (focusedStand.centerAngleDeg * Math.PI) / 180
      : 0;
    const halfSpanRad = focusedStand
      ? (Math.abs(focusedStand.angleEndDeg - focusedStand.angleStartDeg) * Math.PI) /
        360
      : 0.3;
    for (const cs of concreteShadersRef.current) {
      cs.uniforms.uFocusActive.value = active ? 1.0 : 0.0;
      cs.uniforms.uFocusCenterRad.value = centerRad;
      cs.uniforms.uFocusHalfSpanRad.value = halfSpanRad;
    }
  }, [cameraStage, focusedStand, clonedScene]);

  return (
    <group name={`glb-${venue.referenceSlug}`}>
      {/* Opaque structural raycast blocker prevents clicking/hovering seats through walls or roofs */}
      <primitive
        object={clonedScene}
        onPointerMove={(e: { object?: THREE.Object3D; stopPropagation: () => void }) => {
          const hitObj = e.object;
          if (!hitObj || !hitObj.visible) return;
          if (hitObj.name.includes('Balustrade')) return;
          e.stopPropagation();
          onOccludePointer?.();
        }}
        onClick={(e: { object?: THREE.Object3D; stopPropagation: () => void }) => {
          const hitObj = e.object;
          if (!hitObj || !hitObj.visible) return;
          if (hitObj.name.includes('Balustrade')) return;
          e.stopPropagation();
        }}
      />
      {/* Flush 360° Mid-Tier Club Parapet Digital LED Ribbon (inward FrontSide only, high above Lower back rows) */}
      <mesh name={`midtier-led-${venue.referenceSlug}`} geometry={midTierLedGeom}>
        <meshStandardMaterial
          map={midTierLedTex}
          emissiveMap={midTierLedTex}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.15 : 0.32}
          toneMapped={!isNight}
          roughness={0.32}
          side={THREE.FrontSide}
        />
      </mesh>
      {/* Cycle 5: 3D Roof Inner Tension Ring, Catwalk Chord, Outer Compression Ring & Radial Cables (full-ring canopies only) */}
      {hasFullRoofRing && (
        <>
          <mesh geometry={roofSteelRigGeoms.innerTensionRing}>
            <meshStandardMaterial
              color="#7c8a99"
              roughnessMap={steelPBR.roughnessMap}
              normalMap={steelPBR.normalMap}
              normalScale={STEEL_NORMAL_SCALE}
              roughness={0.42}
              metalness={0.68}
            />
          </mesh>
          <mesh geometry={roofSteelRigGeoms.catwalkChord}>
            <meshStandardMaterial
              color="#64748b"
              roughnessMap={steelPBR.roughnessMap}
              normalMap={steelPBR.normalMap}
              normalScale={STEEL_NORMAL_SCALE}
              roughness={0.46}
              metalness={0.68}
            />
          </mesh>
          <mesh geometry={roofSteelRigGeoms.outerCompressionRing}>
            <meshStandardMaterial
              color="#7c8a99"
              roughnessMap={steelPBR.roughnessMap}
              normalMap={steelPBR.normalMap}
              normalScale={STEEL_NORMAL_SCALE}
              roughness={0.42}
              metalness={0.7}
            />
          </mesh>
          <instancedMesh
            ref={roofCablesRef}
            args={[undefined, undefined, pleatCount * 2]}
            frustumCulled={false}
          >
            <cylinderGeometry args={[0.065, 0.065, 1, 6]} />
            <meshStandardMaterial
              color="#7c8a99"
              roughnessMap={steelPBR.roughnessMap}
              normalMap={steelPBR.normalMap}
              normalScale={STEEL_NORMAL_SCALE}
              roughness={0.42}
              metalness={0.68}
            />
          </instancedMesh>
        </>
      )}
      {/* Cycle 4: 2 Sleek Broadcast LED Video Scoreboards (hung cleanly below canopy or gantry-mounted in open sky) */}
      {scoreboardMounts.map(({ deg, pos, rotY, covered }) => (
        <group
          key={`sb-${deg}`}
          position={pos}
          rotation={[covered ? 0.08 : 0.04, rotY, 0]}
          name={`scoreboard-${deg}`}
        >
          {/* Steel display housing */}
          <mesh castShadow>
            <boxGeometry args={[13.6, 4.6, 0.65]} />
            <meshStandardMaterial color="#1a2230" roughness={0.46} metalness={0.62} />
          </mesh>
          {/* Top hanger struts under canopy, or bottom columns into rear parapet on open-sky bays */}
          {[-4.8, 4.8].map((sx) => (
            <mesh key={sx} position={[sx, covered ? 2.85 : -3.4, -0.08]}>
              <boxGeometry args={[0.42, covered ? 1.5 : 3.0, 0.42]} />
              <meshStandardMaterial color="#334155" roughness={0.42} metalness={0.72} />
            </mesh>
          ))}
          {/* Inward-facing high-resolution LED video matrix */}
          <mesh position={[0, 0, 0.35]}>
            <planeGeometry args={[12.8, 4.0]} />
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
      ))}
      {/* Authentic Venue-Specific Exterior Facade Skirt (Brick / Stone Cladding / Heritage / Louvers) */}
      {exteriorSkirtGeom && exteriorSkirtObj && (
        <mesh
          name={`exterior-facade-${venue.referenceSlug}`}
          geometry={exteriorSkirtGeom}
          material={exteriorSkirtObj.mat}
          castShadow
          receiveShadow
          onPointerMove={(e) => {
            e.stopPropagation();
            onOccludePointer?.();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
        />
      )}
    </group>
  );
}

export function StadiumGlbModel({
  venue,
  timeOfDay = 'night',
  cameraStage = 'overview',
  focusedStand = null,
  activeMatch = null,
  onOccludePointer,
}: StadiumGlbModelProps) {
  if (venue.isProceduralRuntime) {
    return (
      <ProceduralStadiumBowl
        key={venue.venueId}
        venue={venue}
        timeOfDay={timeOfDay}
        cameraStage={cameraStage}
        focusedStand={focusedStand}
        activeMatch={activeMatch}
        onOccludePointer={onOccludePointer}
      />
    );
  }
  return (
    <GlbErrorBoundary
      key={venue.referenceSlug}
      fallback={
        <ProceduralStadiumBowl
          venue={venue}
          timeOfDay={timeOfDay}
          cameraStage={cameraStage}
          focusedStand={focusedStand}
          activeMatch={activeMatch}
          onOccludePointer={onOccludePointer}
        />
      }
    >
      <StadiumGlbMesh
        venue={venue}
        timeOfDay={timeOfDay}
        cameraStage={cameraStage}
        focusedStand={focusedStand}
        activeMatch={activeMatch}
        onOccludePointer={onOccludePointer}
      />
    </GlbErrorBoundary>
  );
}
