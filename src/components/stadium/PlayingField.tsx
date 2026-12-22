import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  createBoundaryCushionPBR,
  createDrainageGutterPBR,
  createLedRibbonTexture,
  createMatchPitchPBR,
  createOutfieldGrassPBR,
  createPitchSquarePBR,
  createSightScreenPBR,
  createSyntheticApronPBR,
} from '../../utils/pbrTextures';
import {
  applyPitchClayShader,
  applyTurfAnisotropicShader,
} from '../../utils/stadiumShaders';
import type { IplMatchFixture, TimeOfDay, VenueConfig } from '../../types/venue';

// Module-level shared field PBR cache (never disposed on venue switch / HMR)
interface SharedFieldPBR {
  grass: ReturnType<typeof createOutfieldGrassPBR>;
  pitchSquare: ReturnType<typeof createPitchSquarePBR>;
  matchPitch: ReturnType<typeof createMatchPitchPBR>;
  apron: ReturnType<typeof createSyntheticApronPBR>;
  gutter: ReturnType<typeof createDrainageGutterPBR>;
  cushion: ReturnType<typeof createBoundaryCushionPBR>;
  sightScreen: ReturnType<typeof createSightScreenPBR>;
}

let sharedFieldPBRCache: SharedFieldPBR | null = null;
function getSharedFieldPBR(): SharedFieldPBR {
  if (!sharedFieldPBRCache) {
    sharedFieldPBRCache = {
      grass: createOutfieldGrassPBR(),
      pitchSquare: createPitchSquarePBR(),
      matchPitch: createMatchPitchPBR(),
      apron: createSyntheticApronPBR(),
      gutter: createDrainageGutterPBR(),
      cushion: createBoundaryCushionPBR(),
      sightScreen: createSightScreenPBR(),
    };
  }
  return sharedFieldPBRCache;
}

const GRASS_NORMAL_SCALE = new THREE.Vector2(0.09, 0.09);
const SQUARE_NORMAL_SCALE = new THREE.Vector2(0.14, 0.14);
const PITCH_NORMAL_SCALE = new THREE.Vector2(0.16, 0.16);
const APRON_NORMAL_SCALE = new THREE.Vector2(0.3, 0.3);
const GUTTER_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45);
const CUSHION_NORMAL_SCALE = new THREE.Vector2(0.28, 0.28);
const SIGHT_SCREEN_NORMAL_SCALE = new THREE.Vector2(0.5, 0.5);

interface PlayingFieldProps {
  venue: VenueConfig;
  timeOfDay: TimeOfDay;
  activeMatch?: IplMatchFixture | null;
}

function buildOvalTubeGeometry(
  rx: number,
  rz: number,
  tubeRadius: number,
  segments = 144
): THREE.TubeGeometry {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(rx * Math.sin(theta), tubeRadius, -rz * Math.cos(theta)));
  }
  const curve = new THREE.CatmullRomCurve3(points, true);
  return new THREE.TubeGeometry(curve, segments, tubeRadius, 8, true);
}

function buildOvalRibbonWallGeometry(
  rx: number,
  rz: number,
  height: number,
  segments = 160
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const x = rx * Math.sin(theta);
    const z = -rz * Math.cos(theta);
    positions.push(x, 0, z);
    uvs.push(u, 0);
    positions.push(x, height, z);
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

function buildThirtyYardCirclePoints(): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const r = 27.43; // 30 yards in meters
  const halfPitch = 10.06;
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (i / steps) * Math.PI;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0.04, -halfPitch + Math.sin(a) * r));
  }
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0.04, halfPitch + Math.sin(a) * r));
  }
  pts.push(pts[0].clone());
  return pts;
}

function StumpSet({ zPos, isNight }: { zPos: number; isNight: boolean }) {
  const stumpHeight = 0.711;
  const stumpSpacing = 0.114;
  return (
    <group position={[0, 0, zPos]}>
      {[-stumpSpacing, 0, stumpSpacing].map((x, idx) => (
        <mesh key={idx} position={[x, stumpHeight / 2 + 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, stumpHeight, 10]} />
          <meshStandardMaterial color="#f5e6c8" roughness={0.38} />
        </mesh>
      ))}
      {/* LED Zing Bails */}
      <mesh position={[0, stumpHeight + 0.036, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.013, 0.013, stumpSpacing * 2.15, 8]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive={isNight ? '#f59e0b' : '#000000'}
          emissiveIntensity={isNight ? 1.2 : 0}
          roughness={0.28}
        />
      </mesh>
    </group>
  );
}

/**
 * Low-profile beveled triangular prism ("Toblerone") broadcast boundary sponsor cushion.
 * Length 3.35m runs tangentially along the boundary rope with angled sponsor faces.
 */
function createTobleroneCushionGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.30, 0.0);
  shape.lineTo(0.30, 0.0);
  shape.lineTo(0.06, 0.38);
  shape.quadraticCurveTo(0.0, 0.42, -0.06, 0.38);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 3.35,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geom.translate(0, 0, -1.675);
  geom.rotateY(Math.PI / 2);

  // Normalize UVs across the prism length & sloped height for crisp sponsor graphics
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    uv.setXY(i, Math.max(0, Math.min(1, (px + 1.675) / 3.35)), Math.max(0, Math.min(1, py / 0.42)));
  }
  uv.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function TeamDugout({ position, rotationY }: { position: [number, number, number]; rotationY: number }) {
  const seatXs = [-4.05, -3.15, -2.25, -1.35, -0.45, 0.45, 1.35, 2.25, 3.15, 4.05];
  const ribXs = [-4.6, -2.3, 0, 2.3, 4.6];
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Non-slip recessed base plinth */}
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[9.6, 0.18, 2.7]} />
        <meshStandardMaterial color="#18202c" roughness={0.78} metalness={0.18} />
      </mesh>
      {/* Low tinted polycarbonate back wind-screen */}
      <mesh position={[0, 1.08, -1.24]} castShadow>
        <boxGeometry args={[9.4, 1.82, 0.08]} />
        <meshPhysicalMaterial
          color="#1e293b"
          roughness={0.22}
          metalness={0.25}
          clearcoat={0.75}
          transparent
          opacity={0.82}
        />
      </mesh>
      {/* 5 curved architectural tubular steel C-frame ribs */}
      {ribXs.map((rx) => (
        <group key={rx} position={[rx, 0, 0]}>
          <mesh position={[0, 1.08, -1.26]} castShadow>
            <cylinderGeometry args={[0.05, 0.05, 2.0, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.36} metalness={0.78} />
          </mesh>
          <mesh position={[0, 2.24, -0.35]} rotation={[Math.PI / 2 - 0.16, 0, 0]}>
            <cylinderGeometry args={[0.048, 0.048, 2.35, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.36} metalness={0.78} />
          </mesh>
        </group>
      ))}
      {/* Curved smoked polycarbonate broadcast canopy */}
      <mesh position={[0, 2.18, -0.25]} rotation={[0.16, 0, 0]}>
        <boxGeometry args={[9.5, 0.08, 2.4]} />
        <meshPhysicalMaterial
          color="#60a5fa"
          roughness={0.14}
          metalness={0.18}
          clearcoat={0.95}
          transparent
          opacity={0.38}
        />
      </mesh>
      {/* 10 individual contoured racing-style team bucket seats */}
      {seatXs.map((sx) => (
        <group key={sx} position={[sx, 0.18, -0.45]}>
          <mesh position={[0, 0.34, 0.08]}>
            <boxGeometry args={[0.56, 0.1, 0.48]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.48} />
          </mesh>
          <mesh position={[0, 0.72, -0.14]} rotation={[-0.14, 0, 0]}>
            <boxGeometry args={[0.54, 0.68, 0.1]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.48} />
          </mesh>
          <mesh position={[0, 1.09, -0.19]} rotation={[-0.14, 0, 0]}>
            <boxGeometry args={[0.42, 0.18, 0.09]} />
            <meshStandardMaterial color="#dc2626" roughness={0.46} />
          </mesh>
        </group>
      ))}
      {/* Front brushed stainless-steel lean rail */}
      <mesh position={[0, 0.92, 1.15]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.035, 0.035, 9.2, 8]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.26} metalness={0.88} />
      </mesh>
    </group>
  );
}

export function PlayingField({ venue, timeOfDay, activeMatch }: PlayingFieldProps) {
  const { field, sightScreens } = venue;
  const isNight = timeOfDay === 'night';

  const boundaryCushionRef = useRef<THREE.InstancedMesh>(null);

  const fieldPBR = useMemo(() => getSharedFieldPBR(), []);
  const ledTexture = useMemo(
    () => createLedRibbonTexture('perimeter', venue, activeMatch),
    [venue, activeMatch]
  );

  // Cycle 2: Custom GLSL enhanced materials for anisotropic turf, 11-pitch square & rolled-clay strip
  const turfShaderMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: fieldPBR.grass.map,
      roughnessMap: fieldPBR.grass.roughnessMap,
      normalMap: fieldPBR.grass.normalMap,
      normalScale: GRASS_NORMAL_SCALE,
      aoMap: fieldPBR.grass.aoMap,
      aoMapIntensity: 0.65,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.55,
    });
    const handle = applyTurfAnisotropicShader(mat);
    return { mat, handle };
  }, [fieldPBR]);

  const squareShaderMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: fieldPBR.pitchSquare.map,
      roughnessMap: fieldPBR.pitchSquare.roughnessMap,
      normalMap: fieldPBR.pitchSquare.normalMap,
      normalScale: SQUARE_NORMAL_SCALE,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.5,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const handle = applyPitchClayShader(mat, 'square-table');
    return { mat, handle };
  }, [fieldPBR]);

  const matchPitchShaderMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: fieldPBR.matchPitch.map,
      roughnessMap: fieldPBR.matchPitch.roughnessMap,
      normalMap: fieldPBR.matchPitch.normalMap,
      normalScale: PITCH_NORMAL_SCALE,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.6,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const handle = applyPitchClayShader(mat, 'match-strip');
    return { mat, handle };
  }, [fieldPBR]);

  // Update GLSL shader uniforms in-place on Day/Night toggle (zero recompilation)
  useEffect(() => {
    const nightVal = isNight ? 1.0 : 0.0;
    turfShaderMat.handle.uniforms.uIsNight.value = nightVal;
    turfShaderMat.handle.uniforms.uMowerBandWidth.value =
      (field.semiMinorX * 2) / 24;
    squareShaderMat.handle.uniforms.uIsNight.value = nightVal;
    matchPitchShaderMat.handle.uniforms.uIsNight.value = nightVal;
  }, [isNight, field.semiMinorX, turfShaderMat, squareShaderMat, matchPitchShaderMat]);

  useEffect(() => {
    return () => {
      turfShaderMat.mat.dispose();
      squareShaderMat.mat.dispose();
      matchPitchShaderMat.mat.dispose();
    };
  }, [turfShaderMat, squareShaderMat, matchPitchShaderMat]);

  // Clean venue-specific LED texture disposal on venue switch / unmount
  useEffect(() => {
    return () => {
      ledTexture.dispose();
    };
  }, [ledTexture]);

  // Animate scrolling digital LED perimeter advertising ribbon
  useFrame((_, rawDelta) => {
    ledTexture.offset.x = (ledTexture.offset.x + Math.min(rawDelta, 0.05) * 0.038) % 1;
  });

  const boundaryRopeGeom = useMemo(
    () => buildOvalTubeGeometry(field.boundarySemiMinorX, field.boundarySemiMajorZ, 0.16, 160),
    [field.boundarySemiMinorX, field.boundarySemiMajorZ]
  );

  // Concrete perimeter drainage gutter encircling the outfield apron just inside the LED ribbon
  const drainageGutterGeom = useMemo(
    () => buildOvalTubeGeometry(field.semiMinorX - 0.55, field.semiMajorZ - 0.55, 0.24, 160),
    [field.semiMinorX, field.semiMajorZ]
  );

  const ledRibbonGeom = useMemo(
    () => buildOvalRibbonWallGeometry(field.semiMinorX, field.semiMajorZ, 1.25, 160),
    [field.semiMinorX, field.semiMajorZ]
  );

  const thirtyYardGeom = useMemo(() => {
    const pts = buildThirtyYardCirclePoints();
    const curve = new THREE.CatmullRomCurve3(pts, true);
    return new THREE.TubeGeometry(curve, 144, 0.08, 6, true);
  }, []);

  const cushionGeom = useMemo(() => createTobleroneCushionGeometry(), []);

  // Clean GPU geometry disposal on venue switch / unmount
  useEffect(() => {
    return () => {
      boundaryRopeGeom.dispose();
      drainageGutterGeom.dispose();
      ledRibbonGeom.dispose();
      thirtyYardGeom.dispose();
    };
  }, [boundaryRopeGeom, drainageGutterGeom, ledRibbonGeom, thirtyYardGeom]);

  useEffect(() => {
    return () => {
      cushionGeom.dispose();
    };
  }, [cushionGeom]);

  // Populate 96 triangular Toblerone advertising boundary cushions flush on turf
  useEffect(() => {
    const mesh = boundaryCushionRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const count = 96;
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2;
      const x = (field.boundarySemiMinorX + 0.58) * Math.sin(theta);
      const z = -(field.boundarySemiMajorZ + 0.58) * Math.cos(theta);
      dummy.position.set(x, 0.01, z);
      dummy.rotation.set(0, Math.atan2(-x, -z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Subtle alternating warm/cool white tint so the PVC sponsor graphic texture reads cleanly
      color.set(i % 2 === 0 ? '#ffffff' : '#dce6f2');
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [field.boundarySemiMinorX, field.boundarySemiMajorZ]);

  const halfPitch = field.pitchLengthMeters / 2;
  const poppingOffset = halfPitch - 1.22;

  return (
    <group name="playing-field">
      {/* Oval Bermuda Grass Outfield with Cycle 2 Anisotropic GLSL + Velvet Fresnel Sheen */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[field.semiMinorX, field.semiMajorZ, 1]}
        position={[0, 0, 0]}
        material={turfShaderMat.mat}
        receiveShadow
      >
        <circleGeometry args={[1, 112]} />
      </mesh>

      {/* Precast Concrete Perimeter Drainage Gutter with Slotted Steel Grates */}
      <mesh geometry={drainageGutterGeom} position={[0, -0.14, 0]} receiveShadow>
        <meshStandardMaterial
          map={fieldPBR.gutter.map}
          roughnessMap={fieldPBR.gutter.roughnessMap}
          normalMap={fieldPBR.gutter.normalMap}
          normalScale={GUTTER_NORMAL_SCALE}
          aoMap={fieldPBR.gutter.aoMap}
          aoMapIntensity={0.7}
          roughness={0.88}
          metalness={0.18}
        />
      </mesh>

      {/* Outfield Needle-Punch Synthetic Perimeter Apron Track */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[field.semiMinorX + 3.2, field.semiMajorZ + 3.2, 1]}
        position={[0, -0.04, 0]}
        receiveShadow
      >
        <circleGeometry args={[1, 112]} />
        <meshStandardMaterial
          map={fieldPBR.apron.map}
          roughnessMap={fieldPBR.apron.roughnessMap}
          normalMap={fieldPBR.apron.normalMap}
          normalScale={APRON_NORMAL_SCALE}
          roughness={0.96}
          metalness={0.0}
          envMapIntensity={0.4}
        />
      </mesh>

      {/* 30-Yard Inner Fielding Circle (lit chalk so shadows fall across it naturally) */}
      <mesh geometry={thirtyYardGeom} receiveShadow>
        <meshStandardMaterial color="#eef2f6" roughness={0.88} metalness={0.0} />
      </mesh>

      {/* Cohesive 11-Pitch Central Square (34.5m x 22.8m) with Cycle 2 Clay/Turf GLSL */}
      <mesh
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={squareShaderMat.mat}
        receiveShadow
      >
        <planeGeometry args={[34.5, 22.8]} />
      </mesh>

      {/* Central Match Pitch Strip: 20.12m long x 3.05m wide with Cycle 2 Rolled-Clay GLSL */}
      <mesh
        position={[0, 0.036, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={matchPitchShaderMat.mat}
        receiveShadow
      >
        <planeGeometry args={[field.pitchWidthMeters, field.pitchLengthMeters]} />
      </mesh>

      {/* Crisp Lit White Batting / Bowling / Return / Wide Creases */}
      {[-1, 1].map((dir) => (
        <group key={dir}>
          <mesh position={[0, 0.048, dir * halfPitch]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[2.64, 0.065]} />
            <meshStandardMaterial color="#eef2f6" roughness={0.88} polygonOffset polygonOffsetFactor={-4} />
          </mesh>
          <mesh position={[0, 0.048, dir * poppingOffset]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[3.66, 0.065]} />
            <meshStandardMaterial color="#eef2f6" roughness={0.88} polygonOffset polygonOffsetFactor={-4} />
          </mesh>
          {[-1.32, 1.32].map((xCrease, idx) => (
            <mesh
              key={idx}
              position={[xCrease, 0.048, dir * (halfPitch + 0.1)]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
            >
              <planeGeometry args={[0.065, 2.5]} />
              <meshStandardMaterial color="#eef2f6" roughness={0.88} polygonOffset polygonOffsetFactor={-4} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Stumps & Bails at North & South Ends */}
      <StumpSet zPos={-halfPitch} isNight={isNight} />
      <StumpSet zPos={halfPitch} isNight={isNight} />

      {/* White Boundary Rope */}
      <mesh geometry={boundaryRopeGeom} receiveShadow>
        <meshStandardMaterial color="#e6ebf0" roughness={0.62} metalness={0.02} />
      </mesh>

      {/* 96 Instanced Beveled Triangular Toblerone Boundary Sponsor Cushions */}
      <instancedMesh
        ref={boundaryCushionRef}
        geometry={cushionGeom}
        args={[undefined, undefined, 96]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={fieldPBR.cushion.map}
          roughnessMap={fieldPBR.cushion.roughnessMap}
          normalMap={fieldPBR.cushion.normalMap}
          normalScale={CUSHION_NORMAL_SCALE}
          roughness={0.65}
          metalness={0.04}
        />
      </instancedMesh>

      {/* Perimeter Digital LED Advertising Ribbon */}
      <mesh geometry={ledRibbonGeom}>
        <meshStandardMaterial
          map={ledTexture}
          emissiveMap={ledTexture}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 1.35 : 0.45}
          toneMapped={!isNight}
          roughness={0.3}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Team Dugouts flanking the North Pavilion End */}
      <TeamDugout position={[-18, 0, -(field.semiMajorZ - 3.5)]} rotationY={0.22} />
      <TeamDugout position={[18, 0, -(field.semiMajorZ - 3.5)]} rotationY={-0.22} />

      {/* North & South Architectural Louvered Matte Sight Screens */}
      {sightScreens.map((screen) => {
        const isNorth = screen.angleDeg === 0;
        const z = isNorth
          ? -(field.semiMajorZ + screen.radialOffsetMeters)
          : field.semiMajorZ + screen.radialOffsetMeters;
        return (
          <group
            key={screen.id}
            position={[0, screen.heightMeters / 2, z]}
            rotation={[0, isNorth ? 0 : Math.PI, 0]}
          >
            {/* Matte charcoal horizontal anti-glare louvers */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[screen.widthMeters, screen.heightMeters, 0.45]} />
              <meshStandardMaterial
                map={fieldPBR.sightScreen.map}
                roughnessMap={fieldPBR.sightScreen.roughnessMap}
                normalMap={fieldPBR.sightScreen.normalMap}
                normalScale={SIGHT_SCREEN_NORMAL_SCALE}
                aoMap={fieldPBR.sightScreen.aoMap}
                aoMapIntensity={0.75}
                roughness={0.95}
                metalness={0.06}
              />
            </mesh>
            {/* Outer architectural steel frame */}
            <mesh position={[0, screen.heightMeters / 2 + 0.16, 0]}>
              <boxGeometry args={[screen.widthMeters + 0.6, 0.32, 0.7]} />
              <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
            </mesh>
            {[-screen.widthMeters / 2 - 0.15, screen.widthMeters / 2 + 0.15].map((sx, i) => (
              <mesh key={i} position={[sx, 0, 0]}>
                <boxGeometry args={[0.32, screen.heightMeters + 0.4, 0.7]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
              </mesh>
            ))}
            {/* Rear structural steel A-frame wind-bracing struts & rolling bogie rails */}
            {[-screen.widthMeters * 0.36, -screen.widthMeters * 0.12, screen.widthMeters * 0.12, screen.widthMeters * 0.36].map((bx, i) => (
              <mesh
                key={`brace-${i}`}
                position={[bx, -screen.heightMeters * 0.1, -1.25]}
                rotation={[0.32, 0, 0]}
              >
                <cylinderGeometry args={[0.09, 0.11, screen.heightMeters * 0.86, 6]} />
                <meshStandardMaterial color="#475569" roughness={0.42} metalness={0.7} />
              </mesh>
            ))}
            {[-0.6, -2.35].map((rz, i) => (
              <mesh key={`rail-${i}`} position={[0, -screen.heightMeters / 2 + 0.12, rz]}>
                <boxGeometry args={[screen.widthMeters + 2.4, 0.24, 0.3]} />
                <meshStandardMaterial color="#273244" roughness={0.48} metalness={0.74} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}
