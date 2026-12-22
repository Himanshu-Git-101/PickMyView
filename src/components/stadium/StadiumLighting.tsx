import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { ovalPoint } from '../../data/stadiums/seatGenerator';
import type { CameraStage, StandConfig, TimeOfDay, VenueConfig } from '../../types/venue';

interface StadiumLightingProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  cameraStage: CameraStage;
  focusedStand: StandConfig | null;
}

/**
 * Zero-RAM Procedural Linear HDR GLSL Atmospheric Sky Dome:
 * - Day Mode: Rich Rayleigh cobalt-azure zenith -> luminous cyan mid-sky -> warm golden horizon,
 *   physical Mie solar halo, and 2-layer drifting volumetric FBM clouds with sun self-shadowing
 *   (luminous sunlit cream tops & cool blue-slate bases).
 * - Night Mode: Deep midnight sapphire zenith -> luminous indigo twilight -> subtle stadium horizon glow,
 *   moonlit silver cirrus wisps, and multi-temperature anti-aliased starfield.
 * Replaces the dull 16 MB 2D CanvasTexture sky dome completely.
 */
function createAtmosphericSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIsNight: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(-185, 92, 108).normalize() },
      uTime: { value: 0 },
      uHasHimalayas: { value: 0.0 },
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
      uniform float uTime;
      uniform float uHasHimalayas;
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

        // --- DAY SKY (Linear HDR Radiance) ---
        vec3 dayZenith = vec3(0.030, 0.135, 0.52);
        vec3 dayMid = vec3(0.095, 0.35, 0.80);
        vec3 dayHorizon = vec3(0.30, 0.54, 0.86);
        vec3 dayCol = mix(dayHorizon, dayMid, smoothstep(0.0, 0.24, elev));
        dayCol = mix(dayCol, dayZenith, smoothstep(0.20, 0.85, elev));

        // Physical Mie golden solar halo & warm horizon scatter
        float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
        vec3 mieGlow = vec3(1.0, 0.88, 0.68) * pow(sunCos, 16.0) * 0.24;
        vec3 solarCore = vec3(1.85, 1.68, 1.38) * pow(sunCos, 150.0) * 0.95;
        dayCol += (mieGlow + solarCore) * smoothstep(-0.04, 0.08, d.y);

        // 2-Layer Procedural Volumetric Clouds (Cumulus + High Cirrus)
        if (d.y > 0.01) {
          float horizonFade = smoothstep(0.01, 0.11, d.y);
          vec2 cUv = (d.xz / (d.y + 0.16)) * 0.95 + vec2(uTime * 0.008, uTime * 0.003);
          float cDensity = skyFbm(cUv * 1.05);
          float cMask = smoothstep(0.46, 0.71, cDensity);

          // Self-shadow sample shifted slightly toward sun direction
          vec2 sunOff = normalize(uSunDir.xz + vec2(0.001)) * 0.14;
          float cSunSample = skyFbm((cUv + sunOff) * 1.05);
          float cLit = clamp(0.55 + (cDensity - cSunSample) * 3.1, 0.0, 1.0);
          float forwardSilver = pow(sunCos, 5.0) * (1.0 - cMask * 0.4) * 0.32;

          vec3 cloudShadow = vec3(0.28, 0.42, 0.62);
          vec3 cloudBright = vec3(1.18, 1.16, 1.12) + vec3(0.28, 0.22, 0.14) * forwardSilver;
          vec3 cumulusCol = mix(cloudShadow, cloudBright, cLit);
          dayCol = mix(dayCol, cumulusCol, cMask * 0.84 * horizonFade);

          // Subtle high-altitude stretched cirrus wisps
          float cirrus = smoothstep(0.56, 0.84, skyFbm(cUv * vec2(0.45, 1.65) + vec2(4.2, -2.1)));
          dayCol = mix(dayCol, vec3(1.12, 1.16, 1.22), cirrus * 0.22 * horizonFade);
        } else {
          // Grounded slate-blue below horizon matching fog seamlessly
          dayCol = mix(vec3(0.24, 0.38, 0.52), dayHorizon, smoothstep(-0.22, 0.01, d.y));
        }

        // --- NIGHT SKY (Linear HDR Sapphire Twilight + Starfield + Moonlit Cirrus) ---
        vec3 nightZenith = vec3(0.007, 0.017, 0.052);
        vec3 nightMid = vec3(0.020, 0.045, 0.115);
        vec3 nightHorizon = vec3(0.055, 0.095, 0.178);
        vec3 nightCol = mix(nightHorizon, nightMid, smoothstep(0.0, 0.26, elev));
        nightCol = mix(nightCol, nightZenith, smoothstep(0.24, 0.85, elev));

        if (d.y > 0.02) {
          float nFade = smoothstep(0.02, 0.22, d.y);
          // Crisp anti-aliased multi-temperature starfield
          vec2 sUv = d.xz / (d.y + 0.32) * 46.0;
          vec2 sCell = floor(sUv);
          vec2 sFrac = fract(sUv) - 0.5;
          float sRand = skyHash(sCell);
          if (sRand > 0.945) {
            float sDist = length(sFrac - (vec2(skyHash(sCell + 7.1), skyHash(sCell + 19.3)) - 0.5) * 0.55);
            float twinkle = 0.72 + 0.28 * sin(uTime * 1.4 + sRand * 90.0);
            float starCore = smoothstep(0.11, 0.015, sDist) * twinkle * nFade;
            vec3 starTint = sRand > 0.978 ? vec3(0.82, 0.92, 1.25) : sRand > 0.962 ? vec3(1.15, 0.98, 0.78) : vec3(0.95, 0.97, 1.05);
            nightCol += starTint * starCore * 1.35;
          }
          // Soft moonlit twilight cloud wisps
          vec2 nUv = (d.xz / (d.y + 0.18)) * 0.75 + vec2(uTime * 0.004, 0.0);
          float nCloud = smoothstep(0.54, 0.82, skyFbm(nUv * vec2(1.0, 0.65)));
          nightCol += vec3(0.032, 0.056, 0.105) * nCloud * nFade;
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
}: StadiumLightingProps) {
  const isNight = timeOfDay === 'night';
  const isTowerVenue = venue.floodlightStyle !== 'roof-ring-360';
  const isBlockFocus = cameraStage === 'block' && focusedStand !== null;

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
  }, [isNight, venue.hasHimalayanBackdrop, skyMat]);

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
      ambientRef.current.intensity = (isNight ? 0.14 : 0.17) * d;
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = (isNight ? 0.28 : 0.54) * d;
    }
    if (keyDirRef.current) {
      keyDirRef.current.intensity = (isNight ? 0.32 : 3.65) * d;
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

  return (
    <group name="stadium-lighting">
      <color attach="background" args={[isNight ? '#040814' : '#4f92d6']} />
      <fog
        attach="fog"
        args={[isNight ? '#091122' : '#6fa4d8', isNight ? 280 : 340, isNight ? 700 : 880]}
      />

      {/* Zero-RAM Linear HDR GLSL Atmospheric Sky Dome with Volumetric Clouds & Starfield */}
      <mesh name="sky-dome" material={skyMat} frustumCulled={false}>
        <sphereGeometry args={[560, 48, 32]} />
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
