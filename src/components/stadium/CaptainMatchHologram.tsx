import { type MutableRefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { IPL_2027_TEAMS } from '../../data/ipl2027/teams';
import { getMatchesForVenue } from '../../data/ipl2027/schedule';
import type {
  CameraStage,
  IplMatchFixture,
  IplTeamCode,
  IplTeamInfo,
  TimeOfDay,
  VenueConfig,
} from '../../types/venue';

interface CaptainMatchHologramProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  cameraStage: CameraStage;
  activeMatch?: IplMatchFixture | null;
}

// Module-level texture cache for captain RGBA cutouts so switching views/matches never re-fetches
const captainTextureCache = new Map<string, THREE.Texture>();
const textureLoader = new THREE.TextureLoader();

function getCaptainCutoutTexture(url: string): THREE.Texture {
  const existing = captainTextureCache.get(url);
  if (existing) return existing;

  const tex = textureLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  captainTextureCache.set(url, tex);
  return tex;
}

const HOLO_WIDTH = 18.5;
const HOLO_HEIGHT = 20.0;
const BASE_HOVER_Y = 5.0;

const HOLO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HOLO_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uHoloCyan;
  uniform vec3 uTeamAccent;
  uniform float uTime;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    vec2 sampleUv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
    vec4 tex = texture2D(uMap, sampleUv);
    if (tex.a < 0.035) discard;

    // 4-tap silhouette edge detector for crisp outer holographic rim
    vec2 texel = vec2(0.0030, 0.0026);
    float aL = texture2D(uMap, clamp(sampleUv - vec2(texel.x, 0.0), 0.0, 1.0)).a;
    float aR = texture2D(uMap, clamp(sampleUv + vec2(texel.x, 0.0), 0.0, 1.0)).a;
    float aD = texture2D(uMap, clamp(sampleUv - vec2(0.0, texel.y), 0.0, 1.0)).a;
    float aU = texture2D(uMap, clamp(sampleUv + vec2(0.0, texel.y), 0.0, 1.0)).a;
    float silhouetteEdge = clamp(abs(aR - aL) + abs(aU - aD), 0.0, 1.0);

    // Smooth waist-up dissolve right above the floating emitter ring
    float waistFade = smoothstep(0.01, 0.13, vUv.y);

    // Preserve natural skin tones while deepening original jersey/kit colors
    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    float skinWarmth = clamp((tex.r - tex.b) * 3.2, 0.0, 1.0) * clamp((tex.r - tex.g) * 4.0 + 0.35, 0.0, 1.0);
    float skinMask = skinWarmth * smoothstep(0.04, 0.16, lum) * (1.0 - smoothstep(0.68, 0.92, lum));

    vec3 skinCol = tex.rgb * 1.02;
    vec3 gray = vec3(lum);
    vec3 satRgb = max(mix(gray, tex.rgb, 1.32), vec3(0.0));
    vec3 deepKitCol = pow(max(satRgb, vec3(1e-4)), vec3(1.16)) * 0.78;
    vec3 richOrigCol = mix(deepKitCol, skinCol, skinMask);

    // Clean, subtle holographic scanline shimmer & outer contour accent
    float scanFine = mix(0.955 + 0.045 * sin(vUv.y * 230.0 - uTime * 3.0), 1.0, skinMask * 0.55);
    vec3 rimAccent = mix(uHoloCyan, uTeamAccent, 0.35) * (silhouetteEdge * 0.34);

    vec3 finalCol;
    float finalAlpha;
    if (gl_FrontFacing) {
      finalCol = richOrigCol * scanFine + rimAccent;
      finalAlpha = tex.a * waistFade * 0.74 * uOpacity;
    } else {
      // Translucent back projection so both separate captains stay clearly visible from every angle
      finalCol = (richOrigCol * 0.82 * scanFine) + rimAccent * 1.1;
      finalAlpha = tex.a * waistFade * 0.56 * uOpacity;
    }

    if (finalAlpha < 0.02) discard;
    gl_FragColor = vec4(finalCol, clamp(finalAlpha, 0.0, 0.96));
    #include <colorspace_fragment>
  }
`;

const EMITTER_RING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EMITTER_RING_FRAGMENT = /* glsl */ `
  uniform vec3 uHoloCyan;
  uniform vec3 uTeamAccent;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.14) discard;

    float outerRing = smoothstep(0.055, 0.0, abs(r - 0.90));
    float midRing = smoothstep(0.045, 0.0, abs(r - 0.64));
    float innerGlow = (1.0 - smoothstep(0.18, 0.92, r)) * 0.22;
    float angle = atan(p.y, p.x);
    float ticks = smoothstep(0.55, 0.95, sin(angle * 24.0 + uTime * 2.0)) * smoothstep(0.08, 0.0, abs(r - 0.78)) * 0.45;

    vec3 ringCol = mix(uHoloCyan, uTeamAccent, 0.35);
    vec3 col = ringCol * (0.9 * outerRing + 0.68 * midRing + ticks + innerGlow);
    float alpha = clamp((outerRing * 0.8 + midRing * 0.52 + ticks * 0.45 + innerGlow) * 0.62 * uOpacity, 0.0, 0.72);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

function createCaptainTagTexture(
  captainName: string,
  teamCode: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 96);

  ctx.fillStyle = 'rgba(4, 10, 22, 0.90)';
  ctx.fillRect(8, 12, 496, 72);
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 12, 496, 72);

  ctx.fillStyle = accentHex;
  ctx.fillRect(8, 12, 10, 72);
  ctx.fillRect(494, 12, 10, 72);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${captainName.toUpperCase()}  ·  ${teamCode}`, 256, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FlatCaptainHoloUnitProps {
  team: IplTeamInfo;
  planeGeom: THREE.BufferGeometry;
  zPos: number;
  baseRotationY: number;
  visibilityRef: MutableRefObject<number>;
  phaseOffset: number;
}

function FlatCaptainHoloUnit({
  team,
  planeGeom,
  zPos,
  baseRotationY,
  visibilityRef,
  phaseOffset,
}: FlatCaptainHoloUnitProps) {
  const groupRef = useRef<THREE.Group>(null);
  const tagMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const captainTex = useMemo(() => getCaptainCutoutTexture(team.captainUrl), [team.captainUrl]);
  const tagTex = useMemo(
    () => createCaptainTagTexture(team.captainName, team.code, team.bannerAccentHex),
    [team.captainName, team.code, team.bannerAccentHex]
  );

  const holoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HOLO_VERTEX,
        fragmentShader: HOLO_FRAGMENT,
        uniforms: {
          uMap: { value: captainTex },
          uHoloCyan: { value: new THREE.Color('#38bdf8') },
          uTeamAccent: { value: new THREE.Color(team.bannerAccentHex) },
          uTime: { value: 0 },
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        toneMapped: false,
      }),
    [captainTex, team.bannerAccentHex]
  );

  const emitterRingMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EMITTER_RING_VERTEX,
        fragmentShader: EMITTER_RING_FRAGMENT,
        uniforms: {
          uHoloCyan: { value: new THREE.Color('#38bdf8') },
          uTeamAccent: { value: new THREE.Color(team.bannerAccentHex) },
          uTime: { value: 0 },
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        toneMapped: false,
      }),
    [team.bannerAccentHex]
  );

  useEffect(() => {
    holoMat.uniforms.uMap.value = captainTex;
    holoMat.uniforms.uTeamAccent.value.set(team.bannerAccentHex);
    emitterRingMat.uniforms.uTeamAccent.value.set(team.bannerAccentHex);
  }, [captainTex, team.bannerAccentHex, holoMat, emitterRingMat]);

  useEffect(() => {
    return () => {
      tagTex.dispose();
      holoMat.dispose();
      emitterRingMat.dispose();
    };
  }, [tagTex, holoMat, emitterRingMat]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const vis = visibilityRef.current;
    const t = state.clock.elapsedTime + phaseOffset;
    const cam = state.camera;

    holoMat.uniforms.uTime.value = t;
    holoMat.uniforms.uOpacity.value = vis;
    emitterRingMat.uniforms.uTime.value = t;
    emitterRingMat.uniforms.uOpacity.value = vis;

    if (tagMatRef.current) {
      tagMatRef.current.opacity = 0.9 * vis;
    }

    if (groupRef.current) {
      // Independent gentle levitation so both captains read as two separate holograms
      groupRef.current.position.y = BASE_HOVER_Y + Math.sin(t * 1.35) * 0.2;

      // Subtle in-place yaw assist from East/West square stands so neither 2D plane goes edge-on
      const isEastWest = Math.abs(cam.position.x) > Math.abs(cam.position.z);
      const targetYawOffset = isEastWest
        ? 0.45 * Math.sign(cam.position.x * (cam.position.z >= 0 ? 1 : -1) || 1)
        : 0;
      groupRef.current.rotation.y = THREE.MathUtils.damp(
        groupRef.current.rotation.y,
        baseRotationY + targetYawOffset,
        4.5,
        dt
      );
    }
  });

  return (
    <group
      ref={groupRef}
      position={[0, BASE_HOVER_Y, zPos]}
      rotation={[0, baseRotationY, 0]}
      name={`captain-hologram-${team.code}`}
    >
      {/* Flat 2D Translucent Waist-Up Captain Plane */}
      <mesh
        geometry={planeGeom}
        material={holoMat}
        frustumCulled={false}
        raycast={() => null}
        renderOrder={9}
      />

      {/* Dedicated Floating Holographic Waist Emitter Ring */}
      <mesh
        position={[0, 0.22, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={emitterRingMat}
        frustumCulled={false}
        raycast={() => null}
        renderOrder={6}
      >
        <planeGeometry args={[14.5, 10.5]} />
      </mesh>

      {/* Dedicated Floating Captain Nameplate */}
      <mesh
        position={[0, -0.95, 0.12]}
        frustumCulled={false}
        raycast={() => null}
        renderOrder={10}
      >
        <planeGeometry args={[10.8, 2.02]} />
        <meshBasicMaterial
          ref={tagMatRef}
          map={tagTex}
          transparent
          opacity={0.9}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Two Separate Flat 2D Translucent Captain Holograms Hovering Back-to-Back on the Pitch:
 * - Never merged: Home Captain sits at `z = -7.6m` (facing North), Away Captain sits at
 *   `z = +7.6m` (facing South), leaving a clean air gap above center pitch (`z = 0`).
 * - Each captain has its own floating waist emitter disc, nameplate, and gentle levitation phase.
 * - `DoubleSide` clean back projection ensures both separate captains stay visible from every angle.
 * - Automatically fades out in Section Focus (`block`) so seats are never obstructed.
 */
export function CaptainMatchHologram({
  venue,
  cameraStage,
  activeMatch,
}: CaptainMatchHologramProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const visibilityRef = useRef(1.0);

  const { homeTeam, awayTeam } = useMemo(() => {
    if (activeMatch) {
      return {
        homeTeam: IPL_2027_TEAMS[activeMatch.homeTeam],
        awayTeam: IPL_2027_TEAMS[activeMatch.awayTeam],
      };
    }
    const firstVenueMatch = getMatchesForVenue(venue.venueId)[0];
    if (firstVenueMatch) {
      return {
        homeTeam: IPL_2027_TEAMS[firstVenueMatch.homeTeam],
        awayTeam: IPL_2027_TEAMS[firstVenueMatch.awayTeam],
      };
    }
    const homeCode: IplTeamCode = venue.homeTeam ?? 'GT';
    const awayCode: IplTeamCode = homeCode === 'MI' ? 'GT' : 'MI';
    return {
      homeTeam: IPL_2027_TEAMS[homeCode],
      awayTeam: IPL_2027_TEAMS[awayCode],
    };
  }, [activeMatch, venue.venueId, venue.homeTeam]);

  // Shared flat 2D waist-up plane geometry (origin at waist bottom y = 0)
  const planeGeom = useMemo(() => {
    const geom = new THREE.PlaneGeometry(HOLO_WIDTH, HOLO_HEIGHT);
    geom.translate(0, HOLO_HEIGHT / 2, 0);
    return geom;
  }, []);

  useEffect(() => {
    return () => {
      planeGeom.dispose();
    };
  }, [planeGeom]);

  useFrame(({ camera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    let targetVis = 1.0;
    let lambda = 6.5;

    if (cameraStage === 'block') {
      targetVis = 0.0;
      lambda = 11.0;
    } else if (cameraStage === 'seat') {
      targetVis = 1.0;
      lambda = 6.5;
    } else {
      const dist = Math.hypot(camera.position.x, camera.position.z);
      targetVis = THREE.MathUtils.smoothstep(dist, 26, 46);
      lambda = 7.0;
    }

    visibilityRef.current = THREE.MathUtils.damp(
      visibilityRef.current,
      targetVis,
      lambda,
      dt
    );

    if (rootGroupRef.current) {
      rootGroupRef.current.visible = visibilityRef.current >= 0.015;
    }
  });

  return (
    <group ref={rootGroupRef} name="pitch-captain-holograms">
      {/* Separate Hologram 1: Home Captain above North half of pitch facing North (-Z) */}
      <FlatCaptainHoloUnit
        team={homeTeam}
        planeGeom={planeGeom}
        zPos={-7.6}
        baseRotationY={Math.PI}
        visibilityRef={visibilityRef}
        phaseOffset={0}
      />

      {/* Separate Hologram 2: Away Captain above South half of pitch facing South (+Z) */}
      <FlatCaptainHoloUnit
        team={awayTeam}
        planeGeom={planeGeom}
        zPos={7.6}
        baseRotationY={0}
        visibilityRef={visibilityRef}
        phaseOffset={1.6}
      />
    </group>
  );
}
