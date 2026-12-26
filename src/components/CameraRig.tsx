import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  getStandFocusCamera,
  ovalPoint,
  tierHeightMod,
} from '../data/stadiums/seatGenerator';
import type { CameraStage, SeatNode, StandConfig, VenueConfig } from '../types/venue';

export const TOUR_SHOT_LABELS = [
  '1. Aerial 3/4 Overview',
  '2. North End Sightline',
  '3. East Square Profile',
  '4. South End Sightline',
  '5. West Square Profile',
  '6. Roof & Floodlight Rig',
  '7. 11-Pitch Central Square',
  '8. Upper Rim Panorama',
] as const;

interface CameraRigProps {
  venue: VenueConfig;
  stage: CameraStage;
  focusedStand: StandConfig | null;
  selectedSeat: SeatNode | null;
  isTourActive?: boolean;
  tourShotIndex?: number;
}

const OVERVIEW_POS = new THREE.Vector3(24, 138, 224);
const OVERVIEW_TARGET = new THREE.Vector3(0, 8, 0);
const OVERVIEW_FOV = 46;
const BLOCK_FOV = 46;
const SEAT_POV_FOV = 70;

const MAX_YAW_RAD = THREE.MathUtils.degToRad(55);
const MAX_PITCH_RAD = THREE.MathUtils.degToRad(25);

function isAngleCoveredAt(venue: VenueConfig, thetaRad: number): boolean {
  if (venue.architecture.hasFullRoofRing !== false) return true;
  const ranges = venue.architecture.coveredAngleRangesDeg;
  if (!ranges || ranges.length === 0) return false;
  const deg = (((thetaRad * 180) / Math.PI) % 360 + 360) % 360;
  return ranges.some(([sRaw, eRaw]) => {
    const s = ((sRaw % 360) + 360) % 360;
    const e = ((eRaw % 360) + 360) % 360;
    return s <= e ? deg >= s && deg <= e : deg >= s || deg <= e;
  });
}

function resolveOvalCoords(
  x: number,
  z: number,
  venue: VenueConfig
): { rOff: number; theta: number } {
  const rx0 = Math.max(20, venue.field.semiMinorX);
  const rz0 = Math.max(20, venue.field.semiMajorZ);
  let theta = Math.atan2(x / rx0, -z / rz0);
  let rOff = 0;
  for (let iter = 0; iter < 3; iter++) {
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const baseDist = Math.hypot(rx0 * s, rz0 * c);
    rOff = Math.hypot(x, z) - baseDist;
    theta = Math.atan2(x / Math.max(8, rx0 + rOff), -z / Math.max(8, rz0 + rOff));
  }
  return { rOff, theta };
}

/**
 * Exact continuous Lower -> Club -> Upper + tierHeightMod concrete riser surface elevation
 * plus 2.8m camera clearance (returns 2.8m when inside the oval playing turf).
 */
function getInteriorBowlSafeY(
  rOff: number,
  theta: number,
  venue: VenueConfig
): number {
  if (rOff <= 0.0) {
    return 2.8;
  }

  const lower = venue.tiers.find((t) => t.id === 'lower') ?? venue.tiers[0];
  const club = venue.tiers.find((t) => t.id === 'club');
  const upper = venue.tiers.find((t) => t.id === 'upper') ?? venue.tiers[venue.tiers.length - 1];

  let bowlY = lower.elevationStartMeters;
  if (rOff <= lower.radialEndMeters) {
    const t = THREE.MathUtils.clamp(
      (rOff - lower.radialStartMeters) /
        Math.max(1, lower.radialEndMeters - lower.radialStartMeters),
      0,
      1
    );
    bowlY =
      lower.elevationStartMeters +
      t * (lower.elevationEndMeters - lower.elevationStartMeters);
  } else if (club && rOff <= upper.radialStartMeters) {
    const t = THREE.MathUtils.clamp(
      (rOff - lower.radialEndMeters) /
        Math.max(1, upper.radialStartMeters - lower.radialEndMeters),
      0,
      1
    );
    bowlY =
      lower.elevationEndMeters +
      t * (upper.elevationStartMeters - lower.elevationEndMeters);
  } else {
    const t = THREE.MathUtils.clamp(
      (rOff - upper.radialStartMeters) /
        Math.max(1, upper.radialEndMeters - upper.radialStartMeters),
      0,
      1
    );
    bowlY =
      upper.elevationStartMeters +
      t * (upper.elevationEndMeters - upper.elevationStartMeters) +
      tierHeightMod(venue, theta, t, 'upper');
  }

  return bowlY + 2.8;
}

function getMinSafeCameraY(
  rOff: number,
  theta: number,
  venue: VenueConfig,
  stage: CameraStage
): number {
  const upper = venue.tiers.find((t) => t.id === 'upper') ?? venue.tiers[venue.tiers.length - 1];
  const outerBowlR = (upper?.radialEndMeters ?? venue.architecture.seatingDepthMeters) + 2.5;

  if (stage === 'overview') {
    const roofClearY =
      Math.max(
        venue.architecture.roofInnerHeightY + 4.5,
        venue.architecture.roofOuterHeightY + 6.5
      );
    const riseIn = THREE.MathUtils.smoothstep(rOff, -14.0, 2.0);
    const fallOut = 1.0 - THREE.MathUtils.smoothstep(rOff, outerBowlR + 2.0, outerBowlR + 18.0);
    const envelope = riseIn * fallOut;
    return 3.5 + envelope * (roofClearY - 3.5);
  }

  return getInteriorBowlSafeY(rOff, theta, venue);
}

export function CameraRig({
  venue,
  stage,
  focusedStand,
  selectedSeat,
  isTourActive = false,
  tourShotIndex = 0,
}: CameraRigProps) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const desiredPos = useRef(OVERVIEW_POS.clone());
  const desiredTarget = useRef(OVERVIEW_TARGET.clone());
  const desiredFov = useRef(OVERVIEW_FOV);
  const isTransitioning = useRef(true);

  // Smart Dual-Zone Eagle View state:
  // false = outside viewing exterior walls/facade; true = locked smoothly inside stadium bowl
  const overviewInsideBowlRef = useRef(false);
  const lastWheelZoomOutMs = useRef(0);
  const lastWheelInMs = useRef(0);

  const baseYaw = useRef(0);
  const basePitch = useRef(0);
  const targetOffsetYaw = useRef(0);
  const targetOffsetPitch = useRef(0);
  const currentOffsetYaw = useRef(0);
  const currentOffsetPitch = useRef(0);
  const isDraggingPov = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const orbitDragStart = useRef<{ x: number; y: number } | null>(null);
  const lookEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const lookQuat = useRef(new THREE.Quaternion());
  const forwardVec = useRef(new THREE.Vector3());

  const handoffToOrbitControls = useCallback(
    (snapToDesired: boolean) => {
      const controls = controlsRef.current;
      const persp = camera as THREE.PerspectiveCamera;
      isTransitioning.current = false;
      if (!controls) return;

      if (snapToDesired) {
        persp.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
      }
      persp.lookAt(controls.target);
      controls.saveState();
      controls.reset();
      controls.enabled = stage !== 'seat' && !isTourActive;
    },
    [camera, stage, isTourActive]
  );

  // Update camera targets whenever stage, stand, seat, or 8-shot automated tour changes
  useEffect(() => {
    const startGlide = () => {
      isTransitioning.current = true;
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
    };

    if (isTourActive) {
      const s = venue.field.semiMajorZ / 80;
      const roofY = venue.architecture.roofInnerHeightY;
      const rOuter = venue.architecture.roofOuterRadialOffset;
      const shots: { pos: [number, number, number]; target: [number, number, number]; fov: number }[] = [
        { pos: [148 * s, 128 * s, 168 * s], target: [0, 8, 0], fov: 46 },
        { pos: ovalPoint(18, 0, 14, venue), target: [0, 2, 24], fov: 56 },
        { pos: ovalPoint(22, Math.PI / 2, 18, venue), target: [0, 4, 0], fov: 54 },
        { pos: ovalPoint(18, Math.PI, 14, venue), target: [0, 2, -24], fov: 56 },
        { pos: ovalPoint(22, (3 * Math.PI) / 2, 18, venue), target: [0, 4, 0], fov: 54 },
        {
          pos: ovalPoint(rOuter + 28, Math.PI / 4, roofY + 24, venue),
          target: ovalPoint(rOuter - 12, Math.PI / 4, roofY - 4, venue),
          fov: 48,
        },
        { pos: [26, 9, 44], target: [0, 0.6, 0], fov: 52 },
        { pos: ovalPoint(rOuter - 8, (5 * Math.PI) / 4, roofY - 6, venue), target: [0, 3, 0], fov: 62 },
      ];
      const shot = shots[tourShotIndex % shots.length];
      desiredPos.current.set(...shot.pos);
      desiredTarget.current.set(...shot.target);
      desiredFov.current = shot.fov;
      startGlide();
      return;
    }

    if (stage === 'overview') {
      overviewInsideBowlRef.current = false;
      const scaleFactor = venue.field.semiMajorZ / 80;
      desiredPos.current.set(
        OVERVIEW_POS.x * scaleFactor,
        OVERVIEW_POS.y * scaleFactor,
        OVERVIEW_POS.z * scaleFactor
      );
      desiredTarget.current.copy(OVERVIEW_TARGET);
      desiredFov.current = OVERVIEW_FOV;
      startGlide();
    } else if (stage === 'block' && focusedStand) {
      const { position, target } = getStandFocusCamera(focusedStand, venue);
      desiredPos.current.set(...position);
      desiredTarget.current.set(...target);
      desiredFov.current = BLOCK_FOV;
      startGlide();
    } else if (stage === 'seat' && selectedSeat) {
      desiredPos.current.set(...selectedSeat.eyePosition);
      desiredTarget.current.set(...selectedSeat.lookAt);
      desiredFov.current = SEAT_POV_FOV;
      startGlide();

      const dir = new THREE.Vector3()
        .subVectors(desiredTarget.current, desiredPos.current)
        .normalize();
      baseYaw.current = Math.atan2(-dir.x, -dir.z);
      basePitch.current = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));

      targetOffsetYaw.current = 0;
      targetOffsetPitch.current = 0;
    }
  }, [venue, stage, focusedStand, selectedSeat, isTourActive, tourShotIndex]);

  // Pointer & wheel handling
  useEffect(() => {
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (stage !== 'seat') {
        orbitDragStart.current = { x: e.clientX, y: e.clientY };
        return;
      }
      isDraggingPov.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      dom.style.cursor = 'grabbing';
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0) {
        lastWheelZoomOutMs.current = performance.now();
      } else if (e.deltaY < 0) {
        lastWheelInMs.current = performance.now();
      }
      if (stage !== 'seat' && !isTourActive && isTransitioning.current) {
        handoffToOrbitControls(false);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stage !== 'seat') {
        if (
          orbitDragStart.current &&
          !isTourActive &&
          isTransitioning.current &&
          Math.hypot(
            e.clientX - orbitDragStart.current.x,
            e.clientY - orbitDragStart.current.y
          ) > 6
        ) {
          orbitDragStart.current = null;
          handoffToOrbitControls(false);
        }
        return;
      }

      if (!isDraggingPov.current) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };

      const sensitivity = 0.0032;
      targetOffsetYaw.current = THREE.MathUtils.clamp(
        targetOffsetYaw.current + dx * sensitivity,
        -MAX_YAW_RAD,
        MAX_YAW_RAD
      );
      targetOffsetPitch.current = THREE.MathUtils.clamp(
        targetOffsetPitch.current + dy * sensitivity,
        -MAX_PITCH_RAD,
        MAX_PITCH_RAD
      );
    };

    const onPointerUp = () => {
      orbitDragStart.current = null;
      if (isDraggingPov.current) {
        isDraggingPov.current = false;
        dom.style.cursor = stage === 'seat' ? 'grab' : 'auto';
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    dom.style.cursor = stage === 'seat' ? 'grab' : 'auto';

    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.style.cursor = 'auto';
    };
  }, [gl, stage, isTourActive, handoffToOrbitControls]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const persp = camera as THREE.PerspectiveCamera;
    const controls = controlsRef.current;

    const targetNear = stage === 'seat' ? 0.18 : 0.55;
    const fovDiff = Math.abs(persp.fov - desiredFov.current) > 0.05;
    const nearDiff = Math.abs(persp.near - targetNear) > 0.01;
    if (fovDiff || nearDiff) {
      if (fovDiff) {
        persp.fov = THREE.MathUtils.damp(persp.fov, desiredFov.current, 5.2, delta);
      }
      if (nearDiff) {
        persp.near = targetNear;
      }
      persp.updateProjectionMatrix();
    }

    if (stage === 'seat' && selectedSeat) {
      if (controls && controls.enabled) {
        controls.enabled = false;
      }
      persp.position.x = THREE.MathUtils.damp(persp.position.x, desiredPos.current.x, 5.8, delta);
      persp.position.y = THREE.MathUtils.damp(persp.position.y, desiredPos.current.y, 5.8, delta);
      persp.position.z = THREE.MathUtils.damp(persp.position.z, desiredPos.current.z, 5.8, delta);

      currentOffsetYaw.current = THREE.MathUtils.damp(
        currentOffsetYaw.current,
        targetOffsetYaw.current,
        9.5,
        delta
      );
      currentOffsetPitch.current = THREE.MathUtils.damp(
        currentOffsetPitch.current,
        targetOffsetPitch.current,
        9.5,
        delta
      );

      lookEuler.current.set(
        THREE.MathUtils.clamp(
          basePitch.current + currentOffsetPitch.current,
          -Math.PI * 0.42,
          Math.PI * 0.42
        ),
        baseYaw.current + currentOffsetYaw.current,
        0,
        'YXZ'
      );
      lookQuat.current.setFromEuler(lookEuler.current);
      const slerpFactor = 1 - Math.exp(-10.5 * delta);
      persp.quaternion.slerp(lookQuat.current, slerpFactor);

      if (controls) {
        forwardVec.current.set(0, 0, -1).applyQuaternion(persp.quaternion);
        controls.target.copy(persp.position).addScaledVector(forwardVec.current, 24);
      }
      return;
    }

    if (!controls) return;

    if (isTransitioning.current) {
      if (controls.enabled) {
        controls.enabled = false;
      }

      persp.position.x = THREE.MathUtils.damp(persp.position.x, desiredPos.current.x, 5.2, delta);
      persp.position.y = THREE.MathUtils.damp(persp.position.y, desiredPos.current.y, 5.2, delta);
      persp.position.z = THREE.MathUtils.damp(persp.position.z, desiredPos.current.z, 5.2, delta);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.current.x, 5.2, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.current.y, 5.2, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.current.z, 5.2, delta);

      const dx = persp.position.x - controls.target.x;
      const dz = persp.position.z - controls.target.z;
      const hDist = Math.hypot(dx, dz);
      if (hDist < 18) {
        const push = 18 - hDist;
        const fallbackAngle = Math.atan2(
          desiredPos.current.z - desiredTarget.current.z,
          desiredPos.current.x - desiredTarget.current.x
        );
        const nx = hDist > 0.5 ? dx / hDist : -Math.sin(fallbackAngle);
        const nz = hDist > 0.5 ? dz / hDist : Math.cos(fallbackAngle);
        persp.position.x += nx * push * 0.3;
        persp.position.z += nz * push * 0.3;
      }

      const trOval = resolveOvalCoords(persp.position.x, persp.position.z, venue);
      const trMinY = getMinSafeCameraY(trOval.rOff, trOval.theta, venue, stage);
      if (persp.position.y < trMinY) {
        persp.position.y = THREE.MathUtils.damp(persp.position.y, trMinY, 9.0, delta);
      }

      persp.lookAt(controls.target);

      if (
        persp.position.distanceTo(desiredPos.current) < 0.08 &&
        controls.target.distanceTo(desiredTarget.current) < 0.08
      ) {
        handoffToOrbitControls(true);
      }
      return;
    }

    if (
      !Number.isFinite(persp.position.x) ||
      !Number.isFinite(persp.position.y) ||
      !Number.isFinite(persp.position.z)
    ) {
      handoffToOrbitControls(true);
      return;
    }

    const { rOff, theta } = resolveOvalCoords(persp.position.x, persp.position.z, venue);
    const upperTier = venue.tiers[venue.tiers.length - 1];
    const maxInteriorROff =
      (upperTier?.radialEndMeters ?? venue.architecture.seatingDepthMeters) - 2.0;

    if (stage === 'block') {
      let clamped = false;
      let clampedROff = rOff;
      if (rOff > maxInteriorROff) {
        clampedROff = maxInteriorROff;
        const [cx, , cz] = ovalPoint(clampedROff, theta, persp.position.y, venue);
        persp.position.x = cx;
        persp.position.z = cz;
        clamped = true;
      }

      const minSafeY = getInteriorBowlSafeY(clampedROff, theta, venue);
      const underCanopy =
        isAngleCoveredAt(venue, theta) &&
        clampedROff >= venue.architecture.roofInnerRadialOffset - 2.0;
      const maxSafeY = underCanopy
        ? Math.max(minSafeY + 1.2, venue.architecture.roofInnerHeightY - 2.2)
        : Math.max(minSafeY + 4.0, venue.architecture.roofOuterHeightY + 4.0);

      if (persp.position.y < minSafeY || persp.position.y > maxSafeY) {
        persp.position.y = THREE.MathUtils.clamp(persp.position.y, minSafeY, maxSafeY);
        clamped = true;
      }

      const targetOval = resolveOvalCoords(controls.target.x, controls.target.z, venue);
      if (targetOval.rOff > maxInteriorROff) {
        const [tx, , tz] = ovalPoint(maxInteriorROff, targetOval.theta, controls.target.y, venue);
        controls.target.x = tx;
        controls.target.z = tz;
        clamped = true;
      }
      const maxTargetY = venue.architecture.roofInnerHeightY - 1.5;
      if (controls.target.y < 1.2 || controls.target.y > maxTargetY) {
        controls.target.y = THREE.MathUtils.clamp(controls.target.y, 1.2, maxTargetY);
        clamped = true;
      }

      if (clamped) {
        persp.lookAt(controls.target);
      }
    } else if (stage === 'overview') {
      const outerFacadeROff =
        Math.max(upperTier?.radialEndMeters ?? 52, venue.architecture.roofOuterRadialOffset) + 6.5;
      const roofTopClearY =
        Math.max(venue.architecture.roofInnerHeightY, venue.architecture.roofOuterHeightY) + 5.5;
      const nowMs = performance.now();

      // State transitions between Exterior Wall View and Interior Bowl View
      if (!overviewInsideBowlRef.current && rOff <= maxInteriorROff + 0.5) {
        overviewInsideBowlRef.current = true;
      } else if (
        overviewInsideBowlRef.current &&
        nowMs - lastWheelZoomOutMs.current < 260 &&
        persp.position.y > roofTopClearY - 2.0 &&
        rOff > maxInteriorROff - 3.0
      ) {
        overviewInsideBowlRef.current = false;
      }

      let clamped = false;

      if (overviewInsideBowlRef.current) {
        // Locked inside stadium bowl: parallel-to-ground orbit never escapes behind exterior wall
        let clampedROff = rOff;
        if (rOff > maxInteriorROff) {
          clampedROff = maxInteriorROff;
          const [cx, , cz] = ovalPoint(clampedROff, theta, persp.position.y, venue);
          persp.position.x = cx;
          persp.position.z = cz;
          clamped = true;
        }

        const minSafeY = getInteriorBowlSafeY(clampedROff, theta, venue);
        const underCanopy =
          isAngleCoveredAt(venue, theta) &&
          clampedROff >= venue.architecture.roofInnerRadialOffset - 2.0;

        if (persp.position.y < minSafeY) {
          persp.position.y = minSafeY;
          clamped = true;
        } else if (underCanopy && persp.position.y < roofTopClearY) {
          const maxUnderCanopyY = Math.max(
            minSafeY + 1.2,
            venue.architecture.roofInnerHeightY - 2.2
          );
          if (persp.position.y > maxUnderCanopyY) {
            persp.position.y = maxUnderCanopyY;
            clamped = true;
          }
        }
      } else {
        // Outside stadium viewing exterior walls/facade
        if (persp.position.y < 3.5) {
          persp.position.y = 3.5;
          clamped = true;
        }

        if (persp.position.y < roofTopClearY && rOff < outerFacadeROff) {
          if (nowMs - lastWheelInMs.current <= 220) {
            // Actively zooming inward: step cleanly inside the stadium bowl
            overviewInsideBowlRef.current = true;
            const entryROff = maxInteriorROff - 1.5;
            const [ix, , iz] = ovalPoint(entryROff, theta, persp.position.y, venue);
            persp.position.x = ix;
            persp.position.z = iz;
            const minEntryY = getInteriorBowlSafeY(entryROff, theta, venue);
            if (persp.position.y < minEntryY) {
              persp.position.y = minEntryY;
            }
            clamped = true;
          } else {
            // Parallel-to-ground orbit outside: keep cleanly outside exterior walls
            const [ox, , oz] = ovalPoint(outerFacadeROff, theta, persp.position.y, venue);
            persp.position.x = ox;
            persp.position.z = oz;
            clamped = true;
          }
        }
      }

      if (clamped) {
        persp.lookAt(controls.target);
        controls.update();
      }
    }
  });

  const maxInteriorDistance = Math.round(
    Math.max(venue.field.semiMinorX, venue.field.semiMajorZ) * 1.7 +
      venue.architecture.seatingDepthMeters * 0.7
  );

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.07}
      enablePan={stage === 'block'}
      minDistance={stage === 'block' ? 12 : 28}
      maxDistance={stage === 'block' ? maxInteriorDistance : 310}
      minPolarAngle={stage === 'block' ? 0.22 : 0.12}
      maxPolarAngle={stage === 'block' ? Math.PI * 0.53 : Math.PI * 0.488}
    />
  );
}
