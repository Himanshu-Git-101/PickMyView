import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ovalPoint } from '../../data/stadiums/seatGenerator';
import { IPL_2027_TEAMS } from '../../data/ipl2027/teams';
import {
  createCorporateInteriorTexture,
  createPavedFootpathPBR,
  createQuiltedDugoutLeatherPBR,
  createRibbedCarpetPBR,
  createSyntheticApronPBR,
  type MoldedSeatPBR,
  type SurfacePBR,
} from '../../utils/pbrTextures';
import type { IplMatchFixture, IplTeamCode, TimeOfDay, VenueConfig } from '../../types/venue';

interface StadiumPavilionAndDugoutsProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  activeMatch?: IplMatchFixture | null;
}

// Module-level shared PBR caches for zero-allocation venue switches
let sharedTrackApronPBR: SurfacePBR | null = null;
let sharedTerracePavedPBR: SurfacePBR | null = null;
let sharedCarpetPBR: MoldedSeatPBR | null = null;
let sharedDugoutLeatherPBR: MoldedSeatPBR | null = null;
let sharedPavilionInteriorTex: THREE.CanvasTexture | null = null;
let sharedBucketSeatGeom: THREE.BufferGeometry | null = null;
let sharedBucketBolsterGeom: THREE.BufferGeometry | null = null;

function getTrackApronPBR(): SurfacePBR {
  if (!sharedTrackApronPBR) sharedTrackApronPBR = createSyntheticApronPBR();
  return sharedTrackApronPBR;
}

function getTerracePavedPBR(): SurfacePBR {
  if (!sharedTerracePavedPBR) sharedTerracePavedPBR = createPavedFootpathPBR();
  return sharedTerracePavedPBR;
}

function getCarpetPBR(): MoldedSeatPBR {
  if (!sharedCarpetPBR) sharedCarpetPBR = createRibbedCarpetPBR();
  return sharedCarpetPBR;
}

function getDugoutLeatherPBR(): MoldedSeatPBR {
  if (!sharedDugoutLeatherPBR) sharedDugoutLeatherPBR = createQuiltedDugoutLeatherPBR();
  return sharedDugoutLeatherPBR;
}

function getPavilionInteriorTex(): THREE.CanvasTexture {
  if (!sharedPavilionInteriorTex) sharedPavilionInteriorTex = createCorporateInteriorTexture();
  return sharedPavilionInteriorTex;
}

const TRACK_NORMAL_SCALE = new THREE.Vector2(0.35, 0.35);
const TERRACE_NORMAL_SCALE = new THREE.Vector2(0.36, 0.36);
const CARPET_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45);
const LEATHER_NORMAL_SCALE = new THREE.Vector2(0.38, 0.38);

/**
 * Contoured 3D Recaro-style ergonomic pro-sports bucket seat shell (lumbar curve + waterfall thigh pan).
 * Local +Z faces toward center pitch.
 */
function getDugoutBucketSeatGeometry(): THREE.BufferGeometry {
  if (sharedBucketSeatGeom) return sharedBucketSeatGeom;
  const shape = new THREE.Shape();
  // Side profile in X-Y plane before rotating Y by -PI/2 so +Z is forward
  shape.moveTo(-0.22, 0.22);
  shape.quadraticCurveTo(-0.28, 0.56, -0.32, 0.92);
  shape.quadraticCurveTo(-0.32, 1.0, -0.24, 1.0);
  shape.quadraticCurveTo(-0.17, 0.99, -0.16, 0.88);
  shape.quadraticCurveTo(-0.14, 0.56, -0.10, 0.36);
  shape.lineTo(0.28, 0.38);
  shape.quadraticCurveTo(0.34, 0.38, 0.33, 0.30);
  shape.quadraticCurveTo(0.30, 0.25, 0.22, 0.25);
  shape.lineTo(-0.16, 0.22);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.54,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.026,
    bevelSegments: 2,
    curveSegments: 7,
  });
  geom.translate(0, 0, -0.27);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  sharedBucketSeatGeom = geom;
  return geom;
}

/**
 * Integrated contoured neck/headrest bolster cushion + side shoulder wings on dugout bucket seats.
 */
function getDugoutBolsterGeometry(): THREE.BufferGeometry {
  if (sharedBucketBolsterGeom) return sharedBucketBolsterGeom;
  const shape = new THREE.Shape();
  shape.moveTo(-0.29, 0.78);
  shape.quadraticCurveTo(-0.31, 0.92, -0.28, 0.99);
  shape.quadraticCurveTo(-0.21, 1.02, -0.15, 0.96);
  shape.quadraticCurveTo(-0.13, 0.86, -0.18, 0.78);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.38,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.19);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  sharedBucketBolsterGeom = geom;
  return geom;
}

function buildOvalTrackRingGeometry(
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
    const th = u * Math.PI * 2;
    const [xIn, , zIn] = ovalPoint(rInner, th, y, venue);
    const [xOut, , zOut] = ovalPoint(rOuter, th, y, venue);
    positions.push(xIn, y, zIn, xOut, y, zOut);
    uvs.push(u * 56, 0, u * 56, 1.6);
  }
  for (let i = 0; i < segments; i++) {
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

function createTunnelHeaderTexture(
  label: string,
  subLabel: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c121e';
  ctx.fillRect(0, 0, 640, 112);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 640, 8);
  ctx.fillRect(0, 102, 640, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 320, 44);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subLabel.toUpperCase(), 320, 80);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface TeamDugoutProps {
  venue: VenueConfig;
  angleDeg: number;
  teamName: string;
  roleLabel: string;
  primaryColor: string;
  accentColor: string;
  isNight: boolean;
}

function CoveredTeamDugout({
  venue,
  angleDeg,
  teamName,
  roleLabel,
  primaryColor,
  accentColor,
  isNight,
}: TeamDugoutProps) {
  const seatsRef = useRef<THREE.InstancedMesh>(null);
  const headrestsRef = useRef<THREE.InstancedMesh>(null);
  const pedestalsRef = useRef<THREE.InstancedMesh>(null);
  const angleRad = (angleDeg * Math.PI) / 180;
  const [px, , pz] = ovalPoint(-1.85, angleRad, 0.0, venue);
  const rotY = Math.atan2(-px, -pz);

  const apronPBR = useMemo(() => getTrackApronPBR(), []);
  const leatherPBR = useMemo(() => getDugoutLeatherPBR(), []);
  const seatGeom = useMemo(() => getDugoutBucketSeatGeometry(), []);
  const bolsterGeom = useMemo(() => getDugoutBolsterGeometry(), []);

  const labelTex = useMemo(
    () => createTunnelHeaderTexture(teamName, roleLabel, accentColor),
    [teamName, roleLabel, accentColor]
  );

  useEffect(() => {
    return () => {
      labelTex.dispose();
    };
  }, [labelTex]);

  // 2 tiered rows of 11 sculpted Recaro leather sports bucket seats = 22 seats per IPL dugout
  const seatCount = 22;
  useEffect(() => {
    const seats = seatsRef.current;
    const heads = headrestsRef.current;
    const peds = pedestalsRef.current;
    if (!seats || !heads || !peds) return;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let row = 0; row < 2; row++) {
      const z = row === 0 ? -0.94 : -0.14;
      const baseFloorY = row === 0 ? 0.34 : 0.14;
      for (let i = 0; i < 11; i++) {
        const x = -4.5 + i * 0.9;
        dummy.position.set(x, baseFloorY, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        seats.setMatrixAt(idx, dummy.matrix);
        heads.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, baseFloorY + 0.12, z - 0.04);
        dummy.updateMatrix();
        peds.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    seats.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    peds.instanceMatrix.needsUpdate = true;
  }, []);

  const ribXs = [-5.5, -2.75, 0, 2.75, 5.5];

  return (
    <group position={[px, 0, pz]} rotation={[0, rotY, 0]} name={`dugout-${teamName}`}>
      {/* Crisp white ground technical-zone box lines framing the players' dugout area */}
      <mesh position={[0, 0.022, 0.12]} rotation={[-Math.PI / 2, 0, 0]} frustumCulled={false}>
        <ringGeometry args={[0.01, 0.02, 4]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {[
        [0, 0.024, 1.88, 12.6, 0.07],
        [-6.26, 0.024, 0.1, 0.07, 3.6],
        [6.26, 0.024, 0.1, 0.07, 3.6],
      ].map(([lx, ly, lz, lw, ld], i) => (
        <mesh key={`tline-${i}`} position={[lx, ly, lz]} frustumCulled={false} receiveShadow>
          <boxGeometry args={[lw, 0.01, ld]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>
      ))}

      {/* Composite non-slip dugout base plinth + synthetic turf carpet mat */}
      <mesh position={[0, 0.07, 0]} frustumCulled={false} receiveShadow castShadow>
        <boxGeometry args={[11.8, 0.14, 3.35]} />
        <meshStandardMaterial color="#1b2330" roughness={0.62} metalness={0.34} />
      </mesh>
      <mesh position={[0, 0.146, 0.04]} frustumCulled={false} receiveShadow>
        <boxGeometry args={[11.45, 0.02, 3.16]} />
        <meshStandardMaterial
          map={apronPBR.map}
          roughnessMap={apronPBR.roughnessMap}
          normalMap={apronPBR.normalMap}
          normalScale={TRACK_NORMAL_SCALE}
          color="#234836"
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>
      {/* Subtle team accent step-edge light bar */}
      <mesh position={[0, 0.08, 1.69]} frustumCulled={false}>
        <boxGeometry args={[11.4, 0.05, 0.04]} />
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={isNight ? 0.85 : 0.1}
        />
      </mesh>

      {/* Rear elevated tiered platform for Row 2 dugout chairs */}
      <mesh position={[0, 0.24, -0.94]} frustumCulled={false} receiveShadow>
        <boxGeometry args={[11.2, 0.2, 1.04]} />
        <meshStandardMaterial
          map={apronPBR.map}
          roughnessMap={apronPBR.roughnessMap}
          normalMap={apronPBR.normalMap}
          normalScale={TRACK_NORMAL_SCALE}
          color="#1e293b"
          roughness={0.86}
        />
      </mesh>

      {/* Rear acoustic & tinted polycarbonate back wall with dark aluminum mullions */}
      <mesh position={[0, 1.24, -1.54]} frustumCulled={false} castShadow>
        <boxGeometry args={[11.4, 2.08, 0.08]} />
        <meshPhysicalMaterial
          color="#172131"
          roughness={0.16}
          metalness={0.24}
          clearcoat={0.82}
          transparent
          opacity={0.82}
        />
      </mesh>
      {/* Tempered glass side wind-cheeks */}
      {[-5.72, 5.72].map((sx) => (
        <mesh key={sx} position={[sx, 1.24, -0.14]} frustumCulled={false} castShadow>
          <boxGeometry args={[0.07, 2.04, 2.82]} />
          <meshPhysicalMaterial
            color="#cbd5e1"
            roughness={0.12}
            metalness={0.18}
            clearcoat={0.9}
            transparent
            opacity={0.38}
          />
        </mesh>
      ))}

      {/* 5 aerodynamic anodized steel canopy frames */}
      {ribXs.map((rx) => (
        <group key={rx} position={[rx, 0, 0]}>
          <mesh position={[0, 1.24, -1.54]} frustumCulled={false} castShadow>
            <boxGeometry args={[0.1, 2.24, 0.12]} />
            <meshStandardMaterial color="#334155" roughness={0.34} metalness={0.82} />
          </mesh>
          <mesh
            position={[0, 2.42, -0.12]}
            rotation={[Math.PI / 2 - 0.12, 0, 0]}
            frustumCulled={false}
            castShadow
          >
            <boxGeometry args={[0.09, 3.08, 0.1]} />
            <meshStandardMaterial color="#334155" roughness={0.34} metalness={0.82} />
          </mesh>
        </group>
      ))}

      {/* Smoked UV polycarbonate canopy roof + longitudinal purlin bars */}
      <mesh position={[0, 2.44, -0.08]} rotation={[0.12, 0, 0]} frustumCulled={false} castShadow>
        <boxGeometry args={[11.6, 0.07, 3.08]} />
        <meshPhysicalMaterial
          color="#9cb8d4"
          roughness={0.14}
          metalness={0.14}
          clearcoat={0.94}
          transparent
          opacity={0.44}
        />
      </mesh>
      {[-0.85, 0.45].map((pzBar) => (
        <mesh
          key={pzBar}
          position={[0, pzBar < 0 ? 2.34 : 2.48, pzBar]}
          frustumCulled={false}
        >
          <boxGeometry args={[11.55, 0.055, 0.07]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.78} />
        </mesh>
      ))}

      {/* Front franchise fascia header & crisp team nameplate */}
      <mesh position={[0, 2.3, 1.44]} frustumCulled={false}>
        <boxGeometry args={[11.6, 0.38, 0.09]} />
        <meshStandardMaterial color={primaryColor} roughness={0.38} metalness={0.28} />
      </mesh>
      <mesh position={[0, 2.3, 1.5]} frustumCulled={false}>
        <planeGeometry args={[5.8, 0.34]} />
        <meshStandardMaterial
          map={labelTex}
          emissiveMap={labelTex}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 0.58 : 0.12}
          roughness={0.32}
        />
      </mesh>

      {/* 22 Sculpted Quilted-Leather Pro-Sports Dugout Bucket Seats */}
      <instancedMesh
        ref={pedestalsRef}
        args={[undefined, undefined, seatCount]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.045, 0.065, 0.24, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.82} />
      </instancedMesh>
      <instancedMesh
        ref={seatsRef}
        geometry={seatGeom}
        args={[undefined, undefined, seatCount]}
        frustumCulled={false}
        castShadow
      >
        <meshStandardMaterial
          color={primaryColor}
          roughnessMap={leatherPBR.roughnessMap}
          normalMap={leatherPBR.normalMap}
          normalScale={LEATHER_NORMAL_SCALE}
          roughness={0.42}
          metalness={0.08}
        />
      </instancedMesh>
      <instancedMesh
        ref={headrestsRef}
        geometry={bolsterGeom}
        args={[undefined, undefined, seatCount]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          color={accentColor}
          roughnessMap={leatherPBR.roughnessMap}
          normalMap={leatherPBR.normalMap}
          normalScale={LEATHER_NORMAL_SCALE}
          roughness={0.4}
          metalness={0.12}
        />
      </instancedMesh>

      {/* Tactical Coaching & Video-Analyst Console + Dual Telemetry Laptops */}
      <mesh position={[-3.45, 0.52, 0.86]} frustumCulled={false} castShadow>
        <boxGeometry args={[2.25, 0.72, 0.54]} />
        <meshStandardMaterial color="#151d2a" roughness={0.46} metalness={0.42} />
      </mesh>
      {[-3.95, -2.98].map((lx) => (
        <group key={lx} position={[lx, 0.9, 0.82]}>
          <mesh position={[0, 0, 0.06]} frustumCulled={false}>
            <boxGeometry args={[0.38, 0.025, 0.26]} />
            <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.75} />
          </mesh>
          <mesh position={[0, 0.13, -0.06]} rotation={[-0.28, 0, 0]} frustumCulled={false}>
            <boxGeometry args={[0.38, 0.24, 0.024]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0ea5e9"
              emissiveIntensity={isNight ? 1.05 : 0.24}
            />
          </mesh>
        </group>
      ))}

      {/* Upright English-Willow Cricket Bat Rack (5 bats ready for next batters) */}
      <group position={[2.25, 0.16, 0.92]}>
        <mesh position={[0, 0.22, 0]} frustumCulled={false}>
          <boxGeometry args={[1.15, 0.44, 0.28]} />
          <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.62} />
        </mesh>
        {[-0.4, -0.2, 0, 0.2, 0.4].map((bx, bIdx) => (
          <group key={bIdx} position={[bx, 0.38, 0]} rotation={[-0.14, 0, 0]}>
            {/* Willow blade */}
            <mesh position={[0, 0.12, 0]} frustumCulled={false} castShadow>
              <boxGeometry args={[0.108, 0.56, 0.038]} />
              <meshStandardMaterial color="#e7cfa6" roughness={0.48} metalness={0.04} />
            </mesh>
            {/* Team-colored rubber bat grip */}
            <mesh position={[0, 0.52, 0]} frustumCulled={false}>
              <cylinderGeometry args={[0.017, 0.017, 0.28, 6]} />
              <meshStandardMaterial color={bIdx % 2 === 0 ? primaryColor : accentColor} roughness={0.65} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Insulated Franchise Hydration Ice Coolers */}
      {[3.85, 4.8].map((cx) => (
        <group key={cx} position={[cx, 0.42, 0.88]}>
          <mesh frustumCulled={false} castShadow>
            <boxGeometry args={[0.74, 0.52, 0.48]} />
            <meshStandardMaterial color={accentColor} roughness={0.38} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.28, 0]} frustumCulled={false}>
            <boxGeometry args={[0.78, 0.06, 0.52]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.32} />
          </mesh>
        </group>
      ))}

      {/* Padded Team-Colored Player Lean Rail + Stainless Stanchions */}
      <mesh position={[0, 0.98, 1.5]} rotation={[0, 0, Math.PI / 2]} frustumCulled={false}>
        <cylinderGeometry args={[0.058, 0.058, 11.3, 10]} />
        <meshStandardMaterial
          color={primaryColor}
          roughnessMap={leatherPBR.roughnessMap}
          normalMap={leatherPBR.normalMap}
          normalScale={LEATHER_NORMAL_SCALE}
          roughness={0.45}
          metalness={0.1}
        />
      </mesh>
      {[-5.4, -1.8, 1.8, 5.4].map((postX) => (
        <mesh key={postX} position={[postX, 0.54, 1.5]} frustumCulled={false}>
          <cylinderGeometry args={[0.028, 0.032, 0.86, 6]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.26} metalness={0.88} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Eden Gardens iconic Brass Bell Pagoda Stand flanking the B.C. Roy Club House players' tunnel.
 */
function EdenBrassBellStand({ venue }: { venue: VenueConfig }) {
  const th = (262.5 * Math.PI) / 180;
  const [px, , pz] = ovalPoint(-1.45, th, 0, venue);
  const rotY = Math.atan2(-px, -pz);
  const pavedPBR = useMemo(() => getTerracePavedPBR(), []);
  return (
    <group position={[px, 0, pz]} rotation={[0, rotY, 0]} name="eden-brass-bell-stand">
      <mesh position={[0, 0.22, 0]} frustumCulled={false} receiveShadow castShadow>
        <boxGeometry args={[2.8, 0.44, 2.8]} />
        <meshStandardMaterial
          map={pavedPBR.map}
          roughnessMap={pavedPBR.roughnessMap}
          normalMap={pavedPBR.normalMap}
          color="#e5e0d5"
          roughness={0.72}
        />
      </mesh>
      {[-1.05, 1.05].flatMap((x) =>
        [-1.05, 1.05].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 1.9, z]} frustumCulled={false} castShadow>
            <cylinderGeometry args={[0.1, 0.12, 3.0, 10]} />
            <meshStandardMaterial color="#f5f0e6" roughness={0.55} />
          </mesh>
        ))
      )}
      <mesh position={[0, 3.55, 0]} frustumCulled={false} castShadow>
        <boxGeometry args={[3.3, 0.35, 3.3]} />
        <meshStandardMaterial color="#1b5e3f" roughness={0.44} metalness={0.25} />
      </mesh>
      <mesh position={[0, 4.05, 0]} frustumCulled={false} castShadow>
        <coneGeometry args={[2.1, 1.05, 4]} />
        <meshStandardMaterial color="#1b5e3f" roughness={0.44} metalness={0.25} />
      </mesh>
      <mesh position={[0, 2.95, 0]} rotation={[0, 0, Math.PI / 2]} frustumCulled={false}>
        <cylinderGeometry args={[0.05, 0.05, 2.2, 8]} />
        <meshStandardMaterial color="#b4832c" roughness={0.32} metalness={0.82} />
      </mesh>
      <mesh position={[0, 2.52, 0]} frustumCulled={false} castShadow>
        <coneGeometry args={[0.42, 0.65, 14]} />
        <meshStandardMaterial color="#d8a63a" roughness={0.26} metalness={0.86} />
      </mesh>
    </group>
  );
}

/**
 * Curved step-conforming granite terrace that sits cleanly +liftY ABOVE the concrete LowerBowl risers,
 * completely blanketing excluded sight-screen and player-tunnel seat patches with ZERO blank steps.
 */
function buildStepConformingDeckGeometry(
  venue: VenueConfig,
  centerDeg: number,
  halfSpanDeg: number,
  maxExcludedRow: number,
  liftY = 0.32
): THREE.BufferGeometry {
  const lower = venue.tiers.find((t) => t.id === 'lower') ?? venue.tiers[0];
  const rStart = 1.4;
  const tRowEnd = Math.min(1, maxExcludedRow / Math.max(1, lower.rows - 1));
  const rEnd =
    lower.radialStartMeters +
    tRowEnd * (lower.radialEndMeters - lower.radialStartMeters) +
    0.55;

  const uSegs = 14;
  const vSegs = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const yAtR = (r: number) => {
    const t = Math.max(
      0,
      Math.min(
        1,
        (r - lower.radialStartMeters) /
          Math.max(0.1, lower.radialEndMeters - lower.radialStartMeters)
      )
    );
    return (
      lower.elevationStartMeters +
      t * (lower.elevationEndMeters - lower.elevationStartMeters) +
      liftY
    );
  };

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const deg = centerDeg - halfSpanDeg + u * halfSpanDeg * 2;
    const th = (deg * Math.PI) / 180;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const r = rStart + v * (rEnd - rStart);
      const [px, py, pz] = ovalPoint(r, th, yAtR(r), venue);
      positions.push(px, py, pz);
      uvs.push(u * 4, v * 3);
    }
  }
  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j + 1;
      const d = (i + 1) * stride + j;
      indices.push(a, c, b, a, d, c);
    }
  }
  const frontBase = positions.length / 3;
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const deg = centerDeg - halfSpanDeg + u * halfSpanDeg * 2;
    const th = (deg * Math.PI) / 180;
    const [x0, , z0] = ovalPoint(rStart, th, 0.05, venue);
    const [x1, y1, z1] = ovalPoint(rStart, th, yAtR(rStart), venue);
    positions.push(x0, 0.05, z0, x1, y1, z1);
    uvs.push(u * 4, 0, u * 4, 1);
  }
  for (let i = 0; i < uSegs; i++) {
    const a = frontBase + i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Sight-Screen Technical Terrace, Architectural Players' Pavilion Lobby Portal,
 * 12-Step Ribbed-Carpet Players' Walk-Out Stairways & VIP Members' Enclosure Benches.
 * Capped strictly below Lower Row 5 sightlines so zero spectator seats are obstructed!
 */
function SightScreenGantryAndTunnel({
  venue,
  angleDeg,
  isMainPavilion,
  isNight,
  carpetColor,
  accentColor,
  pavilionTitle,
}: {
  venue: VenueConfig;
  angleDeg: number;
  isMainPavilion: boolean;
  isNight: boolean;
  carpetColor: string;
  accentColor: string;
  pavilionTitle: string;
}) {
  const walkoutStepsRef = useRef<THREE.InstancedMesh>(null);
  const walkoutBordersRef = useRef<THREE.InstancedMesh>(null);
  const vipSeatsRef = useRef<THREE.InstancedMesh>(null);

  const th = (angleDeg * Math.PI) / 180;
  const lower = venue.tiers.find((t) => t.id === 'lower') ?? venue.tiers[0];
  const tRow4 = Math.min(1, 4 / Math.max(1, lower.rows - 1));
  const rRow4 =
    lower.radialStartMeters + tRow4 * (lower.radialEndMeters - lower.radialStartMeters);
  const yRow4 =
    lower.elevationStartMeters + tRow4 * (lower.elevationEndMeters - lower.elevationStartMeters);
  const rMid = (1.5 + rRow4) * 0.5;
  const [px, , pz] = ovalPoint(rMid, th, 0, venue);
  const rotY = Math.atan2(-px, -pz);

  const pavedPBR = useMemo(() => getTerracePavedPBR(), []);
  const carpetPBR = useMemo(() => getCarpetPBR(), []);
  const leatherPBR = useMemo(() => getDugoutLeatherPBR(), []);
  const interiorTex = useMemo(() => getPavilionInteriorTex(), []);
  const seatGeom = useMemo(() => getDugoutBucketSeatGeometry(), []);

  const deckGeom = useMemo(
    () => buildStepConformingDeckGeometry(venue, angleDeg, 5.0, 4, 0.34),
    [venue, angleDeg]
  );
  const headerTex = useMemo(
    () =>
      createTunnelHeaderTexture(
        isMainPavilion ? pavilionTitle : 'Sight-Screen Camera Deck',
        isMainPavilion ? 'Players Dressing Room & Field Walk-Out' : 'Broadcast & Officials Terrace',
        accentColor
      ),
    [isMainPavilion, pavilionTitle, accentColor]
  );

  useEffect(() => {
    return () => {
      deckGeom.dispose();
      headerTex.dispose();
    };
  }, [deckGeom, headerTex]);

  // Dual flanked 12-step carpeted Players' Walk-Out staircases descending cleanly beside the sight-screen
  const stepPerSide = 12;
  const totalWalkoutSteps = stepPerSide * 2;
  const vipSeatCount = 16;

  useEffect(() => {
    if (!isMainPavilion) return;
    const dummy = new THREE.Object3D();
    const zTop = -(rRow4 - rMid) + 0.55;
    const zBot = rMid - 1.35;
    const yTop = yRow4 + 0.36;
    const yBot = lower.elevationStartMeters + 0.32;
    const stepD = Math.max(0.44, Math.abs(zBot - zTop) / stepPerSide);

    if (walkoutStepsRef.current && walkoutBordersRef.current) {
      let idx = 0;
      for (const sideX of [-4.35, 4.35]) {
        for (let s = 0; s < stepPerSide; s++) {
          const t = s / (stepPerSide - 1);
          const z = zTop + t * (zBot - zTop);
          const y = yTop + t * (yBot - yTop);
          dummy.position.set(sideX, y + 0.055, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(2.2, 0.11, stepD * 1.05);
          dummy.updateMatrix();
          walkoutStepsRef.current.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(sideX, y + 0.062, z);
          dummy.scale.set(2.34, 0.105, stepD * 1.04);
          dummy.updateMatrix();
          walkoutBordersRef.current.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
      walkoutStepsRef.current.instanceMatrix.needsUpdate = true;
      walkoutBordersRef.current.instanceMatrix.needsUpdate = true;
    }

    // VIP Members' / Reserve Players' Pavilion Enclosure seats flanking the walk-out corridors
    if (vipSeatsRef.current) {
      let vIdx = 0;
      for (const sideSign of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          const t = row === 0 ? 0.34 : 0.68;
          const z = zTop + t * (zBot - zTop);
          const y = yTop + t * (yBot - yTop) + 0.04;
          for (let c = 0; c < 4; c++) {
            const x = sideSign * (6.05 + c * 0.74);
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.95, 0.95, 0.95);
            dummy.updateMatrix();
            vipSeatsRef.current.setMatrixAt(vIdx++, dummy.matrix);
          }
        }
      }
      vipSeatsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [isMainPavilion, rRow4, rMid, yRow4, lower.elevationStartMeters]);

  const zBack = -(rRow4 - rMid) + 0.28;
  const zFront = rMid - 1.4;
  const portalTopY = Math.min(4.35, yRow4 + 0.56);

  return (
    <group name={`gantry-${angleDeg}`}>
      {/* Step-conforming architectural granite paver terrace blanketing excluded lower concrete steps */}
      <mesh geometry={deckGeom} frustumCulled={false} receiveShadow castShadow>
        <meshStandardMaterial
          map={pavedPBR.map}
          roughnessMap={pavedPBR.roughnessMap}
          normalMap={pavedPBR.normalMap}
          normalScale={TERRACE_NORMAL_SCALE}
          aoMap={pavedPBR.aoMap}
          aoMapIntensity={0.75}
          color="#56606e"
          roughness={0.82}
          metalness={0.08}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group position={[px, 0, pz]} rotation={[0, rotY, 0]}>
        {/* Architectural Pavilion Fascia Lintel & Glowing Dressing-Room Lobby Glazing */}
        <mesh position={[0, portalTopY, zBack]} frustumCulled={false} castShadow>
          <boxGeometry args={[12.4, 0.64, 0.52]} />
          <meshStandardMaterial color="#18212f" roughness={0.44} metalness={0.58} />
        </mesh>
        <mesh position={[0, portalTopY, zBack + 0.28]} frustumCulled={false}>
          <planeGeometry args={[8.8, 0.54]} />
          <meshStandardMaterial
            map={headerTex}
            emissiveMap={headerTex}
            emissive="#ffffff"
            emissiveIntensity={isNight ? 0.72 : 0.16}
            roughness={0.32}
          />
        </mesh>

        {isMainPavilion ? (
          <>
            {/* Left & Right Players' Dressing-Room Walk-Out Portals + Warm VIP Lounge Curtain Wall */}
            {[-4.35, 4.35].map((sx) => (
              <group key={`portal-${sx}`} position={[sx, 0, zBack]}>
                {/* Stone-clad portal surround */}
                <mesh position={[-1.32, portalTopY - 0.85, 0.1]} frustumCulled={false}>
                  <boxGeometry args={[0.32, 1.45, 0.55]} />
                  <meshStandardMaterial
                    map={pavedPBR.map}
                    roughnessMap={pavedPBR.roughnessMap}
                    color="#d6d1c7"
                    roughness={0.72}
                  />
                </mesh>
                <mesh position={[1.32, portalTopY - 0.85, 0.1]} frustumCulled={false}>
                  <boxGeometry args={[0.32, 1.45, 0.55]} />
                  <meshStandardMaterial
                    map={pavedPBR.map}
                    roughnessMap={pavedPBR.roughnessMap}
                    color="#d6d1c7"
                    roughness={0.72}
                  />
                </mesh>
                {/* Deep dark players' tunnel throat */}
                <mesh position={[0, portalTopY - 0.88, 0.18]} frustumCulled={false}>
                  <planeGeometry args={[2.32, 1.38]} />
                  <meshStandardMaterial color="#050811" roughness={0.96} />
                </mesh>
                {/* Field-level ribbed carpet runner leading from bottom step straight to boundary track */}
                <mesh position={[0, 0.045, zFront - zBack + 2.25]} frustumCulled={false} receiveShadow>
                  <boxGeometry args={[2.24, 0.045, 3.7]} />
                  <meshStandardMaterial
                    color={carpetColor}
                    roughnessMap={carpetPBR.roughnessMap}
                    normalMap={carpetPBR.normalMap}
                    normalScale={CARPET_NORMAL_SCALE}
                    roughness={0.86}
                    metalness={0.04}
                  />
                </mesh>
                {/* Tempered glass balustrades flanking the walk-out stairs */}
                {[-1.24, 1.24].map((railX) => (
                  <mesh
                    key={railX}
                    position={[railX, (portalTopY + lower.elevationStartMeters) * 0.42, (zFront - zBack) * 0.5]}
                    rotation={[0.35, 0, 0]}
                    frustumCulled={false}
                  >
                    <boxGeometry args={[0.045, 0.68, Math.max(4.5, zFront - zBack)]} />
                    <meshPhysicalMaterial
                      color="#d8ebf8"
                      roughness={0.08}
                      metalness={0.12}
                      clearcoat={1.0}
                      transparent
                      opacity={0.34}
                    />
                  </mesh>
                ))}
              </group>
            ))}

            {/* Central Pavilion Lounge Curtain-Wall Window Between Walk-Out Tunnels */}
            <mesh position={[0, portalTopY - 0.84, zBack + 0.2]} frustumCulled={false}>
              <planeGeometry args={[5.4, 1.32]} />
              <meshPhysicalMaterial
                map={interiorTex}
                emissiveMap={interiorTex}
                emissive="#ffcf78"
                emissiveIntensity={isNight ? 0.95 : 0.22}
                roughness={0.12}
                metalness={0.2}
                clearcoat={1.0}
              />
            </mesh>

            {/* 24 Individual 3D Ribbed-Carpet Players' Walk-Out Steps + Accent Trim Runners */}
            <instancedMesh
              ref={walkoutBordersRef}
              args={[undefined, undefined, totalWalkoutSteps]}
              frustumCulled={false}
              receiveShadow
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={accentColor} roughness={0.55} metalness={0.22} />
            </instancedMesh>
            <instancedMesh
              ref={walkoutStepsRef}
              args={[undefined, undefined, totalWalkoutSteps]}
              frustumCulled={false}
              receiveShadow
              castShadow
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                color={carpetColor}
                roughnessMap={carpetPBR.roughnessMap}
                normalMap={carpetPBR.normalMap}
                normalScale={CARPET_NORMAL_SCALE}
                roughness={0.86}
                metalness={0.04}
              />
            </instancedMesh>

            {/* Flanking VIP Members' Enclosure Leather Seats */}
            <instancedMesh
              ref={vipSeatsRef}
              geometry={seatGeom}
              args={[undefined, undefined, vipSeatCount]}
              frustumCulled={false}
              castShadow
            >
              <meshStandardMaterial
                color="#1f2735"
                roughnessMap={leatherPBR.roughnessMap}
                normalMap={leatherPBR.normalMap}
                normalScale={LEATHER_NORMAL_SCALE}
                roughness={0.44}
                metalness={0.1}
              />
            </instancedMesh>
          </>
        ) : (
          /* Opposite Bowling End: Low-profile Broadcast Pedestal Cameras (capped <= 4.35m) */
          <>
            {[-3.4, 0, 3.4].map((cx) => (
              <group
                key={cx}
                position={[cx, Math.min(3.85, yRow4 + 0.2), zBack + 0.55]}
              >
                <mesh position={[0, 0.25, 0]} frustumCulled={false} castShadow>
                  <cylinderGeometry args={[0.18, 0.25, 0.5, 8]} />
                  <meshStandardMaterial color="#334155" roughness={0.42} metalness={0.72} />
                </mesh>
                <mesh position={[0, 0.55, 0.16]} frustumCulled={false} castShadow>
                  <boxGeometry args={[0.68, 0.36, 0.85]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.62} />
                </mesh>
              </group>
            ))}
          </>
        )}
      </group>
    </group>
  );
}

/**
 * Central West Players' Walk-Out Tunnel for Eden Gardens (B.C. Roy Club House at 270°).
 * Textured colonial sandstone portal + 10 stepped ribbed-carpet treads + field walk-out runner.
 */
function WestClubhousePlayerTunnel({
  venue,
  angleDeg,
  carpetColor,
  accentColor,
  isNight,
}: {
  venue: VenueConfig;
  angleDeg: number;
  carpetColor: string;
  accentColor: string;
  isNight: boolean;
}) {
  const stepsRef = useRef<THREE.InstancedMesh>(null);
  const th = (angleDeg * Math.PI) / 180;
  const [px, , pz] = ovalPoint(3.4, th, 0, venue);
  const rotY = Math.atan2(-px, -pz);

  const pavedPBR = useMemo(() => getTerracePavedPBR(), []);
  const carpetPBR = useMemo(() => getCarpetPBR(), []);
  const interiorTex = useMemo(() => getPavilionInteriorTex(), []);

  const deckGeom = useMemo(
    () => buildStepConformingDeckGeometry(venue, angleDeg, 4.1, 3, 0.34),
    [venue, angleDeg]
  );
  const tex = useMemo(
    () =>
      createTunnelHeaderTexture(
        'B.C. Roy Club House',
        'Players Dressing Room & Walk-Out',
        accentColor
      ),
    [accentColor]
  );

  useEffect(() => {
    return () => {
      deckGeom.dispose();
      tex.dispose();
    };
  }, [deckGeom, tex]);

  const stepCount = 10;
  useEffect(() => {
    if (!stepsRef.current) return;
    const dummy = new THREE.Object3D();
    for (let s = 0; s < stepCount; s++) {
      const t = s / (stepCount - 1);
      const z = 0.45 + t * 2.55;
      const y = 1.65 * (1 - t) + 0.08;
      dummy.position.set(0, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(3.4, 0.14, 0.34);
      dummy.updateMatrix();
      stepsRef.current.setMatrixAt(s, dummy.matrix);
    }
    stepsRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group name="west-clubhouse-tunnel">
      <mesh geometry={deckGeom} frustumCulled={false} receiveShadow castShadow>
        <meshStandardMaterial
          map={pavedPBR.map}
          roughnessMap={pavedPBR.roughnessMap}
          normalMap={pavedPBR.normalMap}
          normalScale={TERRACE_NORMAL_SCALE}
          color="#266146"
          roughness={0.72}
          metalness={0.12}
          side={THREE.DoubleSide}
        />
      </mesh>
      <group position={[px, 0, pz]} rotation={[0, rotY, 0]}>
        {/* Colonial heritage stone portal + verdigris roof eave */}
        <mesh position={[0, 2.32, -1.25]} frustumCulled={false} castShadow>
          <boxGeometry args={[6.4, 2.45, 3.1]} />
          <meshStandardMaterial
            map={pavedPBR.map}
            roughnessMap={pavedPBR.roughnessMap}
            color="#eae4d7"
            roughness={0.72}
          />
        </mesh>
        <mesh position={[0, 3.62, -1.1]} frustumCulled={false} castShadow>
          <boxGeometry args={[6.9, 0.24, 3.5]} />
          <meshStandardMaterial color="#1b5e3f" roughness={0.44} metalness={0.25} />
        </mesh>
        {/* Flanking glowing clubhouse windows */}
        {[-2.25, 2.25].map((wx) => (
          <mesh key={wx} position={[wx, 2.15, 0.33]} frustumCulled={false}>
            <planeGeometry args={[1.15, 1.45]} />
            <meshPhysicalMaterial
              map={interiorTex}
              emissiveMap={interiorTex}
              emissive="#ffcf78"
              emissiveIntensity={isNight ? 0.95 : 0.2}
              roughness={0.12}
            />
          </mesh>
        ))}
        {/* Central dark tunnel doorway */}
        <mesh position={[0, 2.02, 0.34]} frustumCulled={false}>
          <planeGeometry args={[3.1, 1.85]} />
          <meshStandardMaterial color="#060911" roughness={0.95} />
        </mesh>
        <mesh position={[0, 3.22, 0.36]} frustumCulled={false}>
          <planeGeometry args={[5.4, 0.56]} />
          <meshStandardMaterial
            map={tex}
            emissiveMap={tex}
            emissive="#ffffff"
            emissiveIntensity={isNight ? 0.72 : 0.16}
          />
        </mesh>

        {/* 10 Stepped Ribbed-Carpet Treads + Field-Level Walk-Out Carpet Runner */}
        <instancedMesh
          ref={stepsRef}
          args={[undefined, undefined, stepCount]}
          frustumCulled={false}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color={carpetColor}
            roughnessMap={carpetPBR.roughnessMap}
            normalMap={carpetPBR.normalMap}
            normalScale={CARPET_NORMAL_SCALE}
            roughness={0.86}
            metalness={0.04}
          />
        </instancedMesh>
        <mesh position={[0, 0.055, 4.7]} frustumCulled={false} receiveShadow>
          <boxGeometry args={[3.4, 0.06, 3.8]} />
          <meshStandardMaterial
            color={carpetColor}
            roughnessMap={carpetPBR.roughnessMap}
            normalMap={carpetPBR.normalMap}
            normalScale={CARPET_NORMAL_SCALE}
            roughness={0.86}
            metalness={0.04}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Fourth Umpire, Match Referee & Reserve Ball Canopy Shelter seated between Home & Away dugouts.
 */
function FourthUmpireShelter({
  venue,
  angleDeg,
  isNight,
}: {
  venue: VenueConfig;
  angleDeg: number;
  isNight: boolean;
}) {
  const th = (angleDeg * Math.PI) / 180;
  const [px, , pz] = ovalPoint(-1.75, th, 0, venue);
  const rotY = Math.atan2(-px, -pz);
  const apronPBR = useMemo(() => getTrackApronPBR(), []);
  const seatGeom = useMemo(() => getDugoutBucketSeatGeometry(), []);
  const leatherPBR = useMemo(() => getDugoutLeatherPBR(), []);

  return (
    <group position={[px, 0, pz]} rotation={[0, rotY, 0]} name="fourth-umpire-desk">
      <mesh position={[0, 0.07, 0]} frustumCulled={false} receiveShadow>
        <boxGeometry args={[4.2, 0.14, 2.3]} />
        <meshStandardMaterial
          map={apronPBR.map}
          roughnessMap={apronPBR.roughnessMap}
          normalMap={apronPBR.normalMap}
          color="#1e293b"
          roughness={0.84}
        />
      </mesh>
      {/* Match Officials' Desk + Glowing Timing Monitor */}
      <mesh position={[0, 0.54, 0.42]} frustumCulled={false} castShadow>
        <boxGeometry args={[3.2, 0.82, 0.68]} />
        <meshStandardMaterial color="#0f172a" roughness={0.48} metalness={0.38} />
      </mesh>
      <mesh position={[0, 1.06, 0.36]} rotation={[-0.25, 0, 0]} frustumCulled={false}>
        <boxGeometry args={[0.48, 0.28, 0.03]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0ea5e9"
          emissiveIntensity={isNight ? 1.0 : 0.2}
        />
      </mesh>
      {/* 3 Officials' Contoured Chairs */}
      {[-0.95, 0, 0.95].map((cx) => (
        <mesh
          key={cx}
          geometry={seatGeom}
          position={[cx, 0.14, -0.32]}
          frustumCulled={false}
          castShadow
        >
          <meshStandardMaterial
            color="#1e293b"
            roughnessMap={leatherPBR.roughnessMap}
            normalMap={leatherPBR.normalMap}
            roughness={0.44}
          />
        </mesh>
      ))}
      <mesh position={[0, 2.06, 0.05]} rotation={[0.12, 0, 0]} frustumCulled={false} castShadow>
        <boxGeometry args={[4.0, 0.07, 2.2]} />
        <meshPhysicalMaterial
          color="#cbd5e1"
          roughness={0.16}
          clearcoat={0.9}
          transparent
          opacity={0.46}
        />
      </mesh>
      {[-1.82, 1.82].map((sx) => (
        <mesh key={sx} position={[sx, 1.06, -0.82]} frustumCulled={false} castShadow>
          <cylinderGeometry args={[0.042, 0.045, 2.02, 8]} />
          <meshStandardMaterial color="#64748b" roughness={0.34} metalness={0.82} />
        </mesh>
      ))}
    </group>
  );
}

export function StadiumPavilionAndDugouts({
  venue,
  timeOfDay,
  activeMatch,
}: StadiumPavilionAndDugoutsProps) {
  const isNight = timeOfDay === 'night';
  const mainPavStand =
    venue.stands.find((s) => s.isMainPavilion) ?? venue.stands[0];
  const pavAngleDeg = (((mainPavStand?.centerAngleDeg ?? 0) % 360) + 360) % 360;
  const isWestPavilion = Math.abs(pavAngleDeg - 270) < 35;
  const isSouthPavilion = Math.abs(pavAngleDeg - 180) < 35;

  const homeCode: IplTeamCode = activeMatch?.homeTeam ?? venue.homeTeam ?? 'GT';
  const fallbackAway: IplTeamCode = homeCode === 'MI' ? 'CSK' : 'MI';
  const awayCode: IplTeamCode = activeMatch?.awayTeam ?? fallbackAway;
  const homeTeam = IPL_2027_TEAMS[homeCode];
  const awayTeam = IPL_2027_TEAMS[awayCode];

  const homeDugoutDeg = isSouthPavilion ? 199 : isWestPavilion ? 254 : -18;
  const awayDugoutDeg = isSouthPavilion ? 161 : isWestPavilion ? 286 : 18;
  const fourthUmpireDeg = isSouthPavilion ? 171 : isWestPavilion ? 277 : 9.5;

  const apronPBR = useMemo(() => getTrackApronPBR(), []);

  const boundaryTrackGeom = useMemo(
    () => buildOvalTrackRingGeometry(-3.75, -0.32, 0.085, venue, 160),
    [venue]
  );
  const trackLineInnerGeom = useMemo(
    () => buildOvalTrackRingGeometry(-3.62, -3.52, 0.115, venue, 160),
    [venue]
  );
  const trackLineOuterGeom = useMemo(
    () => buildOvalTrackRingGeometry(-0.6, -0.5, 0.115, venue, 160),
    [venue]
  );

  useEffect(() => {
    return () => {
      boundaryTrackGeom.dispose();
      trackLineInnerGeom.dispose();
      trackLineOuterGeom.dispose();
    };
  }, [boundaryTrackGeom, trackLineInnerGeom, trackLineOuterGeom]);

  const pavTitle = mainPavStand?.shortName || venue.ends.north;

  return (
    <group name="stadium-pavilions-dugouts-and-tunnels">
      {/* 360° Textured EPDM Synthetic Boundary Perimeter Walking Track & Players' Apron */}
      <mesh geometry={boundaryTrackGeom} frustumCulled={false} receiveShadow>
        <meshStandardMaterial
          map={apronPBR.map}
          roughnessMap={apronPBR.roughnessMap}
          normalMap={apronPBR.normalMap}
          normalScale={TRACK_NORMAL_SCALE}
          color="#355846"
          roughness={0.92}
          metalness={0.02}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>
      <mesh geometry={trackLineInnerGeom} frustumCulled={false} receiveShadow>
        <meshStandardMaterial color="#dce4ee" roughness={0.85} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      <mesh geometry={trackLineOuterGeom} frustumCulled={false} receiveShadow>
        <meshStandardMaterial color="#dce4ee" roughness={0.85} polygonOffset polygonOffsetFactor={-3} />
      </mesh>

      {/* North & South Sight-Screen Terraces & Players' Pavilion Walk-Out Stairways */}
      <SightScreenGantryAndTunnel
        venue={venue}
        angleDeg={0}
        isMainPavilion={!isSouthPavilion && !isWestPavilion}
        isNight={isNight}
        carpetColor={isSouthPavilion ? '#8c2327' : homeTeam.primaryColor3D}
        accentColor={homeTeam.accentColor3D}
        pavilionTitle={pavTitle}
      />
      <SightScreenGantryAndTunnel
        venue={venue}
        angleDeg={180}
        isMainPavilion={isSouthPavilion}
        isNight={isNight}
        carpetColor={isSouthPavilion ? homeTeam.primaryColor3D : '#8c2327'}
        accentColor={homeTeam.accentColor3D}
        pavilionTitle={pavTitle}
      />

      {/* Eden Gardens B.C. Roy Club House West Players' Walk-Out Tunnel & Brass Bell Stand */}
      {isWestPavilion && (
        <>
          <WestClubhousePlayerTunnel
            venue={venue}
            angleDeg={270}
            carpetColor={homeTeam.primaryColor3D}
            accentColor={homeTeam.accentColor3D}
            isNight={isNight}
          />
          <EdenBrassBellStand venue={venue} />
        </>
      )}

      {/* Home & Away Covered 22-Seat Quilted-Leather IPL Team Dugouts */}
      <CoveredTeamDugout
        venue={venue}
        angleDeg={homeDugoutDeg}
        teamName={`${homeTeam.shortName}`}
        roleLabel="Home Team Dugout"
        primaryColor={homeTeam.primaryColor3D}
        accentColor={homeTeam.accentColor3D}
        isNight={isNight}
      />
      <CoveredTeamDugout
        venue={venue}
        angleDeg={awayDugoutDeg}
        teamName={`${awayTeam.shortName}`}
        roleLabel="Visiting Team Dugout"
        primaryColor={awayTeam.primaryColor3D}
        accentColor={awayTeam.accentColor3D}
        isNight={isNight}
      />

      {/* Fourth Umpire & Match Referee Technical Shelter */}
      <FourthUmpireShelter venue={venue} angleDeg={fourthUmpireDeg} isNight={isNight} />
    </group>
  );
}
