import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ovalPoint } from '../../data/stadiums/seatGenerator';
import { createStadiumCampusGroundMaterial } from '../../utils/stadiumShaders';
import type { TimeOfDay, VenueConfig } from '../../types/venue';

interface StadiumAtmosphereProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
}

const VOLUMETRIC_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying float vViewDepth;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vViewDepth = -mvPos.z;
    vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_FRAGMENT = /* glsl */ `
  uniform vec3 uColorCore;
  uniform vec3 uColorEdge;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying float vViewDepth;

  void main() {
    // Soft cylindrical edge falloff (delicate humid air scatter, zero harsh cone walls)
    float fresnel = pow(abs(dot(vNormalView, vViewDir)), 2.45);
    float camDistFade = smoothstep(18.0, 65.0, vViewDepth);
    // Physically inspired axial attenuation: brightest near the LED lens (vUv.y ~ 1), diffusing toward turf
    float nearSource = smoothstep(1.0, 0.88, vUv.y);
    float axialFalloff = pow(smoothstep(0.0, 0.92, vUv.y), 1.65);
    // Subtle drifting humid stadium air density modulation
    float mist = 0.84 + 0.16 * sin(vWorldPos.x * 0.055 + uTime * 0.35) * cos(vWorldPos.z * 0.055 - uTime * 0.28 + vWorldPos.y * 0.07);
    vec3 col = mix(uColorEdge, uColorCore, pow(vUv.y, 1.4));
    float alpha = fresnel * camDistFade * nearSource * axialFalloff * mist * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

// Soft circular Gaussian bokeh particles drifting through the illuminated night air (ZERO squares)
const MOTES_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    // Gentle thermal air drift inside the stadium bowl
    pos.x += sin(uTime * 0.22 + aPhase) * 1.4;
    pos.y += sin(uTime * 0.17 + aPhase * 1.37) * 0.85;
    pos.z += cos(uTime * 0.19 + aPhase * 0.83) * 1.4;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(12.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (190.0 / dist), 1.5, 11.0);
    // Subtle shimmer as particles drift through overlapping floodlight cones
    float twinkle = 0.55 + 0.45 * sin(uTime * 1.15 + aPhase * 3.1);
    float distFade = smoothstep(320.0, 45.0, dist);
    vAlpha = twinkle * distFade;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const MOTES_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uBaseOpacity;
  varying float vAlpha;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float r2 = dot(centered, centered);
    if (r2 > 0.25) discard;
    // Smooth Gaussian circular light scatter falloff
    float softCircle = exp(-r2 * 18.0);
    gl_FragColor = vec4(uColor, softCircle * vAlpha * uBaseOpacity);
  }
`;

function createWarmPromenadeRingGeometry(venue: VenueConfig): THREE.BufferGeometry {
  const rIn = venue.architecture.roofOuterRadialOffset + 2.0;
  const rOut = venue.architecture.roofOuterRadialOffset + 32.0;
  const y = -venue.architecture.podiumHeightMeters + 0.25;
  const segs = 128;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const th = u * Math.PI * 2;
    const [x0, , z0] = ovalPoint(rIn, th, y, venue);
    const [x1, , z1] = ovalPoint(rOut, th, y, venue);
    positions.push(x0, y, z0, x1, y, z1);
    uvs.push(u, 0, u, 1);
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

function createPromenadeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Subtle localized warm-champagne streetlamp pools instead of a loud solid orange ring
  for (let i = 0; i < 4; i++) {
    const cx = (i + 0.5) * 64;
    const pool = ctx.createRadialGradient(cx, 38, 2, cx, 42, 46);
    pool.addColorStop(0.0, 'rgba(252, 211, 77, 0.44)');
    pool.addColorStop(0.45, 'rgba(245, 180, 68, 0.16)');
    pool.addColorStop(1.0, 'rgba(245, 180, 68, 0.0)');
    ctx.fillStyle = pool;
    ctx.fillRect(cx - 46, 0, 92, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(10, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a realistic optical floodlight corona with soft radial scatter
 * and subtle horizontal anamorphic lens flare streak.
 */
function createLightCoronaTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft outer atmospheric scattering halo
  const halo = ctx.createRadialGradient(half, half, 2, half, half, half);
  halo.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  halo.addColorStop(0.12, 'rgba(232, 244, 255, 0.62)');
  halo.addColorStop(0.35, 'rgba(186, 218, 255, 0.22)');
  halo.addColorStop(0.7, 'rgba(130, 178, 240, 0.05)');
  halo.addColorStop(1.0, 'rgba(100, 150, 220, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal anamorphic stadium optical streak
  const streak = ctx.createLinearGradient(0, half, size, half);
  streak.addColorStop(0.0, 'rgba(190, 224, 255, 0)');
  streak.addColorStop(0.32, 'rgba(218, 238, 255, 0.14)');
  streak.addColorStop(0.5, 'rgba(255, 255, 255, 0.42)');
  streak.addColorStop(0.68, 'rgba(218, 238, 255, 0.14)');
  streak.addColorStop(1.0, 'rgba(190, 224, 255, 0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, half - 4, size, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createAtmosphericMotesGeometry(venue: VenueConfig): THREE.BufferGeometry {
  const count = 360;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  const maxRx = venue.field.semiMinorX + venue.architecture.roofInnerRadialOffset;
  const maxRz = venue.field.semiMajorZ + venue.architecture.roofInnerRadialOffset;
  const maxY = venue.architecture.roofInnerHeightY + 4;

  let seed = 73319;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    // Bias particles toward the upper illuminated air cone & perimeter floodlight zones
    const rFactor = Math.pow(rand(), 0.58);
    const x = Math.sin(theta) * maxRx * rFactor;
    const z = -Math.cos(theta) * maxRz * rFactor;
    const y = 5 + Math.pow(rand(), 0.72) * (maxY - 5);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    sizes[i] = 1.8 + rand() * 3.8;
    phases[i] = rand() * Math.PI * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  return geom;
}

let sharedCoronaTex: THREE.CanvasTexture | null = null;
let sharedPromenadeTex: THREE.CanvasTexture | null = null;

function getSharedCoronaTexture(): THREE.CanvasTexture {
  if (!sharedCoronaTex) sharedCoronaTex = createLightCoronaTexture();
  return sharedCoronaTex;
}

function getSharedPromenadeTexture(): THREE.CanvasTexture {
  if (!sharedPromenadeTex) sharedPromenadeTex = createPromenadeGlowTexture();
  return sharedPromenadeTex;
}

export function StadiumAtmosphere({ venue, timeOfDay }: StadiumAtmosphereProps) {
  const isNight = timeOfDay === 'night';
  const isTowerVenue = venue.floodlightStyle !== 'roof-ring-360';
  const isSixMast = venue.floodlightStyle === 'six-mast-towers';
  const towerCount = isSixMast ? 6 : 4;
  const beamsRef = useRef<THREE.InstancedMesh>(null);
  const bollardsRef = useRef<THREE.InstancedMesh>(null);

  const volumetricMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_VERTEX,
        fragmentShader: VOLUMETRIC_FRAGMENT,
        uniforms: {
          uColorCore: { value: new THREE.Color('#f4f9ff') },
          uColorEdge: { value: new THREE.Color('#b8d4f8') },
          uOpacity: { value: isTowerVenue ? 0.068 : 0.042 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [isTowerVenue]
  );

  const motesMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: MOTES_VERTEX,
        fragmentShader: MOTES_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color('#e6f2ff') },
          uBaseOpacity: { value: 0.24 },
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  );

  const motesGeom = useMemo(() => createAtmosphericMotesGeometry(venue), [venue]);
  const coronaTex = useMemo(() => getSharedCoronaTexture(), []);
  const promenadeGeom = useMemo(() => createWarmPromenadeRingGeometry(venue), [venue]);
  const promenadeTex = useMemo(() => getSharedPromenadeTexture(), []);

  // Clean, zero-building stadium campus & entrance plaza ground plane
  const terrainMat = useMemo(() => createStadiumCampusGroundMaterial(venue), [venue]);

  useEffect(() => {
    const nightVal = isNight ? 1.0 : 0.0;
    const fogHex = isNight ? '#091122' : '#6fa4d8';
    terrainMat.uniforms.uIsNight.value = nightVal;
    terrainMat.uniforms.uFogColor.value.set(fogHex);
  }, [isNight, terrainMat]);

  useEffect(() => {
    return () => {
      terrainMat.dispose();
    };
  }, [terrainMat]);

  useEffect(() => {
    return () => {
      motesGeom.dispose();
      promenadeGeom.dispose();
    };
  }, [motesGeom, promenadeGeom]);

  // Compute floodlight corona sprite positions matching the venue's floodlight rig
  const coronaPositions = useMemo(() => {
    const { roofInnerRadialOffset, roofOuterRadialOffset, roofInnerHeightY } =
      venue.architecture;
    const pts: [number, number, number][] = [];
    if (isTowerVenue) {
      const degs = isSixMast ? [30, 90, 150, 210, 270, 330] : [45, 135, 225, 315];
      const mastH = isSixMast ? 58.0 : 60.5;
      const rOff = isSixMast ? 7.5 : 8.0;
      for (const deg of degs) {
        const theta = (deg * Math.PI) / 180;
        pts.push(ovalPoint(roofOuterRadialOffset + rOff, theta, mastH, venue));
      }
    } else {
      const podCount = 24;
      for (let i = 0; i < podCount; i++) {
        const theta = (i / podCount) * Math.PI * 2;
        pts.push(ovalPoint(roofInnerRadialOffset - 0.8, theta, roofInnerHeightY - 0.8, venue));
      }
    }
    return pts;
  }, [venue, isTowerVenue, isSixMast]);

  // Keep ShaderMaterials & BufferGeometries safe across React 19 StrictMode simulated remounts

  // Animate subtle atmospheric air drift in volumetric beams and light particles
  useFrame((state) => {
    if (!isNight) return;
    const t = state.clock.elapsedTime;
    volumetricMat.uniforms.uTime.value = t;
    motesMat.uniforms.uTime.value = t;
  });

  // Volumetric floodlight beams
  useEffect(() => {
    const mesh = beamsRef.current;
    if (!mesh) return;
    const { roofInnerRadialOffset, roofOuterRadialOffset, roofInnerHeightY } =
      venue.architecture;
    const dummy = new THREE.Object3D();
    const beamCount = isTowerVenue ? towerCount : 32;
    const up = new THREE.Vector3(0, 1, 0);
    const towerDegs = isSixMast ? [30, 90, 150, 210, 270, 330] : [45, 135, 225, 315];

    for (let i = 0; i < beamCount; i++) {
      const theta = isTowerVenue
        ? (towerDegs[i] * Math.PI) / 180
        : (i / beamCount) * Math.PI * 2;
      const start = isTowerVenue
        ? new THREE.Vector3(
            ...ovalPoint(
              roofOuterRadialOffset + (isSixMast ? 7.5 : 8),
              theta,
              isSixMast ? 58 : 60,
              venue
            )
          )
        : new THREE.Vector3(
            ...ovalPoint(roofInnerRadialOffset - 0.8, theta, roofInnerHeightY - 1.0, venue)
          );
      const target = new THREE.Vector3(
        Math.sin(theta) * (isTowerVenue ? 10 : 24),
        0,
        -Math.cos(theta) * (isTowerVenue ? 12 : 30)
      );
      const dir = target.clone().sub(start);
      const length = dir.length() * 0.85;
      const mid = start.clone().addScaledVector(dir.normalize(), length * 0.5);

      dummy.position.copy(mid);
      dummy.quaternion.setFromUnitVectors(up, dir.clone().negate());
      dummy.scale.set(isTowerVenue ? 2.1 : 1.15, length / 60, isTowerVenue ? 2.1 : 1.15);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [venue, isNight, isTowerVenue, isSixMast, towerCount]);

  // Populate stadium entrance promenade bollards (zero surrounding buildings / city blocks)
  useEffect(() => {
    if (!bollardsRef.current) return;
    const dummy = new THREE.Object3D();
    const bollardCount = 56;
    const bollardR = venue.architecture.roofOuterRadialOffset + 15;
    for (let i = 0; i < bollardCount; i++) {
      const theta = (i / bollardCount) * Math.PI * 2;
      const [bx, , bz] = ovalPoint(bollardR, theta, 0, venue);
      dummy.position.set(bx, 1.3, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardsRef.current.setMatrixAt(i, dummy.matrix);
    }
    bollardsRef.current.instanceMatrix.needsUpdate = true;
  }, [venue]);

  return (
    <group name="stadium-atmosphere">
      {/* Clean Stadium Campus & Entrance Apron (no surrounding buildings, zero RAM waste) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -venue.architecture.podiumHeightMeters - 0.05, 0]}
        material={terrainMat}
        receiveShadow
      >
        <circleGeometry args={[760, 72]} />
      </mesh>

      {/* Subtle Localized Streetlamp Light Pools on Exterior Promenade */}
      {isNight && (
        <mesh geometry={promenadeGeom}>
          <meshBasicMaterial
            map={promenadeTex}
            transparent
            opacity={0.28}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Custom GLSL Volumetric Floodlight Shafts with Drifting Humid Air Density */}
      {isNight && (
        <instancedMesh
          key={`beams-${venue.venueId}-${towerCount}`}
          ref={beamsRef}
          args={[undefined, undefined, isTowerVenue ? towerCount : 32]}
          material={volumetricMat}
          frustumCulled={false}
        >
          <coneGeometry args={[15.5, 60, 16, 1, true]} />
        </instancedMesh>
      )}

      {/* Optical Floodlight Coronas & Subtle Anamorphic Lens Flares */}
      {isNight &&
        coronaPositions.map((pos, idx) => (
          <sprite
            key={`corona-${idx}`}
            position={pos}
            scale={isTowerVenue ? [34, 24, 1] : [13.5, 9.5, 1]}
          >
            <spriteMaterial
              map={coronaTex}
              transparent
              opacity={isTowerVenue ? 0.85 : 0.56}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </sprite>
        ))}

      {/* Soft Circular Gaussian Atmospheric Light Particles Drifting in the Floodlight Cones */}
      {isNight && (
        <points
          name="atmospheric-light-motes"
          geometry={motesGeom}
          material={motesMat}
          frustumCulled={false}
        />
      )}

      {/* Warm Amber Illuminated Podium Promenade Bollards (Stadium Entrance Perimeter Only) */}
      <instancedMesh ref={bollardsRef} args={[undefined, undefined, 56]}>
        <cylinderGeometry args={[0.35, 0.45, 2.2, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive={isNight ? '#f59e0b' : '#000000'}
          emissiveIntensity={isNight ? 2.4 : 0}
          toneMapped={!isNight}
        />
      </instancedMesh>
    </group>
  );
}
