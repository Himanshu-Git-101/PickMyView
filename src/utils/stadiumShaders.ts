import * as THREE from 'three';
import type { VenueConfig } from '../types/venue';

/**
 * Cycle 2 — Custom GLSL Shader & Micro-Detail Enhancers (`onBeforeCompile`).
 * All enhancers:
 * - Set explicit `customProgramCacheKey` to prevent WebGLProgram cache collisions
 * - Compute `vPmvWorldPos` directly (never relying on conditional Three.js `worldPosition`)
 * - Account for `#ifdef USE_INSTANCING` cleanly
 * - Return live uniform handles so Day/Night toggles require zero shader recompilation
 */

const GLSL_NOISE_COMMON = /* glsl */ `
float pmvHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float pmvNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = pmvHash21(i);
  float b = pmvHash21(i + vec2(1.0, 0.0));
  float c = pmvHash21(i + vec2(0.0, 1.0));
  float d = pmvHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float pmvFbm2(vec2 p) {
  float value = 0.0;
  value += 0.55 * pmvNoise2(p);
  p = p * 2.03 + vec2(17.1, 31.7);
  value += 0.30 * pmvNoise2(p);
  p = p * 2.01 + vec2(43.3, 11.9);
  value += 0.15 * pmvNoise2(p);
  return value;
}
`;

function injectWorldPosVertex(shader: THREE.WebGLProgramParametersWithUniforms, includeLocal = false) {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <common>',
    /* glsl */ `
    #include <common>
    varying vec3 vPmvWorldPos;
    ${includeLocal ? 'varying vec3 vPmvLocalPos;' : ''}
    `
  );

  shader.vertexShader = shader.vertexShader.replace(
    '#include <project_vertex>',
    /* glsl */ `
    #include <project_vertex>
    vec4 pmvWPos = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      pmvWPos = instanceMatrix * pmvWPos;
    #endif
    pmvWPos = modelMatrix * pmvWPos;
    vPmvWorldPos = pmvWPos.xyz;
    ${includeLocal ? 'vPmvLocalPos = position;' : ''}
    `
  );
}

export interface TurfShaderHandle {
  uniforms: {
    uIsNight: { value: number };
    uMowerBandWidth: { value: number };
  };
}

/**
 * Outfield Bermuda turf shader:
 * - Infinite-resolution world-space micro-blade & organic FBM chlorophyll variation
 * - View-dependent anisotropic grass-blade lay sheen along cylinder-mower stripes
 * - Grazing-angle botanical Fresnel velvet sheen
 */
export function applyTurfAnisotropicShader(
  material: THREE.MeshStandardMaterial
): TurfShaderHandle {
  const uniforms = {
    uIsNight: { value: 1.0 },
    uMowerBandWidth: { value: 6.2 },
  };

  material.customProgramCacheKey = () => 'pmv-turf-aniso-v3';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIsNight = uniforms.uIsNight;
    shader.uniforms.uMowerBandWidth = uniforms.uMowerBandWidth;

    injectWorldPosVertex(shader, false);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uIsNight;
      uniform float uMowerBandWidth;
      varying vec3 vPmvWorldPos;
      ${GLSL_NOISE_COMMON}
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float pmvMesoFbm = pmvFbm2(vPmvWorldPos.xz * 0.14);
      float pmvTuft = pmvNoise2(vPmvWorldPos.xz * 2.4);
      float pmvBladeGrain = pmvHash21(floor(vPmvWorldPos.xz * 26.0));
      diffuseColor.rgb *= (0.90 + 0.12 * pmvMesoFbm + 0.04 * (pmvTuft - 0.5) + 0.07 * (pmvBladeGrain - 0.5));

      float pmvStripeWave = sin(vPmvWorldPos.x * 3.14159265 / max(1.0, uMowerBandWidth));
      float pmvCrossWave = sin(vPmvWorldPos.z * 3.14159265 / 6.8);
      vec3 pmvViewSafe = length(vViewPosition) > 1e-4 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
      vec3 pmvWorldViewRaw = (vec4(pmvViewSafe, 0.0) * viewMatrix).xyz;
      vec2 pmvHorizView = length(pmvWorldViewRaw.xz) > 1e-4 ? normalize(pmvWorldViewRaw.xz) : vec2(0.0, 1.0);
      vec2 pmvBladeRaw = vec2(0.18 * pmvCrossWave, (pmvStripeWave >= 0.0 ? 1.0 : -1.0) * 0.98);
      vec2 pmvBladeTilt = normalize(pmvBladeRaw);
      float pmvAnisoShift = dot(pmvHorizView, pmvBladeTilt) * smoothstep(0.0, 0.35, abs(pmvStripeWave));
      diffuseColor.rgb *= (1.0 + pmvAnisoShift * 0.085);
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - pmvAnisoShift * 0.06 + (pmvBladeGrain - 0.5) * 0.08, 0.68, 0.98);
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `
      #include <aomap_fragment>
      float turfNdotV = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
      float turfFresnel = pow(max(1.0 - turfNdotV, 1e-4), 3.1);
      vec3 velvetTint = mix(vec3(0.30, 0.48, 0.22), vec3(0.22, 0.38, 0.20), uIsNight);
      float turfLum = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.333));
      reflectedLight.indirectDiffuse += velvetTint * turfFresnel * (0.20 + 0.32 * turfLum);

      // Cycle 4: Subtle in-bowl aerial perspective across large outfields
      float pmvTurfDist = length(vViewPosition);
      float pmvTurfAirDist = smoothstep(85.0, 320.0, pmvTurfDist);
      vec3 pmvTurfAirTint = mix(vec3(0.54, 0.68, 0.84), vec3(0.07, 0.12, 0.22), uIsNight);
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, pmvTurfAirTint, mix(0.09, 0.065, uIsNight) * pmvTurfAirDist);
      `
    );
  };
  material.needsUpdate = true;

  return { uniforms };
}

export interface PitchShaderHandle {
  uniforms: {
    uIsNight: { value: number };
  };
}

/**
 * Rolled-clay cricket pitch & 11-pitch central square shader:
 * - World-space mineral loam & rolled compaction micro-grain
 * - Procedural popping-crease & good-length landing scuff zones on the match strip
 * - Low-angle compacted roller clay Fresnel sheen
 */
export function applyPitchClayShader(
  material: THREE.MeshStandardMaterial,
  mode: 'match-strip' | 'square-table'
): PitchShaderHandle {
  const uniforms = {
    uIsNight: { value: 1.0 },
  };
  const isMatch = mode === 'match-strip';

  material.customProgramCacheKey = () => `pmv-pitch-clay-${mode}-v2`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIsNight = uniforms.uIsNight;

    injectWorldPosVertex(shader, false);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uIsNight;
      varying vec3 vPmvWorldPos;
      ${GLSL_NOISE_COMMON}
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float pmvClayFbm = pmvFbm2(vPmvWorldPos.xz * 2.2);
      float pmvClayGrain = pmvNoise2(vPmvWorldPos.xz * 18.0);
      diffuseColor.rgb *= (0.93 + 0.10 * pmvClayFbm + 0.06 * (pmvClayGrain - 0.5));
      ${
        isMatch
          ? /* glsl */ `
      float dCrease = min(abs(vPmvWorldPos.z - 8.84), abs(vPmvWorldPos.z + 8.84));
      float dLength = min(abs(vPmvWorldPos.z - 6.2), abs(vPmvWorldPos.z + 6.2));
      float creaseDust = exp(-dCrease * dCrease * 1.4) * smoothstep(1.3, 0.25, abs(vPmvWorldPos.x));
      float lengthScuff = exp(-dLength * dLength * 0.75) * smoothstep(1.15, 0.15, abs(vPmvWorldPos.x)) * (0.45 + 0.55 * pmvClayFbm);
      float pmvScuffMask = clamp(creaseDust * 0.75 + lengthScuff * 0.65, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.78, 0.68), pmvScuffMask * 0.45);
      `
          : 'float pmvScuffMask = 0.0;'
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + 0.14 * pmvScuffMask + (pmvClayGrain - 0.5) * 0.06, 0.56, 0.97);
      `
    );

    if (isMatch) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        #include <aomap_fragment>
        float corridorMask = smoothstep(0.95, 0.25, abs(vPmvWorldPos.x));
        float clayFresnel = pow(max(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 1e-4), 4.2);
        vec3 claySheenCol = mix(vec3(0.92, 0.86, 0.74), vec3(0.76, 0.80, 0.86), uIsNight);
        reflectedLight.indirectSpecular += claySheenCol * clayFresnel * corridorMask * (1.0 - pmvScuffMask) * 0.095;
        `
      );
    }
  };
  material.needsUpdate = true;

  return { uniforms };
}

export interface ConcreteShaderHandle {
  uniforms: {
    uIsNight: { value: number };
    uFocusActive: { value: number };
    uFocusCenterRad: { value: number };
    uFocusHalfSpanRad: { value: number };
  };
}

/**
 * Architectural concrete bowl, exterior facade & fascia shader:
 * - World-space mineral aggregate FBM & weathering streaks
 * - Step-riser normal cavity darkening on seating bowls (reads every step clearly in 3D)
 * - True 3D ambient occlusion pockets beneath corporate box overhangs, roof eaves & podium base
 * - Exact radial wedge spotlight mask during Stand Focus (100% coverage inside stand, 0% spillover)
 * - Cycle 4: Physical in-bowl aerial perspective in-scattering across massive stands
 */
export function applyArchitecturalConcreteShader(
  material: THREE.MeshStandardMaterial,
  role: 'floor' | 'wall' | 'fascia',
  venue: VenueConfig
): ConcreteShaderHandle {
  const uniforms = {
    uIsNight: { value: 1.0 },
    uFocusActive: { value: 0.0 },
    uFocusCenterRad: { value: 0.0 },
    uFocusHalfSpanRad: { value: 0.3 },
    uSemiMinorX: { value: venue.field.semiMinorX },
    uSemiMajorZ: { value: venue.field.semiMajorZ },
    uCorpInnerR: { value: venue.architecture.corporateRingRadialInner },
    uCorpBaseY: { value: venue.architecture.corporateRingBaseY },
    uRoofInnerR: { value: venue.architecture.roofInnerRadialOffset },
    uRoofInnerY: { value: venue.architecture.roofInnerHeightY },
    uPodiumBaseY: { value: -venue.architecture.podiumHeightMeters },
  };

  material.customProgramCacheKey = () => `pmv-concrete-${role}-v4`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    injectWorldPosVertex(shader, false);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uIsNight;
      uniform float uFocusActive;
      uniform float uFocusCenterRad;
      uniform float uFocusHalfSpanRad;
      uniform float uSemiMinorX;
      uniform float uSemiMajorZ;
      uniform float uCorpInnerR;
      uniform float uCorpBaseY;
      uniform float uRoofInnerR;
      uniform float uRoofInnerY;
      uniform float uPodiumBaseY;
      varying vec3 vPmvWorldPos;
      ${GLSL_NOISE_COMMON}
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float pmvConcFbm = pmvFbm2(vPmvWorldPos.xz * 0.35 + vPmvWorldPos.y * 0.25);
      float pmvConcGrit = pmvNoise2(vPmvWorldPos.xz * 9.0 + vPmvWorldPos.y * 9.0);
      diffuseColor.rgb *= (0.93 + 0.11 * pmvConcFbm + 0.05 * (pmvConcGrit - 0.5));
      ${
        role === 'wall'
          ? /* glsl */ `
      float pmvAzim = atan(vPmvWorldPos.x, vPmvWorldPos.z);
      float pmvStreak = pmvFbm2(vec2(pmvAzim * 28.0, vPmvWorldPos.y * 0.12));
      diffuseColor.rgb *= (0.91 + 0.14 * pmvStreak);
      `
          : ''
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `
      #include <aomap_fragment>
      vec2 pmvNormXZ = vec2(vPmvWorldPos.x / max(1.0, uSemiMinorX), vPmvWorldPos.z / max(1.0, uSemiMajorZ));
      float pmvOvalRatio = length(pmvNormXZ);
      float pmvAvgFieldR = 0.5 * (uSemiMinorX + uSemiMajorZ);
      float pmvRadialDepth = (pmvOvalRatio - 1.0) * pmvAvgFieldR;

      float pmvProcAO = 1.0;
      ${
        role === 'floor'
          ? /* glsl */ `
      vec3 pmvWorldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      float pmvRiserFace = 1.0 - clamp(abs(pmvWorldN.y), 0.0, 1.0);
      pmvProcAO *= mix(1.0, 0.84, pmvRiserFace);

      float pmvUnderCorp = smoothstep(uCorpInnerR - 9.5, uCorpInnerR + 1.5, pmvRadialDepth)
        * smoothstep(uCorpBaseY + 1.2, uCorpBaseY - 4.5, vPmvWorldPos.y)
        * smoothstep(uCorpBaseY - 10.5, uCorpBaseY - 1.5, vPmvWorldPos.y);
      pmvProcAO *= (1.0 - 0.44 * pmvUnderCorp);

      float pmvUnderRoof = smoothstep(uRoofInnerR + 10.0, uRoofInnerR + 26.0, pmvRadialDepth)
        * smoothstep(uCorpBaseY + 3.5, uRoofInnerY - 2.0, vPmvWorldPos.y);
      pmvProcAO *= (1.0 - 0.28 * pmvUnderRoof);
      `
          : ''
      }
      ${
        role === 'wall'
          ? /* glsl */ `
      float pmvGroundAO = smoothstep(uPodiumBaseY, uPodiumBaseY + 5.0, vPmvWorldPos.y);
      pmvProcAO *= mix(0.60, 1.0, pmvGroundAO);

      float pmvEaveAO = smoothstep(uRoofInnerY - 10.0, uRoofInnerY + 1.5, vPmvWorldPos.y);
      pmvProcAO *= mix(1.0, 0.72, pmvEaveAO);
      `
          : ''
      }
      ${
        role === 'fascia'
          ? /* glsl */ `
      float pmvFasciaLip = smoothstep(0.0, 1.2, abs(vPmvWorldPos.y - uCorpBaseY));
      pmvProcAO *= mix(0.76, 1.0, pmvFasciaLip);
      `
          : ''
      }

      reflectedLight.indirectDiffuse *= pmvProcAO;
      reflectedLight.directDiffuse *= mix(1.0, pmvProcAO, 0.55);

      // Exact radial wedge spotlight mask during Stand Focus (zero spillover into adjacent sections)
      ${
        role !== 'wall'
          ? /* glsl */ `
      if (uFocusActive > 0.001) {
        float pmvTheta = atan(vPmvWorldPos.x, -vPmvWorldPos.z);
        float pmvDiff = abs(atan(sin(pmvTheta - uFocusCenterRad), cos(pmvTheta - uFocusCenterRad)));
        float pmvInWedge = 1.0 - smoothstep(uFocusHalfSpanRad - 0.010, uFocusHalfSpanRad + 0.014, pmvDiff);
        float pmvWedgeLight = mix(1.0, mix(0.62, 1.24, pmvInWedge), uFocusActive);
        reflectedLight.directDiffuse *= pmvWedgeLight;
        reflectedLight.indirectDiffuse *= pmvWedgeLight;
      }
      `
          : ''
      }

      // Cycle 4: In-bowl aerial perspective scattering for massive stadium bowl scale
      float pmvViewDist = length(vViewPosition);
      float pmvAirDist = smoothstep(75.0, 340.0, pmvViewDist) * mix(1.1, 0.8, clamp(vPmvWorldPos.y / 52.0, 0.0, 1.0));
      vec3 pmvAirTint = mix(vec3(0.54, 0.68, 0.84), vec3(0.07, 0.12, 0.22), uIsNight);
      float pmvAirAmt = mix(0.10, 0.07, uIsNight) * pmvAirDist;
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, pmvAirTint, pmvAirAmt);
      `
    );
  };
  material.needsUpdate = true;

  return { uniforms };
}

export interface RoofShaderHandle {
  uniforms: {
    uIsNight: { value: number };
    uLightDirWorld: { value: THREE.Vector3 };
    uSubsurfaceColor: { value: THREE.Color };
    uTranslucency: { value: number };
  };
}

/**
 * Translucent PTFE tensile canopy & corrugated metal truss roof shader:
 * - PTFE membranes: wrap-around subsurface daylight scattering + forward Mie backlight lobe
 *   attenuated by radial steel tension cable ribs (night: upward floodlight inner-bay glow)
 * - Metal roofs: anisotropic corrugated rib sheen & soffit truss contact darkening
 */
export function applyTranslucentRoofShader(
  material: THREE.MeshStandardMaterial,
  venue: VenueConfig,
  isMetalRoof: boolean
): RoofShaderHandle {
  const uniforms = {
    uIsNight: { value: 1.0 },
    uLightDirWorld: { value: new THREE.Vector3(0, -1, 0) },
    uSubsurfaceColor: { value: new THREE.Color('#d8ecff') },
    uTranslucency: { value: 0.34 },
    uRoofInnerR: { value: venue.architecture.roofInnerRadialOffset },
    uRoofOuterR: { value: venue.architecture.roofOuterRadialOffset },
    uSemiMinorX: { value: venue.field.semiMinorX },
    uSemiMajorZ: { value: venue.field.semiMajorZ },
  };

  material.customProgramCacheKey = () =>
    isMetalRoof ? 'pmv-roof-metal-v3' : 'pmv-roof-ptfe-v3';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    injectWorldPosVertex(shader, false);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uIsNight;
      uniform vec3 uLightDirWorld;
      uniform vec3 uSubsurfaceColor;
      uniform float uTranslucency;
      uniform float uRoofInnerR;
      uniform float uRoofOuterR;
      uniform float uSemiMinorX;
      uniform float uSemiMajorZ;
      varying vec3 vPmvWorldPos;
      ${GLSL_NOISE_COMMON}
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float pmvTheta = atan(vPmvWorldPos.x, -vPmvWorldPos.z);
      float pmvBayRib = abs(sin(pmvTheta * 36.0));
      float pmvRibDensity = smoothstep(0.18, 0.0, pmvBayRib);
      float pmvFabricMicro = pmvNoise2(vec2(pmvTheta * 140.0, length(vPmvWorldPos.xz) * 0.9));
      diffuseColor.rgb *= (0.95 + 0.06 * pmvFabricMicro);
      ${
        isMetalRoof
          ? /* glsl */ `
      float pmvCorr = sin(pmvTheta * 220.0);
      diffuseColor.rgb *= (0.93 + 0.07 * pmvCorr);
      `
          : /* glsl */ `
      diffuseColor.rgb *= (1.0 - 0.14 * pmvRibDensity);
      `
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `
      #include <aomap_fragment>
      vec3 pmvWorldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      vec3 pmvWorldV = normalize((vec4(geometryViewDir, 0.0) * viewMatrix).xyz);
      ${
        isMetalRoof
          ? /* glsl */ `
      float pmvUnderFace = smoothstep(0.15, -0.35, pmvWorldN.y);
      reflectedLight.indirectDiffuse *= mix(1.0, 0.72, pmvUnderFace);
      float pmvMetalAniso = pow(max(abs(sin(pmvTheta * 220.0)), 1e-4), 6.0) * 0.06;
      reflectedLight.indirectSpecular += vec3(0.85, 0.90, 0.96) * pmvMetalAniso;
      `
          : /* glsl */ `
      vec2 pmvRNorm = vec2(vPmvWorldPos.x / max(1.0, uSemiMinorX), vPmvWorldPos.z / max(1.0, uSemiMajorZ));
      float pmvRDepth = (length(pmvRNorm) - 1.0) * 0.5 * (uSemiMinorX + uSemiMajorZ);
      // Night interior edge glow tightened to inner 12m cantilevered rim next to floodlights
      float pmvInnerEdge = smoothstep(uRoofInnerR + 14.0, uRoofInnerR - 1.0, pmvRDepth);
      vec3 pmvL = length(uLightDirWorld) > 1e-4 ? normalize(uLightDirWorld) : vec3(0.0, -1.0, 0.0);
      float pmvBackWrap = clamp(0.62 - 0.55 * dot(pmvWorldN, pmvL), 0.0, 1.0);
      float pmvForwardScatter = pow(max(clamp(dot(pmvWorldV, -pmvL), 0.0, 1.0), 1e-4), 2.2);
      float pmvNightBayFade = mix(1.0, mix(0.06, 0.95, pmvInnerEdge), uIsNight);
      float pmvTransmittance = (1.0 - 0.68 * pmvRibDensity) * uTranslucency * pmvNightBayFade;
      vec3 pmvSssGlow = uSubsurfaceColor * (0.52 * pmvBackWrap + 0.62 * pmvForwardScatter) * pmvTransmittance;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * pmvSssGlow;
      `
      }
      // Cycle 4: Subtle atmospheric perspective on distant roof bays
      float pmvRoofDist = length(vViewPosition);
      float pmvRoofAirDist = smoothstep(90.0, 360.0, pmvRoofDist);
      vec3 pmvRoofAirTint = mix(vec3(0.58, 0.72, 0.86), vec3(0.07, 0.12, 0.22), uIsNight);
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, pmvRoofAirTint, mix(0.085, 0.055, uIsNight) * pmvRoofAirDist);
      `
    );
  };
  material.needsUpdate = true;

  return { uniforms };
}

/**
 * Molded stadium seat shell micro-detail shader:
 * - Sculptural hinge-crease contact AO between backrest & folded pan so even active
 *   mint/gold seats retain clear 3D form instead of looking like flat blocks
 * - Lateral bevel shading & soft polypropylene grazing rim sheen
 */
export function applySeatShellMicroShader(
  material: THREE.MeshPhysicalMaterial
): void {
  material.customProgramCacheKey = () => 'pmv-seat-shell-v2';
  material.onBeforeCompile = (shader) => {
    injectWorldPosVertex(shader, true);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      varying vec3 vPmvWorldPos;
      varying vec3 vPmvLocalPos;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `
      #include <aomap_fragment>
      float pmvHingeDist = abs(vPmvLocalPos.y - 0.47);
      float pmvCreaseAO = mix(0.68, 1.04, smoothstep(0.0, 0.34, pmvHingeDist));
      float pmvEdgeBevel = mix(0.84, 1.0, smoothstep(0.66, 0.42, abs(vPmvLocalPos.x)));
      float pmvSeatAO = pmvCreaseAO * pmvEdgeBevel;
      reflectedLight.indirectDiffuse *= pmvSeatAO;
      reflectedLight.directDiffuse *= mix(1.0, pmvSeatAO, 0.65);

      float pmvSeatRim = pow(max(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 1e-4), 3.6);
      reflectedLight.indirectSpecular += diffuseColor.rgb * pmvSeatRim * 0.08 + vec3(0.18) * pmvSeatRim * 0.06;
      `
    );
  };
  material.needsUpdate = true;
}

/**
 * Clean stadium campus & entrance plaza ground plane (zero surrounding buildings or road grids).
 * Smoothly frames the stadium's own entrance ramps and gates while fading seamlessly into the sky horizon.
 */
export function createStadiumCampusGroundMaterial(venue: VenueConfig): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIsNight: { value: 1.0 },
      uFogColor: { value: new THREE.Color('#091122') },
      uSemiMinorX: { value: venue.field.semiMinorX },
      uSemiMajorZ: { value: venue.field.semiMajorZ },
      uOuterOffset: { value: venue.architecture.roofOuterRadialOffset + 32.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIsNight;
      uniform vec3 uFogColor;
      uniform float uSemiMinorX;
      uniform float uSemiMajorZ;
      uniform float uOuterOffset;
      varying vec3 vWorldPos;
      ${GLSL_NOISE_COMMON}

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(p);
        vec2 ovalN = vec2(p.x / (uSemiMinorX + uOuterOffset), p.y / (uSemiMajorZ + uOuterOffset));
        float ovalDist = length(ovalN);

        // Subtle landscaped campus grass & paved entrance apron around the stadium footprint
        float macro = pmvFbm2(p * 0.016);
        float micro = pmvNoise2(p * 0.09);

        float entranceApron = 1.0 - smoothstep(1.06, 1.24, ovalDist);
        float outerLawn = smoothstep(1.16, 1.38, ovalDist);

        vec3 dayStone = mix(vec3(0.35, 0.37, 0.40), vec3(0.30, 0.32, 0.35), micro);
        vec3 dayLawn = mix(vec3(0.18, 0.28, 0.16), vec3(0.24, 0.34, 0.19), macro);
        vec3 dayBase = mix(dayStone, dayLawn, outerLawn * 0.72);
        dayBase = mix(dayBase, vec3(0.40, 0.42, 0.46), entranceApron * 0.35);

        vec3 nightStone = mix(vec3(0.036, 0.048, 0.072), vec3(0.048, 0.062, 0.092), micro);
        vec3 nightLawn = mix(vec3(0.020, 0.036, 0.032), vec3(0.028, 0.048, 0.040), macro);
        vec3 nightBase = mix(nightStone, nightLawn, outerLawn * 0.75);
        nightBase = mix(nightBase, vec3(0.058, 0.070, 0.098), entranceApron * 0.42);

        vec3 col = mix(dayBase, nightBase, uIsNight);

        // Grounded stadium footprint contact occlusion right beneath podium skirt & ramps
        float podiumShadow = smoothstep(0.84, 1.18, ovalDist);
        col *= mix(0.46, 1.0, podiumShadow);

        // Smooth radial fade into atmospheric sky/horizon color
        float haze = smoothstep(210.0, 690.0, dist);
        col = mix(col, uFogColor, haze);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: true,
  });
}
