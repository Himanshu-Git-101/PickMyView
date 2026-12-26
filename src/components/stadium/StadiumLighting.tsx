import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { ovalPoint } from '../../data/stadiums/seatGenerator';
import type { VenueWeatherState } from '../../services/weatherService';
import type { CameraStage, StandConfig, TimeOfDay, VenueConfig } from '../../types/venue';

interface StadiumLightingProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  cameraStage: CameraStage;
  focusedStand: StandConfig | null;
  weather?: VenueWeatherState | null;
}

/**
 * Zero-RAM Procedural Linear HDR GLSL Atmospheric Sky Dome:
 * - Day Mode: Physically proportioned crisp solar disc (~0.66 deg angular radius) with limb darkening,
 *   tight optical corona, Rayleigh-Mie atmospheric scatter, and weather-driven 2-layer volumetric clouds.
 * - Night Mode: Deep sapphire twilight zenith, multi-temperature starfield, realistic procedural Moon
 *   with basaltic maria, crater highlands, waxing-gibbous phase terminator, and soft lunar halo,
 *   plus weather-driven night cloud deck.
 */
function createAtmosphericSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIsNight: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(-185, 92, 108).normalize() },
      uMoonDir: { value: new THREE.Vector3(160, 108, -135).normalize() },
      uTime: { value: 0 },
      uHasHimalayas: { value: 0.0 },
      uHasEasternGhats: { value: 0.0 },
      uCloudCover: { value: 0.25 },
      uRainIntensity: { value: 0.0 },
      uFogDensity: { value: 0.04 },
      uWindFactor: { value: 0.25 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIsNight;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uTime;
      uniform float uHasHimalayas;
      uniform float uHasEasternGhats;
      uniform float uCloudCover;
      uniform float uRainIntensity;
      uniform float uFogDensity;
      uniform float uWindFactor;
      varying vec3 vWorldDir;

      float skyHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += a * skyNoise(p);
          p = rot * p * 2.04 + vec2(13.7, 7.3);
          a *= 0.48;
        }
        return v;
      }

      float skyRidge(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 4; i++) {
          float n = 1.0 - abs(skyNoise(p) * 2.0 - 1.0);
          v += a * n * n;
          p = p * 2.15 + vec2(9.3, 4.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float elev = clamp(d.y, 0.0, 1.0);
        float overcast = clamp(uCloudCover * 0.72 + uRainIntensity * 0.55, 0.0, 1.0);
        float windDrift = 0.0055 + uWindFactor * 0.014;

        // --- DAY SKY (Linear HDR Radiance, Weather-Adaptive) ---
        vec3 clearZenith = vec3(0.030, 0.135, 0.52);
        vec3 clearMid = vec3(0.095, 0.35, 0.80);
        vec3 clearHorizon = vec3(0.30, 0.54, 0.86);

        vec3 overcastZenith = vec3(0.14, 0.18, 0.24);
        vec3 overcastMid = vec3(0.24, 0.29, 0.35);
        vec3 overcastHorizon = vec3(0.36, 0.41, 0.47);

        vec3 dayZenith = mix(clearZenith, overcastZenith, overcast * 0.85);
        vec3 dayMid = mix(clearMid, overcastMid, overcast * 0.85);
        vec3 dayHorizon = mix(clearHorizon, overcastHorizon, clamp(overcast * 0.85 + uFogDensity * 0.55, 0.0, 1.0));
        vec3 dayCol = mix(dayHorizon, dayMid, smoothstep(0.0, 0.24, elev));
        dayCol = mix(dayCol, dayZenith, smoothstep(0.20, 0.85, elev));

        // Realistic Physically Proportioned Solar Disc (~0.66 deg angular radius, limb darkening & tight corona)
        vec3 sunDir = normalize(uSunDir);
        float sunDot = clamp(dot(d, sunDir), -1.0, 1.0);
        float sunCos = max(sunDot, 1e-4);
        float sunAngle = acos(sunDot);
        float sunVis = (1.0 - uCloudCover * 0.72) * (1.0 - uRainIntensity * 0.90) * smoothstep(-0.02, 0.06, d.y);

        float sunDisc = smoothstep(0.0132, 0.0094, sunAngle);
        float limb = sqrt(max(1.0 - pow(min(sunAngle / 0.0124, 1.0), 2.0), 0.04));
        vec3 solarDiscCol = mix(vec3(1.95, 1.38, 0.82), vec3(2.85, 2.58, 2.15), limb) * sunDisc;
        vec3 solarCorona = vec3(1.25, 1.08, 0.82) * pow(sunCos, 1600.0) * 0.62
          + vec3(1.0, 0.88, 0.68) * pow(sunCos, 240.0) * 0.10;
        vec3 mieGlow = vec3(0.95, 0.84, 0.66) * pow(sunCos, 18.0) * 0.13;
        dayCol += (solarDiscCol + solarCorona + mieGlow) * sunVis;

        // 2-Layer Procedural Volumetric Clouds (Density & Darkness Driven by Live Weather)
        if (d.y > 0.01) {
          float horizonFade = smoothstep(0.01, 0.11, d.y);
          vec2 cUv = (d.xz / (d.y + 0.16)) * 0.95 + vec2(uTime * windDrift, uTime * windDrift * 0.35);
          float cDensity = skyFbm(cUv * 1.05);
          float loEdge = mix(0.60, 0.24, uCloudCover);
          float hiEdge = mix(0.84, 0.56, uCloudCover);
          float cMask = smoothstep(loEdge, hiEdge, cDensity);

          // Self-shadow sample shifted slightly toward sun direction
          vec2 sunOff = (length(sunDir.xz) > 1e-4 ? normalize(sunDir.xz) : vec2(1.0, 0.0)) * 0.14;
          float cSunSample = skyFbm((cUv + sunOff) * 1.05);
          float cLit = clamp(0.55 + (cDensity - cSunSample) * 3.1, 0.0, 1.0);
          float forwardSilver = pow(sunCos, 6.0) * (1.0 - cMask * 0.45) * 0.26 * (1.0 - uRainIntensity * 0.7);

          vec3 cloudShadow = mix(vec3(0.28, 0.42, 0.62), vec3(0.14, 0.17, 0.22), clamp(uRainIntensity * 0.85 + overcast * 0.45, 0.0, 1.0));
          vec3 cloudBright = mix(
            vec3(1.14, 1.13, 1.09) + vec3(0.24, 0.19, 0.12) * forwardSilver,
            vec3(0.42, 0.46, 0.52),
            clamp(uRainIntensity * 0.78 + overcast * 0.38, 0.0, 1.0)
          );
          vec3 cumulusCol = mix(cloudShadow, cloudBright, cLit);
          float cloudOpacity = mix(0.68, 0.96, overcast);
          dayCol = mix(dayCol, cumulusCol, cMask * cloudOpacity * horizonFade);

          // Subtle high-altitude stretched cirrus wisps
          float cirrus = smoothstep(0.56, 0.84, skyFbm(cUv * vec2(0.45, 1.65) + vec2(4.2, -2.1)));
          dayCol = mix(dayCol, mix(vec3(1.08, 1.12, 1.18), vec3(0.48, 0.52, 0.58), overcast), cirrus * 0.20 * horizonFade);
        } else {
          // Grounded slate-blue below horizon matching fog seamlessly
          dayCol = mix(mix(vec3(0.24, 0.38, 0.52), vec3(0.22, 0.26, 0.31), overcast), dayHorizon, smoothstep(-0.22, 0.01, d.y));
        }

        // --- NIGHT SKY (Linear HDR Sapphire Twilight + Realistic Moon + Starfield + Weather Clouds) ---
        vec3 nightZenith = mix(vec3(0.007, 0.017, 0.052), vec3(0.015, 0.022, 0.036), overcast * 0.75);
        vec3 nightMid = mix(vec3(0.020, 0.045, 0.115), vec3(0.028, 0.038, 0.058), overcast * 0.75);
        vec3 nightHorizon = mix(vec3(0.055, 0.095, 0.178), vec3(0.052, 0.064, 0.086), overcast * 0.75);
        vec3 nightCol = mix(nightHorizon, nightMid, smoothstep(0.0, 0.26, elev));
        nightCol = mix(nightCol, nightZenith, smoothstep(0.24, 0.85, elev));

        if (d.y > 0.02) {
          float nFade = smoothstep(0.02, 0.22, d.y);
          float clearNightVis = clamp(1.0 - uCloudCover * 0.82 - uRainIntensity * 0.90, 0.06, 1.0);

          // Realistic Procedural Moon (Basaltic Maria, Crater Highlands, Waxing-Gibbous Phase & Soft Halo)
          vec3 moonDir = normalize(uMoonDir);
          float moonDot = clamp(dot(d, moonDir), -1.0, 1.0);
          float moonCos = max(moonDot, 1e-4);
          float moonAngle = acos(moonDot);
          float moonR = 0.0215; // ~1.23 deg crisp apparent lunar radius
          float moonDisc = smoothstep(moonR * 1.05, moonR * 0.94, moonAngle);

          // Atmospheric silvery lunar halo & moonlight sky scatter
          vec3 moonHalo = vec3(0.42, 0.54, 0.76) * pow(moonCos, 130.0) * 0.24
            + vec3(0.24, 0.34, 0.54) * pow(moonCos, 18.0) * 0.055;
          nightCol += moonHalo * (0.28 + 0.72 * clearNightVis) * nFade;

          // Crisp anti-aliased multi-temperature starfield (occluded behind moon disc & heavy clouds)
          vec2 sUv = d.xz / (d.y + 0.32) * 46.0;
          vec2 sCell = floor(sUv);
          vec2 sFrac = fract(sUv) - 0.5;
          float sRand = skyHash(sCell);
          if (sRand > 0.945) {
            float sDist = length(sFrac - (vec2(skyHash(sCell + 7.1), skyHash(sCell + 19.3)) - 0.5) * 0.55);
            float twinkle = 0.72 + 0.28 * sin(uTime * 1.4 + sRand * 90.0);
            float starCore = smoothstep(0.11, 0.015, sDist) * twinkle * nFade * (1.0 - moonDisc) * clearNightVis;
            vec3 starTint = sRand > 0.978 ? vec3(0.82, 0.92, 1.25) : sRand > 0.962 ? vec3(1.15, 0.98, 0.78) : vec3(0.95, 0.97, 1.05);
            nightCol += starTint * starCore * 1.35;
          }

          // Render detailed lunar face inside the disc
          if (moonDisc > 0.002) {
            vec3 mUpRef = abs(moonDir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
            vec3 mRight = normalize(cross(mUpRef, moonDir));
            vec3 mUp = cross(moonDir, mRight);
            vec3 mDelta = d - moonDir * moonDot;
            vec2 mCoord = vec2(dot(mDelta, mRight), dot(mDelta, mUp)) / moonR;
            float mR2 = dot(mCoord, mCoord);
            float mZ = sqrt(max(1.0 - mR2, 0.0));
            vec3 mNormal = normalize(vec3(mCoord, mZ + 1e-4));

            // Procedural basaltic maria (darker lunar seas) + fine highland craters
            float maria = skyFbm(mCoord * 2.35 + vec2(1.6, -0.85));
            float craters = skyFbm(mCoord * 7.8 + vec2(-3.1, 4.4));
            float finePits = skyNoise(mCoord * 18.0 + vec2(2.2, -5.1));
            float albedo = clamp(0.62 + (maria - 0.5) * 0.62 + (craters - 0.5) * 0.24 + (finePits - 0.5) * 0.08, 0.26, 0.96);

            // Physical waxing-gibbous terminator lighting + faint blue-grey earthshine on shadowed rim
            vec3 moonSunDir = normalize(vec3(-0.58, 0.22, 0.78));
            float ndotl = dot(mNormal, moonSunDir);
            float phaseLit = smoothstep(-0.07, 0.20, ndotl) * (0.68 + 0.32 * max(ndotl, 0.0));
            float limbSoft = 0.80 + 0.20 * pow(max(mZ, 1e-4), 0.45);
            vec3 litSurface = vec3(1.36, 1.34, 1.26) * albedo * limbSoft;
            vec3 earthshine = vec3(0.055, 0.075, 0.115) * (0.55 + 0.45 * albedo);
            vec3 moonCol = mix(earthshine, litSurface, phaseLit);

            float moonVis = (1.0 - uRainIntensity * 0.85) * (1.0 - uCloudCover * 0.55);
            nightCol = mix(nightCol, moonCol, moonDisc * clamp(moonVis, 0.12, 1.0));
          }

          // Weather-driven moonlit night cloud deck (drifts softly across stars & moon)
          vec2 nUv = (d.xz / (d.y + 0.18)) * 0.82 + vec2(uTime * windDrift * 0.75, uTime * windDrift * 0.22);
          float nDensity = skyFbm(nUv * vec2(1.0, 0.72));
          float nLo = mix(0.56, 0.22, uCloudCover);
          float nHi = mix(0.84, 0.54, uCloudCover);
          float nCloud = smoothstep(nLo, nHi, nDensity);
          vec3 nCloudCol = mix(vec3(0.032, 0.052, 0.092), vec3(0.048, 0.058, 0.078), uRainIntensity)
            + vec3(0.08, 0.10, 0.14) * pow(moonCos, 10.0) * (1.0 - uRainIntensity * 0.7);
          nightCol = mix(nightCol, nCloudCol, nCloud * mix(0.38, 0.90, overcast) * nFade);
        } else {
          nightCol = mix(vec3(0.012, 0.018, 0.032), nightHorizon * 0.65, smoothstep(-0.2, 0.02, d.y));
        }

        vec3 finalSky = mix(dayCol, nightCol, uIsNight);

        // Majestic Dhauladhar snow-capped Himalayan mountain range (enabled ONLY for HPCA Dharamsala)
        if (uHasHimalayas > 0.5 && d.y > -0.04) {
          float azim = atan(d.x, -d.z); // 0 = directly North behind Pagoda Pavilion
          float northMask = smoothstep(2.45, 0.25, abs(azim));
          if (northMask > 0.01) {
            float ridgeBack = skyRidge(vec2(azim * 3.1 + 1.4, 2.7)) * 0.165 * (0.45 + 0.55 * northMask) + 0.025;
            float ridgeFront = skyRidge(vec2(azim * 4.8 - 0.8, 6.2)) * 0.115 * (0.35 + 0.65 * northMask) + 0.012;

            // Back high snow peaks
            if (d.y < ridgeBack) {
              float hNorm = clamp((d.y - 0.025) / max(0.01, ridgeBack - 0.025), 0.0, 1.0);
              float snowLine = smoothstep(0.42, 0.72, hNorm + (skyNoise(vec2(azim * 14.0, d.y * 28.0)) - 0.5) * 0.18);
              float sunSlope = clamp(0.5 + 0.5 * (skyNoise(vec2(azim * 9.0 + 0.18, d.y * 12.0)) - skyNoise(vec2(azim * 9.0, d.y * 12.0))) * 8.0, 0.15, 1.0);

              vec3 rockDay = mix(vec3(0.24, 0.30, 0.42), vec3(0.42, 0.48, 0.58), sunSlope);
              vec3 snowDay = mix(vec3(0.68, 0.78, 0.94), vec3(1.18, 1.16, 1.12), sunSlope);
              vec3 peakDay = mix(rockDay, snowDay, snowLine);
              // Blue alpine atmospheric haze
              peakDay = mix(vec3(0.32, 0.50, 0.76), peakDay, 0.58 + 0.42 * hNorm);

              vec3 peakNight = mix(vec3(0.025, 0.042, 0.085), vec3(0.16, 0.22, 0.34), snowLine * sunSlope);
              finalSky = mix(peakDay, peakNight, uIsNight);
            }

            // Closer pine-granite foothill ridge for rich parallax depth
            if (d.y < ridgeFront) {
              float fNorm = clamp(d.y / max(0.01, ridgeFront), 0.0, 1.0);
              vec3 footDay = mix(vec3(0.12, 0.20, 0.26), vec3(0.22, 0.31, 0.38), fNorm);
              vec3 footNight = mix(vec3(0.012, 0.022, 0.042), vec3(0.026, 0.042, 0.072), fNorm);
              finalSky = mix(footDay, footNight, uIsNight);
            }
          }
        }

        // Rolling lush green Eastern Ghats hillocks (enabled ONLY for ACA-VDCA Visakhapatnam)
        if (uHasEasternGhats > 0.5 && d.y > -0.04) {
          float azim = atan(d.x, -d.z);
          float hillBack = 0.048 + 0.036 * skyNoise(vec2(azim * 2.4 + 3.1, 1.7)) + 0.018 * sin(azim * 3.0 + 0.8);
          float hillFront = 0.024 + 0.024 * skyNoise(vec2(azim * 3.6 - 1.5, 4.3)) + 0.012 * cos(azim * 2.0 - 0.5);
          if (d.y < hillBack) {
            float hNorm = clamp((d.y + 0.01) / max(0.01, hillBack), 0.0, 1.0);
            float sunSlope = clamp(0.45 + 0.55 * (skyNoise(vec2(azim * 7.0 + 0.2, d.y * 10.0)) - skyNoise(vec2(azim * 7.0, d.y * 10.0))) * 6.0, 0.2, 1.0);
            vec3 gBackDay = mix(vec3(0.11, 0.27, 0.16), vec3(0.20, 0.39, 0.22), sunSlope);
            gBackDay = mix(vec3(0.30, 0.50, 0.64), gBackDay, 0.42 + 0.50 * hNorm);
            vec3 gBackNight = mix(vec3(0.012, 0.025, 0.038), vec3(0.024, 0.048, 0.056), sunSlope);
            finalSky = mix(gBackDay, gBackNight, uIsNight);
          }
          if (d.y < hillFront) {
            float fNorm = clamp((d.y + 0.02) / max(0.01, hillFront + 0.02), 0.0, 1.0);
            vec3 gFrontDay = mix(vec3(0.07, 0.20, 0.10), vec3(0.15, 0.33, 0.17), fNorm);
            vec3 gFrontNight = mix(vec3(0.008, 0.018, 0.028), vec3(0.016, 0.032, 0.040), fNorm);
            finalSky = mix(gFrontDay, gFrontNight, uIsNight);
          }
        }

        gl_FragColor = vec4(finalSky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });
}

export function StadiumLighting({
  venue,
  timeOfDay,
  cameraStage,
  focusedStand,
  weather,
}: StadiumLightingProps) {
  const isNight = timeOfDay === 'night';
  const isTowerVenue = venue.floodlightStyle !== 'roof-ring-360';
  const isBlockFocus = cameraStage === 'block' && focusedStand !== null;
  const cloudCover = weather?.cloudCover ?? 0.22;
  const rainIntensity = weather?.rainIntensity ?? 0;
  const fogDensity = weather?.fogDensity ?? 0.03;
  const windFactor = Math.min(1, (weather?.windSpeedKmh ?? 9) / 35);
  const overcastFactor = Math.min(1, cloudCover * 0.65 + rainIntensity * 0.5);

  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const keyDirRef = useRef<THREE.DirectionalLight>(null);
  const fillDirRef = useRef<THREE.DirectionalLight>(null);
  const floodSpotRefs = useRef<(THREE.SpotLight | null)[]>([]);
  const bouncePointRef = useRef<THREE.PointLight>(null);

  const spotRef = useRef<THREE.SpotLight>(null);
  const spotTargetObj = useMemo(() => new THREE.Object3D(), []);
  const floodTargets = useMemo(() => {
    const coords: [number, number, number][] = [
      [12, 0, -14],
      [12, 0, 14],
      [-12, 0, 14],
      [-12, 0, -14],
    ];
    return coords.map((c) => {
      const obj = new THREE.Object3D();
      obj.position.set(c[0], c[1], c[2]);
      obj.updateMatrixWorld();
      return obj;
    });
  }, []);
  const dimFactorRef = useRef(1);
  const spotIntensityRef = useRef(0);
  const desiredSpotPos = useRef(new THREE.Vector3(0, 68, 0));
  const desiredSpotTarget = useRef(new THREE.Vector3(0, 12, 0));
  const desiredSpotAngle = useRef(0.32);

  const skyMat = useMemo(() => createAtmosphericSkyMaterial(), []);

  useEffect(() => {
    skyMat.uniforms.uIsNight.value = isNight ? 1.0 : 0.0;
    skyMat.uniforms.uHasHimalayas.value = venue.hasHimalayanBackdrop ? 1.0 : 0.0;
    skyMat.uniforms.uHasEasternGhats.value = venue.hasEasternGhatsHills ? 1.0 : 0.0;
    skyMat.uniforms.uCloudCover.value = cloudCover;
    skyMat.uniforms.uRainIntensity.value = rainIntensity;
    skyMat.uniforms.uFogDensity.value = fogDensity;
    skyMat.uniforms.uWindFactor.value = windFactor;
  }, [
    isNight,
    venue.hasHimalayanBackdrop,
    venue.hasEasternGhatsHills,
    cloudCover,
    rainIntensity,
    fogDensity,
    windFactor,
    skyMat,
  ]);

  useEffect(() => {
    return () => {
      skyMat.dispose();
    };
  }, [skyMat]);

  // Tight venue-fitted shadow frustum for razor-sharp canopy & bowl shadows
  const shadowExtent = useMemo(
    () =>
      Math.ceil(
        Math.max(venue.field.semiMinorX, venue.field.semiMajorZ) +
          venue.architecture.roofOuterRadialOffset +
          12
      ),
    [venue]
  );

  // Floodlight banks adapt between 360° inner PTFE ring and 4 corner towers.
  // On 4-tower venues, place the non-shadowed spotLight emitters just inside the inner roof aperture
  // along each corner diagonal so zero light leaks onto the top exterior of the roof canopy!
  const floodlightPositions = useMemo(() => {
    const { roofInnerRadialOffset, roofInnerHeightY } = venue.architecture;
    const positions: [number, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const theta = ((i + 0.5) / 4) * Math.PI * 2;
      if (isTowerVenue) {
        positions.push(
          ovalPoint(roofInnerRadialOffset - 3.5, theta, roofInnerHeightY + 3.5, venue)
        );
      } else {
        positions.push(
          ovalPoint(roofInnerRadialOffset - 2.2, theta, roofInnerHeightY - 1.5, venue)
        );
      }
    }
    return positions;
  }, [venue, isTowerVenue]);

  // Update floodlight aim targets whenever venue mounts
  useEffect(() => {
    for (const t of floodTargets) t.updateMatrixWorld();
  }, [floodTargets, venue.venueId]);

  // Update spotlight origin, exact bounding-corner cone angle & aim target whenever focusedStand changes
  useEffect(() => {
    if (!focusedStand) return;
    const lowerTier = venue.tiers[0];
    const upperTier = venue.tiers[venue.tiers.length - 1];
    const rMin = lowerTier?.radialStartMeters ?? 4;
    const rMax = upperTier?.radialEndMeters ?? venue.architecture.seatingDepthMeters;
    const yMin = lowerTier?.elevationStartMeters ?? 1.4;
    const yMax = upperTier?.elevationEndMeters ?? 34;

    const aStart = (focusedStand.angleStartDeg * Math.PI) / 180;
    const aEnd = (focusedStand.angleEndDeg * Math.PI) / 180;
    const aCenter = (focusedStand.centerAngleDeg * Math.PI) / 180;

    // Exact 3D midpoint of the entire stand (Lower Row 1 through Upper Top Row)
    const targetPt = ovalPoint(
      (rMin + rMax) * 0.5,
      aCenter,
      (yMin + yMax) * 0.5,
      venue
    );

    // Elevated interior origin slightly toward the stand for clean, even illumination across all 3 tiers
    const originR = Math.min(venue.field.semiMinorX, venue.field.semiMajorZ) * 0.16;
    const originVec = new THREE.Vector3(
      originR * Math.sin(aCenter),
      venue.architecture.roofInnerHeightY + 42,
      -originR * Math.cos(aCenter)
    );
    const targetVec = new THREE.Vector3(...targetPt);
    const aimDir = targetVec.clone().sub(originVec).normalize();

    // Compute exact angular envelope to guarantee 100% of seats in this stand sit inside the full-brightness core
    const corners = [
      ovalPoint(rMin, aStart, yMin, venue),
      ovalPoint(rMin, aEnd, yMin, venue),
      ovalPoint(rMax, aStart, yMax, venue),
      ovalPoint(rMax, aEnd, yMax, venue),
      ovalPoint(rMax, aCenter, yMax, venue),
      ovalPoint(rMin, aCenter, yMin, venue),
    ];
    let maxCornerAngle = 0.28;
    for (const c of corners) {
      const toCorner = new THREE.Vector3(c[0], c[1], c[2]).sub(originVec).normalize();
      const ang = Math.acos(THREE.MathUtils.clamp(aimDir.dot(toCorner), -1, 1));
      if (ang > maxCornerAngle) maxCornerAngle = ang;
    }

    // Tight inner sculptural fill cone (the radial wedge concrete shader + seat mask enforce exact aisle cutoffs)
    const fullCoverageAngle = THREE.MathUtils.clamp(maxCornerAngle * 0.78, 0.24, 0.44);

    desiredSpotPos.current.copy(originVec);
    desiredSpotTarget.current.copy(targetVec);
    desiredSpotAngle.current = fullCoverageAngle;
  }, [focusedStand, venue]);

  // Smoothly animate sky clouds + dim global lighting & sweep focused section spotlight
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    skyMat.uniforms.uTime.value = state.clock.elapsedTime;
    const targetDim = isBlockFocus ? (isNight ? 0.78 : 0.76) : 1.0;
    dimFactorRef.current = THREE.MathUtils.damp(dimFactorRef.current, targetDim, 5.5, dt);
    const d = dimFactorRef.current;

    if (ambientRef.current) {
      const weatherAmb = isNight ? 1.0 : 1.0 + overcastFactor * 0.42;
      ambientRef.current.intensity = (isNight ? 0.14 : 0.17) * weatherAmb * d;
    }
    if (hemiRef.current) {
      const weatherHemi = isNight ? 1.0 : 1.0 + overcastFactor * 0.25;
      hemiRef.current.intensity = (isNight ? 0.28 : 0.54) * weatherHemi * d;
    }
    if (keyDirRef.current) {
      const sunWeatherAtten = isNight
        ? 1.0
        : THREE.MathUtils.clamp(1.0 - cloudCover * 0.48 - rainIntensity * 0.40, 0.28, 1.0);
      keyDirRef.current.intensity = (isNight ? 0.32 : 3.65 * sunWeatherAtten) * d;
    }
    if (fillDirRef.current) {
      fillDirRef.current.intensity = (isNight ? 0.16 : 0.48) * d;
    }
    if (isNight) {
      const baseSpot = isTowerVenue ? 1080 : 980;
      for (const fl of floodSpotRefs.current) {
        if (fl) fl.intensity = baseSpot * d;
      }
      if (bouncePointRef.current) {
        bouncePointRef.current.intensity = 180 * d;
      }
    }

    const spot = spotRef.current;
    if (spot) {
      const targetSpotIntensity = isBlockFocus ? (isNight ? 240 : 320) : 0;
      spotIntensityRef.current = THREE.MathUtils.damp(
        spotIntensityRef.current,
        targetSpotIntensity,
        5.5,
        dt
      );
      spot.intensity = spotIntensityRef.current;
      spot.angle = THREE.MathUtils.damp(spot.angle, desiredSpotAngle.current, 6.0, dt);

      spot.position.x = THREE.MathUtils.damp(spot.position.x, desiredSpotPos.current.x, 5.5, dt);
      spot.position.y = THREE.MathUtils.damp(spot.position.y, desiredSpotPos.current.y, 5.5, dt);
      spot.position.z = THREE.MathUtils.damp(spot.position.z, desiredSpotPos.current.z, 5.5, dt);

      spotTargetObj.position.x = THREE.MathUtils.damp(
        spotTargetObj.position.x,
        desiredSpotTarget.current.x,
        5.5,
        dt
      );
      spotTargetObj.position.y = THREE.MathUtils.damp(
        spotTargetObj.position.y,
        desiredSpotTarget.current.y,
        5.5,
        dt
      );
      spotTargetObj.position.z = THREE.MathUtils.damp(
        spotTargetObj.position.z,
        desiredSpotTarget.current.z,
        5.5,
        dt
      );
      spotTargetObj.updateMatrixWorld();
    }
  });

  const fogColor = isNight
    ? rainIntensity > 0.1
      ? '#0d1524'
      : '#091122'
    : overcastFactor > 0.45
      ? '#8fa0b3'
      : '#6fa4d8';
  const fogNear = Math.round((isNight ? 320 : 380) * (1 - fogDensity * 0.55));
  const fogFar = Math.round((isNight ? 960 : 1080) * (1 - fogDensity * 0.42));

  return (
    <group name="stadium-lighting">
      <color attach="background" args={[isNight ? '#040814' : overcastFactor > 0.5 ? '#6d7c8f' : '#4f92d6']} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />

      {/* Zero-RAM Linear HDR GLSL Atmospheric Sky Dome with Volumetric Clouds & Starfield */}
      <mesh name="sky-dome" material={skyMat} frustumCulled={false}>
        <sphereGeometry args={[1100, 48, 32]} />
      </mesh>

      <Environment key={`${venue.venueId}-${timeOfDay}`} resolution={256} frames={1}>
        {isNight ? (
          <>
            {/* Dark night zenith absorber so upward-facing outer PTFE roof reflects dark twilight sky */}
            <Lightformer
              form="circle"
              intensity={0.22}
              color="#0d1b36"
              scale={40}
              position={[0, 20, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            {/* 4 horizon-angled 5600K floodlight banks catching glass balustrades, steel & suites */}
            {[0, 1, 2, 3].map((idx) => {
              const ang = ((idx + 0.5) / 4) * Math.PI * 2;
              return (
                <Lightformer
                  key={idx}
                  form="rect"
                  intensity={3.4}
                  color="#eef6ff"
                  scale={[7, 2.5, 1]}
                  position={[Math.sin(ang) * 18, 3.5, -Math.cos(ang) * 18]}
                  target={[0, 0, 0]}
                />
              );
            })}
            {/* Warm 3000K corporate hospitality ring bounce */}
            <Lightformer
              form="ring"
              intensity={1.55}
              color="#f6c46a"
              scale={24}
              position={[0, -1.5, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            {/* Subtle turf green floor bounce */}
            <Lightformer
              form="circle"
              intensity={0.35}
              color="#1f5c30"
              scale={18}
              position={[0, -10, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
          </>
        ) : (
          <>
            {/* Golden-hour sun specular key aligned with directional sun [-185, 92, 108] */}
            <Lightformer
              form="circle"
              intensity={4.8}
              color="#fff1d6"
              scale={7}
              position={[-18, 9, 11]}
              target={[0, 0, 0]}
            />
            {/* Cerulean sky zenith dome */}
            <Lightformer
              form="circle"
              intensity={1.6}
              color="#7cc0f5"
              scale={32}
              position={[0, 18, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            {/* Warm sandstone horizon fill ring */}
            <Lightformer
              form="ring"
              intensity={1.05}
              color="#e8dfd1"
              scale={34}
              position={[0, 2, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            {/* Neutral concrete & turf ground bounce */}
            <Lightformer
              form="rect"
              intensity={0.55}
              color="#9aa4ae"
              scale={[28, 28, 1]}
              position={[0, -10, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
          </>
        )}
      </Environment>

      {/* Focused Section Spotlight (Active in Both Day & Night Modes) */}
      <primitive object={spotTargetObj} />
      {floodTargets.map((tObj, i) => (
        <primitive key={`ft-${i}`} object={tObj} />
      ))}
      <spotLight
        ref={spotRef}
        target={spotTargetObj}
        position={[0, 72, 0]}
        intensity={0}
        angle={0.48}
        penumbra={0.22}
        distance={320}
        decay={1.15}
        color={isNight ? '#eef5ff' : '#fff7ea'}
      />

      {isNight ? (
        <>
          <ambientLight ref={ambientRef} intensity={0.14} color="#64748b" />
          <hemisphereLight ref={hemiRef} args={['#162847', '#090d16', 0.28]} />

          {/* Gentle twilight sky shadow key (low intensity keeps outer roof top moody slate) */}
          <directionalLight
            ref={keyDirRef}
            position={[38, 128, 32]}
            intensity={0.32}
            color="#c8dcff"
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-near={20}
            shadow-camera-far={340}
            shadow-camera-left={-shadowExtent}
            shadow-camera-right={shadowExtent}
            shadow-camera-top={shadowExtent}
            shadow-camera-bottom={-shadowExtent}
            shadow-bias={-0.00022}
            shadow-normalBias={0.03}
          />
          <directionalLight
            ref={fillDirRef}
            position={[-45, 85, -38]}
            intensity={0.16}
            color="#7da2d4"
          />

          {/* 4 Interior-Focused 5600K Stadium Floodlight SpotLights (zero top-of-roof blowout) */}
          {floodlightPositions.map((pos, idx) => (
            <spotLight
              key={`fl-${idx}`}
              ref={(el) => {
                floodSpotRefs.current[idx] = el;
              }}
              target={floodTargets[idx]}
              position={pos}
              color="#f2f7ff"
              intensity={isTowerVenue ? 1080 : 980}
              angle={isTowerVenue ? 0.86 : 0.98}
              penumbra={isTowerVenue ? 0.82 : 0.78}
              distance={310}
              decay={1.25}
              castShadow={false}
            />
          ))}

          {/* Gentle upward turf-and-floodlight interior bounce onto canopy underside & overhangs */}
          <pointLight
            ref={bouncePointRef}
            position={[0, 14, 0]}
            color="#d8f0e2"
            intensity={180}
            distance={190}
            decay={1.5}
          />
        </>
      ) : (
        <>
          <ambientLight ref={ambientRef} intensity={0.17} color="#dceeff" />
          <hemisphereLight ref={hemiRef} args={['#8ec8f6', '#4a453e', 0.54]} />

          {/* Golden-Hour 26° Late-Afternoon Sun with Tight 2048x2048 Low-RAM PCFSoftShadowMap */}
          <directionalLight
            ref={keyDirRef}
            position={[-185, 92, 108]}
            intensity={3.65}
            color="#ffe7c2"
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-near={25}
            shadow-camera-far={460}
            shadow-camera-left={-shadowExtent}
            shadow-camera-right={shadowExtent}
            shadow-camera-top={shadowExtent}
            shadow-camera-bottom={-shadowExtent}
            shadow-bias={-0.00022}
            shadow-normalBias={0.03}
            shadow-radius={2.0}
          />
          <directionalLight
            ref={fillDirRef}
            position={[135, 64, -95]}
            intensity={0.48}
            color="#93c5fd"
          />
        </>
      )}
    </group>
  );
}
