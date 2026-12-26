import { type RefObject, Suspense, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { StadiumLighting } from './stadium/StadiumLighting';
import { PlayingField } from './stadium/PlayingField';
import { CaptainMatchHologram } from './stadium/CaptainMatchHologram';
import { StadiumPavilionAndDugouts } from './stadium/StadiumPavilionAndDugouts';
import { StadiumGlbModel } from './stadium/StadiumGlbModel';
import { ProceduralStadiumBowl } from './stadium/ProceduralStadiumBowl';
import { StadiumFootpaths } from './stadium/StadiumFootpaths';
import { StadiumAtmosphere } from './stadium/StadiumAtmosphere';
import { InstancedSeats, type HoveredSectionInfo } from './stadium/InstancedSeats';
import { CameraRig } from './CameraRig';
import type {
  CameraStage,
  IplMatchFixture,
  SeatNode,
  StandConfig,
  TimeOfDay,
  VenueConfig,
} from '../types/venue';
import type { SeatStatusMap } from '../services/bookingRepository';
import type { VenueWeatherState } from '../services/weatherService';

function ToneMappingExposureController({
  timeOfDay,
  cameraStage,
}: {
  timeOfDay: TimeOfDay;
  cameraStage: CameraStage;
}) {
  const gl = useThree((s) => s.gl);
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const isNight = timeOfDay === 'night';
    const target = isNight
      ? cameraStage === 'seat'
        ? 1.18
        : 1.1
      : cameraStage === 'seat'
        ? 1.08
        : 1.02;
    gl.toneMappingExposure = THREE.MathUtils.damp(
      gl.toneMappingExposure,
      target,
      4.5,
      dt
    );
  });
  return null;
}

/**
 * Zero-re-render 60 FPS 3D-to-screen projector for the floating hovered-seat price callout.
 * Uses direct DOM transform updates instead of @react-three/drei <Html> portals.
 */
function HoveredSeatTracker({
  hoveredSeat,
  cameraStage,
  overlayRef,
}: {
  hoveredSeat: SeatNode | null;
  cameraStage: CameraStage;
  overlayRef?: RefObject<HTMLDivElement | null>;
}) {
  const { camera, size } = useThree();
  const projVecRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const el = overlayRef?.current;
    if (!el) return;
    if (!hoveredSeat || cameraStage !== 'block') {
      el.style.opacity = '0';
      return;
    }
    const v = projVecRef.current;
    v.set(
      hoveredSeat.position[0],
      hoveredSeat.position[1] + 3.0,
      hoveredSeat.position[2]
    );
    v.project(camera);
    if (v.z > 1) {
      el.style.opacity = '0';
      return;
    }
    const rawX = (v.x * 0.5 + 0.5) * size.width;
    const rawY = (-v.y * 0.5 + 0.5) * size.height;
    const clampedX = Math.max(136, Math.min(size.width - 136, rawX));
    const clampedY = Math.max(128, Math.min(size.height - 150, rawY));
    el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
    el.style.opacity = '1';
  });

  return null;
}

interface StadiumSceneProps {
  venue: VenueConfig;
  seats: SeatNode[];
  seatStatuses: SeatStatusMap;
  selectedSeat: SeatNode | null;
  hoveredSeat: SeatNode | null;
  hoveredSection: HoveredSectionInfo | null;
  focusedStand: StandConfig | null;
  cameraStage: CameraStage;
  timeOfDay: TimeOfDay;
  weather?: VenueWeatherState | null;
  isTourActive: boolean;
  tourShotIndex: number;
  activeMatch?: IplMatchFixture | null;
  hoveredSeatOverlayRef?: RefObject<HTMLDivElement | null>;
  onHoverSeat: (seat: SeatNode | null) => void;
  onHoverSection: (section: HoveredSectionInfo | null) => void;
  onSelectSeat: (seat: SeatNode) => void;
  onSelectStand: (stand: StandConfig) => void;
}

export function StadiumScene({
  venue,
  seats,
  seatStatuses,
  selectedSeat,
  hoveredSeat,
  hoveredSection,
  focusedStand,
  cameraStage,
  timeOfDay,
  weather,
  isTourActive,
  tourShotIndex,
  activeMatch,
  hoveredSeatOverlayRef,
  onHoverSeat,
  onHoverSection,
  onSelectSeat,
  onSelectStand,
}: StadiumSceneProps) {
  const isNight = timeOfDay === 'night';

  return (
    <div className="fixed inset-0 h-full w-full bg-[#091122]">
      <Canvas
        shadows="soft"
        dpr={[1, 1.5]}
        camera={{ position: [24, 138, 224], fov: 46, near: 0.55, far: 1750 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: isNight ? 1.1 : 1.02,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
          });
        }}
      >
        <StadiumLighting
          venue={venue}
          timeOfDay={timeOfDay}
          cameraStage={cameraStage}
          focusedStand={focusedStand}
          weather={weather}
        />
        <Suspense
          fallback={
            <ProceduralStadiumBowl
              venue={venue}
              timeOfDay={timeOfDay}
              cameraStage={cameraStage}
              focusedStand={focusedStand}
              activeMatch={activeMatch}
              onOccludePointer={() => {
                onHoverSeat(null);
                onHoverSection(null);
              }}
            />
          }
        >
          <StadiumGlbModel
            venue={venue}
            timeOfDay={timeOfDay}
            cameraStage={cameraStage}
            focusedStand={focusedStand}
            activeMatch={activeMatch}
            onOccludePointer={() => {
              onHoverSeat(null);
              onHoverSection(null);
            }}
          />
        </Suspense>
        <PlayingField
          venue={venue}
          timeOfDay={timeOfDay}
          activeMatch={activeMatch}
        />
        <CaptainMatchHologram
          venue={venue}
          timeOfDay={timeOfDay}
          cameraStage={cameraStage}
          activeMatch={activeMatch}
        />
        <StadiumPavilionAndDugouts
          venue={venue}
          timeOfDay={timeOfDay}
          activeMatch={activeMatch}
        />
        <StadiumFootpaths venue={venue} timeOfDay={timeOfDay} />
        <StadiumAtmosphere venue={venue} timeOfDay={timeOfDay} weather={weather} />
        <InstancedSeats
          venue={venue}
          seats={seats}
          seatStatuses={seatStatuses}
          selectedSeatId={selectedSeat?.id ?? null}
          hoveredSeatId={hoveredSeat?.id ?? null}
          hoveredSection={hoveredSection}
          focusedStandId={focusedStand?.id ?? null}
          cameraStage={cameraStage}
          onHoverSeat={onHoverSeat}
          onHoverSection={onHoverSection}
          onSelectSeat={onSelectSeat}
          onSelectStand={onSelectStand}
        />
        <CameraRig
          venue={venue}
          stage={cameraStage}
          focusedStand={focusedStand}
          selectedSeat={selectedSeat}
          isTourActive={isTourActive}
          tourShotIndex={tourShotIndex}
        />
        <ToneMappingExposureController
          timeOfDay={timeOfDay}
          cameraStage={cameraStage}
        />
        <HoveredSeatTracker
          hoveredSeat={hoveredSeat}
          cameraStage={cameraStage}
          overlayRef={hoveredSeatOverlayRef}
        />
      </Canvas>
    </div>
  );
}
