import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getStandFocusCamera, ovalPoint } from '../data/stadiums/seatGenerator';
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

// Symmetrical 3/4 South-facing Eagle View cleanly between the 135 deg (SE) and 225 deg (SW)
// corner floodlight towers so all 4 towers frame the stadium flanks without blocking the bowl.
const OVERVIEW_POS = new THREE.Vector3(24, 138, 224);
const OVERVIEW_TARGET = new THREE.Vector3(0, 8, 0);
const OVERVIEW_FOV = 46;
const BLOCK_FOV = 46;
const SEAT_POV_FOV = 70;

const MAX_YAW_RAD = THREE.MathUtils.degToRad(55);
const MAX_PITCH_RAD = THREE.MathUtils.degToRad(25);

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

  // Transition targets for damped interpolation
  const desiredPos = useRef(OVERVIEW_POS.clone());
  const desiredTarget = useRef(OVERVIEW_TARGET.clone());
  const desiredFov = useRef(OVERVIEW_FOV);
  const isTransitioning = useRef(true);

  // First-person constrained look-around state for Seat POV ('seat')
  const baseYaw = useRef(0);
  const basePitch = useRef(0);
  const targetOffsetYaw = useRef(0);
  const targetOffsetPitch = useRef(0);
  const currentOffsetYaw = useRef(0);
  const currentOffsetPitch = useRef(0);
  const isDraggingPov = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const lookEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const lookQuat = useRef(new THREE.Quaternion());

  // Update camera targets whenever stage, stand, seat, or 8-shot automated tour changes
  useEffect(() => {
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
        { pos: ovalPoint(rOuter + 28, Math.PI / 4, roofY + 24, venue), target: ovalPoint(rOuter - 12, Math.PI / 4, roofY - 4, venue), fov: 48 },
        { pos: [26, 9, 44], target: [0, 0.6, 0], fov: 52 },
        { pos: ovalPoint(rOuter - 8, (5 * Math.PI) / 4, roofY - 6, venue), target: [0, 3, 0], fov: 62 },
      ];
      const shot = shots[tourShotIndex % shots.length];
      desiredPos.current.set(...shot.pos);
      desiredTarget.current.set(...shot.target);
      desiredFov.current = shot.fov;
      isTransitioning.current = true;
      return;
    }

    if (stage === 'overview') {
      const scaleFactor = venue.field.semiMajorZ / 80;
      desiredPos.current.set(
        OVERVIEW_POS.x * scaleFactor,
        OVERVIEW_POS.y * scaleFactor,
        OVERVIEW_POS.z * scaleFactor
      );
      desiredTarget.current.copy(OVERVIEW_TARGET);
      desiredFov.current = OVERVIEW_FOV;
      isTransitioning.current = true;
    } else if (stage === 'block' && focusedStand) {
      const { position, target } = getStandFocusCamera(focusedStand, venue);
      desiredPos.current.set(...position);
      desiredTarget.current.set(...target);
      desiredFov.current = BLOCK_FOV;
      isTransitioning.current = true;
    } else if (stage === 'seat' && selectedSeat) {
      desiredPos.current.set(...selectedSeat.eyePosition);
      desiredTarget.current.set(...selectedSeat.lookAt);
      desiredFov.current = SEAT_POV_FOV;
      isTransitioning.current = true;

      // Compute natural yaw & pitch from eyePosition to lookAt
      const dir = new THREE.Vector3()
        .subVectors(desiredTarget.current, desiredPos.current)
        .normalize();
      baseYaw.current = Math.atan2(-dir.x, -dir.z);
      basePitch.current = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));

      // Reset look-around offsets when jumping to a new seat
      targetOffsetYaw.current = 0;
      targetOffsetPitch.current = 0;
    }
  }, [venue, stage, focusedStand, selectedSeat, isTourActive, tourShotIndex]);

  // Constrained look-around pointer drag in Seat POV mode (±55° yaw, ±25° pitch)
  useEffect(() => {
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (stage !== 'seat') return;
      isDraggingPov.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      dom.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stage !== 'seat' || !isDraggingPov.current) return;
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
      if (isDraggingPov.current) {
        isDraggingPov.current = false;
        dom.style.cursor = stage === 'seat' ? 'grab' : 'auto';
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    if (stage === 'seat') {
      dom.style.cursor = 'grab';
    } else {
      dom.style.cursor = 'auto';
    }

    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.style.cursor = 'auto';
    };
  }, [gl, stage]);

  // Cancel auto-glide in overview/block if user interacts with OrbitControls
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const onStart = () => {
      if (stage !== 'seat') {
        isTransitioning.current = false;
      }
    };
    controls.addEventListener('start', onStart);
    return () => {
      controls.removeEventListener('start', onStart);
    };
  }, [stage]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const persp = camera as THREE.PerspectiveCamera;

    // Physically grounded frame-rate-independent FOV damping
    if (Math.abs(persp.fov - desiredFov.current) > 0.05) {
      persp.fov = THREE.MathUtils.damp(persp.fov, desiredFov.current, 5.2, delta);
      persp.updateProjectionMatrix();
    }

    if (stage === 'seat' && selectedSeat) {
      // Steady architectural damping to exact eyePosition (seat.y + 1.15m)
      persp.position.x = THREE.MathUtils.damp(persp.position.x, desiredPos.current.x, 5.5, delta);
      persp.position.y = THREE.MathUtils.damp(persp.position.y, desiredPos.current.y, 5.5, delta);
      persp.position.z = THREE.MathUtils.damp(persp.position.z, desiredPos.current.z, 5.5, delta);

      // Smooth damped look-around offsets (zero overshoot)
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
      return;
    }

    // Overview & Block Focus stages use damped OrbitControls
    const controls = controlsRef.current;
    if (controls) {
      if (isTransitioning.current) {
        persp.position.x = THREE.MathUtils.damp(persp.position.x, desiredPos.current.x, 5.0, delta);
        persp.position.y = THREE.MathUtils.damp(persp.position.y, desiredPos.current.y, 5.0, delta);
        persp.position.z = THREE.MathUtils.damp(persp.position.z, desiredPos.current.z, 5.0, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.current.x, 5.0, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.current.y, 5.0, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.current.z, 5.0, delta);
        if (
          persp.position.distanceTo(desiredPos.current) < 0.35 &&
          controls.target.distanceTo(desiredTarget.current) < 0.35
        ) {
          isTransitioning.current = false;
        }
      }
      controls.update();

      // When zoomed into a section ('block'), keep the camera strictly inside the stadium bowl
      // so scrolling or orbiting never exits the stadium (exterior freedom is only in 'overview')
      if (stage === 'block' && !isTransitioning.current) {
        const innerRx = Math.max(
          20,
          venue.field.semiMinorX + venue.architecture.roofInnerRadialOffset - 4
        );
        const innerRz = Math.max(
          20,
          venue.field.semiMajorZ + venue.architecture.roofInnerRadialOffset - 4
        );
        const normPos = Math.hypot(persp.position.x / innerRx, persp.position.z / innerRz);
        if (normPos > 1) {
          persp.position.x /= normPos;
          persp.position.z /= normPos;
        }
        const minCamY = 3.5;
        const maxCamY = Math.max(minCamY + 4, venue.architecture.roofInnerHeightY - 3.5);
        persp.position.y = THREE.MathUtils.clamp(persp.position.y, minCamY, maxCamY);

        // Also keep pan target inside the seating bowl
        const targetRx = venue.field.semiMinorX + venue.architecture.seatingDepthMeters - 2;
        const targetRz = venue.field.semiMajorZ + venue.architecture.seatingDepthMeters - 2;
        const normTarget = Math.hypot(
          controls.target.x / targetRx,
          controls.target.z / targetRz
        );
        if (normTarget > 1) {
          controls.target.x /= normTarget;
          controls.target.z /= normTarget;
        }
        controls.target.y = THREE.MathUtils.clamp(
          controls.target.y,
          1.5,
          venue.architecture.roofInnerHeightY - 2
        );
        persp.lookAt(controls.target);
      }
    }
  });

  const maxInteriorDistance = Math.round(
    Math.min(venue.field.semiMinorX, venue.field.semiMajorZ) * 1.45
  );

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={stage !== 'seat'}
      enableDamping
      dampingFactor={0.07}
      enablePan={stage === 'block'}
      minDistance={stage === 'block' ? 14 : 92}
      maxDistance={stage === 'block' ? maxInteriorDistance : 295}
      minPolarAngle={stage === 'block' ? 0.42 : 0.18}
      maxPolarAngle={stage === 'block' ? Math.PI * 0.495 : Math.PI * 0.445}
    />
  );
}
