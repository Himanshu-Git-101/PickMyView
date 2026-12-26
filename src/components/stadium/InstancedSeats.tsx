import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import {
  getStandBadgePosition,
  ovalPoint,
  tierHeightMod,
} from '../../data/stadiums/seatGenerator';
import { createMoldedSeatPBR, type MoldedSeatPBR } from '../../utils/pbrTextures';
import { applySeatShellMicroShader } from '../../utils/stadiumShaders';

// Module-level cached molded polypropylene micro-grain PBR for stadium seats
let sharedSeatPBR: MoldedSeatPBR | null = null;
function getMoldedSeatPBR(): MoldedSeatPBR {
  if (!sharedSeatPBR) {
    sharedSeatPBR = createMoldedSeatPBR();
  }
  return sharedSeatPBR;
}
const SEAT_NORMAL_SCALE = new THREE.Vector2(0.22, 0.22);
import type {
  CameraStage,
  SeatNode,
  SeatStatus,
  StandConfig,
  TierId,
  VenueConfig,
} from '../../types/venue';
import type { SeatStatusMap } from '../../services/bookingRepository';

export interface HoveredSectionInfo {
  standId: string;
  tierId: TierId | null;
}

interface InstancedSeatsProps {
  venue: VenueConfig;
  seats: SeatNode[];
  seatStatuses: SeatStatusMap;
  selectedSeatId: string | null;
  hoveredSeatId: string | null;
  hoveredSection: HoveredSectionInfo | null;
  focusedStandId: string | null;
  cameraStage: CameraStage;
  onHoverSeat: (seat: SeatNode | null) => void;
  onHoverSection: (section: HoveredSectionInfo | null) => void;
  onSelectSeat: (seat: SeatNode) => void;
  onSelectStand: (stand: StandConfig) => void;
}

// Calm, matte architectural seat state colors (zero eye-stinging neon glare under spotlight)
const AVAILABLE_ACTIVE_MINT = new THREE.Color('#2D7A5E'); // Rich matte pine-sage in active section
const SECTION_HOVER_GLOW = new THREE.Color('#4B9A7C'); // Soft calm sage highlight on overview hover
const HELD_BY_ME_COLOR = new THREE.Color('#D49B35'); // Warm muted gold
const HELD_BY_OTHER_COLOR = new THREE.Color('#525B69'); // Muted slate reserved
const BOOKED_COLOR = new THREE.Color('#272C35'); // Dark matte charcoal taken
const SELECTED_COLOR = new THREE.Color('#F5EFE4'); // Soft warm ivory highlight
const HOVER_SEAT_COLOR = new THREE.Color('#E2B55A'); // Warm champagne hover

function createContouredBackrestGeometry(): THREE.BufferGeometry {
  // Fuller, clearly visible 0.96m contoured stadium chair backrest shell
  const shape = new THREE.Shape();
  shape.moveTo(-0.28, 0.40);
  shape.quadraticCurveTo(-0.34, 0.72, -0.39, 1.15);
  shape.quadraticCurveTo(-0.39, 1.23, -0.31, 1.23);
  shape.quadraticCurveTo(-0.22, 1.23, -0.21, 1.13);
  shape.quadraticCurveTo(-0.19, 0.77, -0.17, 0.42);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.036,
    bevelSegments: 2,
    curveSegments: 7,
  });
  geom.translate(0, 0, -0.48);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFoldedSeatPanGeometry(): THREE.BufferGeometry {
  // Fuller 0.92m plush stadium seat pan with contoured front waterfall lip
  const shape = new THREE.Shape();
  shape.moveTo(-0.19, 0.40);
  shape.lineTo(0.32, 0.44);
  shape.quadraticCurveTo(0.39, 0.46, 0.37, 0.53);
  shape.lineTo(-0.17, 0.52);
  shape.quadraticCurveTo(-0.22, 0.48, -0.19, 0.40);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.92,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.46);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createCastAluminumStanchionGeometry(): THREE.BufferGeometry {
  // Sleek riser-mounted L-shaped cast aluminum pedestal anchored at y = 0.02..0.44m
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, 0.02);
  shape.lineTo(0.06, 0.02);
  shape.lineTo(0.06, 0.08);
  shape.lineTo(-0.12, 0.09);
  shape.lineTo(-0.10, 0.38);
  shape.lineTo(0.10, 0.41);
  shape.lineTo(0.10, 0.45);
  shape.lineTo(-0.20, 0.44);
  shape.lineTo(-0.22, 0.14);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geom.translate(0, 0, -0.06);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createCompanionChairGeometry(): THREE.BufferGeometry {
  // Single closed side-profile merging backrest + folded pan for 1-draw-call dense terrace seating
  const shape = new THREE.Shape();
  shape.moveTo(-0.26, 0.40);
  shape.quadraticCurveTo(-0.31, 0.72, -0.35, 1.11);
  shape.quadraticCurveTo(-0.35, 1.18, -0.29, 1.18);
  shape.quadraticCurveTo(-0.23, 1.18, -0.22, 1.09);
  shape.quadraticCurveTo(-0.20, 0.75, -0.17, 0.49);
  shape.lineTo(0.30, 0.49);
  shape.quadraticCurveTo(0.34, 0.47, 0.31, 0.42);
  shape.lineTo(-0.14, 0.39);
  shape.lineTo(-0.16, 0.04);
  shape.lineTo(-0.24, 0.04);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.84,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.42);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

interface StandPlaqueProps {
  stand: StandConfig;
  position: [number, number, number];
  minPriceINR: number;
  availableCount: number;
  isHovered: boolean;
  onHover: (hovered: boolean) => void;
  onSelect: () => void;
}

function createStandPlaqueTexture(
  title: string,
  subtitle: string,
  isHovered: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 152;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Architectural sharp-cornered dark obsidian plaque
    ctx.fillStyle = isHovered ? 'rgba(15, 23, 42, 0.96)' : 'rgba(11, 16, 29, 0.90)';
    ctx.fillRect(4, 4, 504, 144);

    // Crisp 1px/3px border (mint glow when hovered, subtle slate otherwise)
    ctx.strokeStyle = isHovered ? '#7EF2B8' : 'rgba(203, 213, 225, 0.42)';
    ctx.lineWidth = isHovered ? 5 : 3;
    ctx.strokeRect(4, 4, 504, 144);

    // Top thin highlight bar when hovered
    if (isHovered) {
      ctx.fillStyle = '#7EF2B8';
      ctx.fillRect(4, 4, 504, 8);
    }

    // Stand Name (Bold uppercase)
    ctx.fillStyle = isHovered ? '#FFFFFF' : '#FAF8F5';
    ctx.font = '700 36px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const displayTitle =
      title.length > 22 ? `${title.slice(0, 21).trimEnd()}…` : title;
    ctx.fillText(displayTitle.toUpperCase(), 256, 58);

    // Live availability dot + price/count subtitle
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    const subWidth = ctx.measureText(subtitle).width;
    const dotX = 256 - subWidth / 2 - 16;
    ctx.fillStyle = isHovered ? '#F5C842' : '#7EF2B8';
    ctx.beginPath();
    ctx.arc(dotX, 108, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isHovered ? '#F5C842' : '#CBD5E1';
    ctx.fillText(subtitle, 256 + 6, 108);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function StandPlaque({
  stand,
  position,
  minPriceINR,
  availableCount,
  isHovered,
  onHover,
  onSelect,
}: StandPlaqueProps) {
  const subtitle = `₹${minPriceINR.toLocaleString('en-IN')}+  ·  ${availableCount} AVAIL`;
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const posVec = useMemo(() => new THREE.Vector3(...position), [position]);

  const texture = useMemo(
    () => createStandPlaqueTexture(stand.shortName, subtitle, isHovered),
    [stand.shortName, subtitle, isHovered]
  );

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  // Smoothly fade & hide plaque whenever the camera orbits close to it so a 28m dark
  // billboard NEVER blocks or blackens the camera lens during rotation/zoom
  useFrame(({ camera }) => {
    const mesh = meshRef.current;
    const mat = matRef.current;
    if (!mesh || !mat) return;
    const dist = camera.position.distanceTo(posVec);
    const fade = THREE.MathUtils.smoothstep(dist, 54, 82);
    mat.opacity = fade;
    mesh.visible = fade > 0.03;
  });

  return (
    <Billboard position={position} follow lockX={false} lockY={false} lockZ={false}>
      <mesh
        ref={meshRef}
        renderOrder={15}
        onPointerOver={(e) => {
          if (matRef.current && matRef.current.opacity < 0.35) return;
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          onHover(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'auto';
          onHover(false);
        }}
        onClick={(e) => {
          if (matRef.current && matRef.current.opacity < 0.35) return;
          e.stopPropagation();
          onSelect();
        }}
      >
        <planeGeometry args={[26, 7.7]} />
        <meshBasicMaterial
          ref={matRef}
          map={texture}
          transparent
          opacity={1}
          depthWrite={false}
          depthTest={true}
          toneMapped={false}
        />
      </mesh>
    </Billboard>
  );
}

function createTierBannerTexture(
  tierLabel: string,
  metaLabel: string,
  accentColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Multi-pass dark outer contrast halo so box-free air text shines cleanly in Day & Night
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp luminous accent underline bar (no box)
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 14;
    ctx.fillStyle = accentColor;
    ctx.fillRect(214, 124, 340, 4);

    // Title pass 1: deep dark halo for unmistakable separation
    ctx.shadowColor = 'rgba(2, 6, 16, 1.0)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
    ctx.font = '800 44px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(tierLabel.toUpperCase(), 384, 48, 720);

    // Title pass 2: bright shining foreground text
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(tierLabel.toUpperCase(), 384, 48, 720);

    // Subtitle: dark halo + shining accent color
    ctx.font = '800 26px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.shadowColor = 'rgba(2, 6, 16, 1.0)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = accentColor;
    ctx.fillText(metaLabel, 384, 96, 720);

    ctx.shadowBlur = 6;
    ctx.fillText(metaLabel, 384, 96, 720);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createRowTagTexture(rowLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Pure box-free floating air row label
    ctx.shadowColor = 'rgba(4, 8, 18, 0.96)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;

    ctx.fillStyle = '#F5C842';
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rowLabel, 64, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface StandTierRowLabelsProps {
  venue: VenueConfig;
  seats: SeatNode[];
  seatStatuses: SeatStatusMap;
  focusedStandId: string | null;
  cameraStage: CameraStage;
}

function StandTierRowLabels({
  venue,
  seats,
  seatStatuses,
  focusedStandId,
  cameraStage,
}: StandTierRowLabelsProps) {
  const isShowing = cameraStage === 'block' && focusedStandId !== null;
  const [renderedStandId, setRenderedStandId] = useState<string | null>(focusedStandId);
  const groupRef = useRef<THREE.Group>(null);
  const opacityRef = useRef(0);
  const materialsRef = useRef<THREE.MeshBasicMaterial[]>([]);

  useEffect(() => {
    if (isShowing && focusedStandId) {
      setRenderedStandId(focusedStandId);
    }
  }, [isShowing, focusedStandId]);

  const activeStand = useMemo(
    () => venue.stands.find((st) => st.id === renderedStandId) ?? null,
    [venue.stands, renderedStandId]
  );

  // Build 3D tier plaques (Lower, Club, Upper) + row markers (R1..R11) for the focused stand only
  const { tierItems, rowItems, rowTextures } = useMemo(() => {
    if (!activeStand) {
      return {
        tierItems: [] as {
          key: string;
          position: [number, number, number];
          texture: THREE.CanvasTexture;
        }[],
        rowItems: [] as {
          key: string;
          position: [number, number, number];
          rowLabel: string;
        }[],
        rowTextures: new Map<string, THREE.CanvasTexture>(),
      };
    }

    const rawSpan = Math.max(10, activeStand.angleEndDeg - activeStand.angleStartDeg);
    const aisleMarginDeg = Math.min(2.2, rawSpan * 0.08);
    const leftEdgeRad = ((activeStand.angleStartDeg + aisleMarginDeg * 0.45) * Math.PI) / 180;
    const rightEdgeRad = ((activeStand.angleEndDeg - aisleMarginDeg * 0.45) * Math.PI) / 180;
    const centerRad = (activeStand.centerAngleDeg * Math.PI) / 180;

    const tItems: {
      key: string;
      position: [number, number, number];
      texture: THREE.CanvasTexture;
    }[] = [];
    const rItems: {
      key: string;
      position: [number, number, number];
      rowLabel: string;
    }[] = [];
    const rTexMap = new Map<string, THREE.CanvasTexture>();

    for (const tier of venue.tiers) {
      let avail = 0;
      let minPrice = Infinity;
      for (const s of seats) {
        if (s.standId === activeStand.id && s.tierId === tier.id) {
          if ((seatStatuses[s.id] ?? 'available') === 'available') avail++;
          if (s.basePriceINR < minPrice) minPrice = s.basePriceINR;
        }
      }
      const priceText = minPrice === Infinity ? '₹1,500+' : `₹${minPrice.toLocaleString('en-IN')}+`;
      const tierLabel =
        activeStand.tierLabels?.[tier.id] ??
        (tier.id === 'lower' ? 'Lower Tier' : tier.id === 'club' ? 'Club Level' : 'Upper Tier');
      const accent =
        tier.id === 'club' ? '#F5C842' : tier.id === 'upper' ? '#93C5FD' : '#7EF2B8';

      // Position each tier's shining section tag on its clean front parapet/fascia
      // so it NEVER blocks any seats while staying prominently visible
      let bannerRadial: number;
      let bannerY: number;
      if (tier.id === 'lower') {
        bannerRadial = Math.max(1.2, tier.radialStartMeters - 1.6);
        bannerY = tier.elevationStartMeters - 0.1;
      } else if (tier.id === 'club') {
        bannerRadial = venue.architecture.corporateRingRadialInner - 1.4;
        bannerY = venue.architecture.corporateRingBaseY + 0.85;
      } else {
        bannerRadial = tier.radialStartMeters - 1.6;
        bannerY = tier.elevationStartMeters - 0.75;
      }
      const bannerPos = ovalPoint(bannerRadial, centerRad, bannerY, venue);

      tItems.push({
        key: `${activeStand.id}-${tier.id}`,
        position: bannerPos,
        texture: createTierBannerTexture(
          tierLabel,
          `${priceText}  ·  ${avail} AVAIL  ·  ${tier.rows} ROWS`,
          accent
        ),
      });

      // Precisely aligned row markers along both aisle edges of each tier
      for (let rIdx = 0; rIdx < tier.rows; rIdx++) {
        const rowNum = rIdx + 1;
        const tRow = tier.rows > 1 ? rIdx / (tier.rows - 1) : 0;
        const radialOffset =
          tier.radialStartMeters + tRow * (tier.radialEndMeters - tier.radialStartMeters);
        const baseY =
          tier.elevationStartMeters +
          tRow * (tier.elevationEndMeters - tier.elevationStartMeters) +
          1.05;
        const leftY = baseY + tierHeightMod(venue, leftEdgeRad, tRow, tier.id);
        const rightY = baseY + tierHeightMod(venue, rightEdgeRad, tRow, tier.id);

        const rowLabel = `R${rowNum}`;
        if (!rTexMap.has(rowLabel)) {
          rTexMap.set(rowLabel, createRowTagTexture(rowLabel));
        }

        // Show left aisle tag on all rows, plus right aisle tag on alternate rows for clean framing
        rItems.push({
          key: `${activeStand.id}-${tier.id}-L-${rowNum}`,
          position: ovalPoint(radialOffset, leftEdgeRad, leftY, venue),
          rowLabel,
        });
        if (rowNum % 2 === 1 || tier.rows <= 3) {
          rItems.push({
            key: `${activeStand.id}-${tier.id}-R-${rowNum}`,
            position: ovalPoint(radialOffset, rightEdgeRad, rightY, venue),
            rowLabel,
          });
        }
      }
    }

    return { tierItems: tItems, rowItems: rItems, rowTextures: rTexMap };
  }, [activeStand, venue, seats, seatStatuses]);

  // Dispose procedural textures cleanly on stand/venue change or unmount
  useEffect(() => {
    return () => {
      for (const item of tierItems) item.texture.dispose();
      for (const tex of rowTextures.values()) tex.dispose();
    };
  }, [tierItems, rowTextures]);

  // Smoothly fade in when focusing a stand and fade away when moving out of that stand
  useFrame((_, rawDelta) => {
    const group = groupRef.current;
    if (!group) return;
    const dt = Math.min(rawDelta, 0.05);
    const target = isShowing ? 1 : 0;
    const next = THREE.MathUtils.damp(opacityRef.current, target, 7.5, dt);
    opacityRef.current = next;

    const visible = next > 0.015;
    group.visible = visible;
    if (visible) {
      for (const mat of materialsRef.current) {
        if (mat) mat.opacity = next;
      }
    }
  });

  if (!activeStand) return null;

  materialsRef.current = [];

  return (
    <group ref={groupRef} name="focused-stand-tier-row-labels" visible={false}>
      {tierItems.map((item) => (
        <Billboard key={item.key} position={item.position} follow>
          <mesh renderOrder={12}>
            <planeGeometry args={[21.5, 4.15]} />
            <meshBasicMaterial
              ref={(m) => {
                if (m) materialsRef.current.push(m);
              }}
              map={item.texture}
              transparent
              opacity={0}
              depthWrite={false}
              depthTest={false}
              toneMapped={false}
            />
          </mesh>
        </Billboard>
      ))}

      {rowItems.map((item) => {
        const tex = rowTextures.get(item.rowLabel);
        if (!tex) return null;
        return (
          <Billboard key={item.key} position={item.position} follow>
            <mesh renderOrder={9}>
              <planeGeometry args={[2.7, 1.35]} />
              <meshBasicMaterial
                ref={(m) => {
                  if (m) materialsRef.current.push(m);
                }}
                map={tex}
                transparent
                opacity={0}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </Billboard>
        );
      })}
    </group>
  );
}

let sharedBackrestGeom: THREE.BufferGeometry | null = null;
let sharedSeatPanGeom: THREE.BufferGeometry | null = null;
let sharedStanchionGeom: THREE.BufferGeometry | null = null;
let sharedCompanionChairGeom: THREE.BufferGeometry | null = null;
let sharedHitboxGeom: THREE.BufferGeometry | null = null;

function getSharedSeatGeometries() {
  if (!sharedBackrestGeom) sharedBackrestGeom = createContouredBackrestGeometry();
  if (!sharedSeatPanGeom) sharedSeatPanGeom = createFoldedSeatPanGeometry();
  if (!sharedStanchionGeom) sharedStanchionGeom = createCastAluminumStanchionGeometry();
  if (!sharedCompanionChairGeom) sharedCompanionChairGeom = createCompanionChairGeometry();
  if (!sharedHitboxGeom) sharedHitboxGeom = new THREE.BoxGeometry(2.6, 2.0, 2.4);
  return {
    backrestGeometry: sharedBackrestGeom,
    seatPanGeometry: sharedSeatPanGeom,
    stanchionGeometry: sharedStanchionGeom,
    companionChairGeometry: sharedCompanionChairGeom,
    hitboxGeometry: sharedHitboxGeom,
  };
}

export function InstancedSeats({
  venue,
  seats,
  seatStatuses,
  selectedSeatId,
  hoveredSeatId,
  hoveredSection,
  focusedStandId,
  cameraStage,
  onHoverSeat,
  onHoverSection,
  onSelectSeat,
  onSelectStand,
}: InstancedSeatsProps) {
  const bracketMeshRef = useRef<THREE.InstancedMesh>(null);
  const backrestMeshRef = useRef<THREE.InstancedMesh>(null);
  const seatPanMeshRef = useRef<THREE.InstancedMesh>(null);
  const fillerSeatsMeshRef = useRef<THREE.InstancedMesh>(null);
  const hitboxMeshRef = useRef<THREE.InstancedMesh>(null);

  const popProgressRef = useRef<Float32Array>(new Float32Array(0));
  const hoverProgressRef = useRef<Float32Array>(new Float32Array(0));
  const povHiddenRef = useRef<Uint8Array>(new Uint8Array(0));
  const dummyRef = useRef(new THREE.Object3D());
  const boundsDirtyRef = useRef(false);

  // Drag/scroll accidental click guard (zero false selections when orbiting or zooming)
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastWheelTimeRef = useRef(0);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      pointerDownRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    };
    const onWheel = () => {
      lastWheelTimeRef.current = performance.now();
    };
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('wheel', onWheel);
    };
  }, []);

  const isCleanClick = useMemo(
    () => (clientX: number, clientY: number) => {
      const now = performance.now();
      if (now - lastWheelTimeRef.current < 180) return false;
      const down = pointerDownRef.current;
      if (!down) return true;
      if (Math.hypot(clientX - down.x, clientY - down.y) > 5) return false;
      if (now - down.time > 650) return false;
      return true;
    },
    []
  );

  const {
    backrestGeometry,
    seatPanGeometry,
    stanchionGeometry,
    companionChairGeometry,
    hitboxGeometry,
  } = useMemo(() => getSharedSeatGeometries(), []);

  // Compute stand plaque summaries (price & available count) for Overview labels
  const standPlaqueData = useMemo(() => {
    const map = new Map<string, { minPrice: number; available: number }>();
    for (const st of venue.stands) {
      map.set(st.id, { minPrice: Infinity, available: 0 });
    }
    for (const s of seats) {
      const entry = map.get(s.standId);
      if (!entry) continue;
      if (s.basePriceINR < entry.minPrice) entry.minPrice = s.basePriceINR;
      if ((seatStatuses[s.id] ?? 'available') === 'available') entry.available++;
    }
    return venue.stands.map((stand) => {
      const entry = map.get(stand.id);
      return {
        stand,
        position: getStandBadgePosition(stand, venue),
        minPriceINR: entry && entry.minPrice !== Infinity ? entry.minPrice : 1500,
        availableCount: entry ? entry.available : 0,
      };
    });
  }, [venue, seats, seatStatuses]);

  // Populate static instance transforms once per venue
  useEffect(() => {
    popProgressRef.current = new Float32Array(seats.length);
    hoverProgressRef.current = new Float32Array(seats.length);
    povHiddenRef.current = new Uint8Array(seats.length);
    const bracketMesh = bracketMeshRef.current;
    const backrestMesh = backrestMeshRef.current;
    const seatPanMesh = seatPanMeshRef.current;
    const fillerMesh = fillerSeatsMeshRef.current;
    const hitboxMesh = hitboxMeshRef.current;
    if (!bracketMesh || !backrestMesh || !seatPanMesh || !hitboxMesh) return;

    const dummy = dummyRef.current;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      const [x, y, z] = seat.position;
      const yaw = seat.facingAngleRad;

      // Cast-aluminum stanchion starts at y=0.02 so it mounts flush on the riser tread
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bracketMesh.setMatrixAt(i, dummy.matrix);
      backrestMesh.setMatrixAt(i, dummy.matrix);
      seatPanMesh.setMatrixAt(i, dummy.matrix);

      // Flanking passive companion chairs for packed stadium row density (hidden on active stand in block view)
      if (fillerMesh) {
        const tx = Math.cos(yaw);
        const tz = -Math.sin(yaw);
        dummy.scale.set(0.96, 0.96, 0.96);
        dummy.position.set(x - tx * 0.98, y, z - tz * 0.98);
        dummy.updateMatrix();
        fillerMesh.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(x + tx * 0.98, y, z + tz * 0.98);
        dummy.updateMatrix();
        fillerMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
        dummy.scale.set(1, 1, 1);
      }

      // Generous continuous raycast hitbox covering full seat tread & spacing
      dummy.position.set(x, y + 0.72, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hitboxMesh.setMatrixAt(i, dummy.matrix);
    }

    bracketMesh.instanceMatrix.needsUpdate = true;
    backrestMesh.instanceMatrix.needsUpdate = true;
    seatPanMesh.instanceMatrix.needsUpdate = true;
    if (fillerMesh) {
      fillerMesh.instanceMatrix.needsUpdate = true;
      fillerMesh.computeBoundingSphere();
    }
    hitboxMesh.instanceMatrix.needsUpdate = true;
    backrestMesh.computeBoundingSphere();
    seatPanMesh.computeBoundingSphere();
    hitboxMesh.computeBoundingSphere();
  }, [seats]);

  // Hide passive companion chairs on the focused stand during Block Focus,
  // and hide the active seat's own flanking companion chairs in Seat POV so looking left/right never clips
  useEffect(() => {
    const fillerMesh = fillerSeatsMeshRef.current;
    if (!fillerMesh) return;
    const dummy = dummyRef.current;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      const [x, y, z] = seat.position;
      const yaw = seat.facingAngleRad;
      const hideOnActive =
        (cameraStage === 'block' && seat.standId === focusedStandId) ||
        (cameraStage === 'seat' && seat.id === selectedSeatId);
      const s = hideOnActive ? 0 : 0.96;
      const tx = Math.cos(yaw);
      const tz = -Math.sin(yaw);

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.position.set(x - tx * 0.98, y, z - tz * 0.98);
      dummy.updateMatrix();
      fillerMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(x + tx * 0.98, y, z + tz * 0.98);
      dummy.updateMatrix();
      fillerMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    fillerMesh.instanceMatrix.needsUpdate = true;
  }, [seats, cameraStage, focusedStandId, selectedSeatId]);

  // Silky C1-smooth damped seat pop-up (stand wave + separate hover glide)
  useFrame((_, rawDelta) => {
    const bracketMesh = bracketMeshRef.current;
    const backrestMesh = backrestMeshRef.current;
    const seatPanMesh = seatPanMeshRef.current;
    const hitboxMesh = hitboxMeshRef.current;
    const popArr = popProgressRef.current;
    const hoverArr = hoverProgressRef.current;
    if (
      !bracketMesh ||
      !backrestMesh ||
      !seatPanMesh ||
      !hitboxMesh ||
      popArr.length !== seats.length ||
      hoverArr.length !== seats.length
    ) {
      return;
    }

    const dt = Math.min(rawDelta, 0.05);
    const dummy = dummyRef.current;
    let anyUpdated = false;

    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      const shouldLift = cameraStage === 'block' && seat.standId === focusedStandId;
      const isHoveredInBlock = shouldLift && seat.id === hoveredSeatId;

      const popTarget = shouldLift ? 1 : 0;
      const hoverTarget = isHoveredInBlock ? 1 : 0;
      const curPop = popArr[i];
      const curHover = hoverArr[i];

      const isOwnPovSeat = cameraStage === 'seat' && seat.id === selectedSeatId;
      const wasOwnPovSeat = povHiddenRef.current[i] === 1;
      const povChanged = isOwnPovSeat !== wasOwnPovSeat;
      if (povChanged) {
        povHiddenRef.current[i] = isOwnPovSeat ? 1 : 0;
      }

      const popDone = Math.abs(popTarget - curPop) < 0.0006;
      const hoverDone = Math.abs(hoverTarget - curHover) < 0.0006;

      if (popDone && hoverDone && !povChanged) {
        if (curPop !== popTarget || curHover !== hoverTarget) {
          popArr[i] = popTarget;
          hoverArr[i] = hoverTarget;
          anyUpdated = true;
        } else {
          continue;
        }
      }

      const rowNorm = Math.min(1, seat.row / 11);
      // Gentle wave damping across rows for silky stand lift, smooth glide for hovered seat
      const popLambda = shouldLift ? 4.4 - rowNorm * 0.65 : 6.2;
      const hoverLambda = isHoveredInBlock ? 7.2 : 6.0;

      const nextPop = popDone
        ? popTarget
        : THREE.MathUtils.damp(curPop, popTarget, popLambda, dt);
      const nextHover = hoverDone
        ? hoverTarget
        : THREE.MathUtils.damp(curHover, hoverTarget, hoverLambda, dt);

      popArr[i] = nextPop;
      hoverArr[i] = nextHover;
      anyUpdated = true;

      const [bx, by, bz] = seat.position;
      const yaw = seat.facingAngleRad;

      // Prominent, wide, unmistakable selectable seats in Block Focus + bold hover glide-out
      const liftY = nextPop * (0.76 + rowNorm * 0.72) + nextHover * 0.98;
      const forward = nextPop * (0.64 + rowNorm * 0.62) + nextHover * 0.72;
      const seatScale = isOwnPovSeat ? 0 : 1 + nextPop * 0.44 + nextHover * 0.46;
      const seatScaleX = seatScale * (1 + nextPop * 0.12);

      const px = bx + Math.sin(yaw) * forward;
      const py = by + liftY;
      const pz = bz + Math.cos(yaw) * forward;

      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(seatScaleX, seatScale, seatScale);
      dummy.updateMatrix();
      bracketMesh.setMatrixAt(i, dummy.matrix);
      backrestMesh.setMatrixAt(i, dummy.matrix);
      seatPanMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 0.78 * seatScale, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(seatScale, seatScale, seatScale);
      dummy.updateMatrix();
      hitboxMesh.setMatrixAt(i, dummy.matrix);
    }

    if (anyUpdated) {
      bracketMesh.instanceMatrix.needsUpdate = true;
      backrestMesh.instanceMatrix.needsUpdate = true;
      seatPanMesh.instanceMatrix.needsUpdate = true;
      hitboxMesh.instanceMatrix.needsUpdate = true;
      boundsDirtyRef.current = true;
    } else if (boundsDirtyRef.current) {
      backrestMesh.computeBoundingSphere();
      seatPanMesh.computeBoundingSphere();
      hitboxMesh.computeBoundingSphere();
      boundsDirtyRef.current = false;
    }
  });

  // Color seats cleanly by stage:
  // - Stage 1 (Overview): Direct 3D section hover highlights hovered (standId + tierId) in soft mint glow
  // - Stage 2 (Block/Section Focus): Active stand's available seats glow soft mint (#7EF2B8), taken seats dark charcoal
  // - Stage 3 (Seat POV): Realistic stadium palette & dark padded club seats
  useEffect(() => {
    const backrestMesh = backrestMeshRef.current;
    const seatPanMesh = seatPanMeshRef.current;
    const fillerMesh = fillerSeatsMeshRef.current;
    if (!backrestMesh || !seatPanMesh) return;

    const primaryColor = new THREE.Color(venue.seatPalette.primary);
    const secondaryColor = new THREE.Color(venue.seatPalette.secondary);
    const clubDarkColor = new THREE.Color('#1a1f28');
    const fillerDimActive = new THREE.Color('#161d2b');
    const color = new THREE.Color();
    const fillerColor = new THREE.Color();
    const ambientDim = new THREE.Color('#0d1322');

    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      const status: SeatStatus = seatStatuses[seat.id] ?? 'available';

      const inHoveredSection =
        cameraStage === 'overview' &&
        hoveredSection !== null &&
        seat.standId === hoveredSection.standId &&
        (hoveredSection.tierId === null || seat.tierId === hoveredSection.tierId);

      const inActiveStand =
        cameraStage === 'block' && seat.standId === focusedStandId;

      if (seat.id === selectedSeatId) {
        color.copy(SELECTED_COLOR);
      } else if (cameraStage === 'block' && seat.id === hoveredSeatId && inActiveStand) {
        color.copy(HOVER_SEAT_COLOR);
      } else if (inHoveredSection) {
        color.copy(SECTION_HOVER_GLOW);
      } else if (status === 'held_by_me') {
        color.copy(HELD_BY_ME_COLOR);
      } else if (inActiveStand) {
        // Inside Section Seat Picker: mint for available, dark charcoal for taken
        if (status === 'available') {
          color.copy(AVAILABLE_ACTIVE_MINT);
        } else if (status === 'held_by_other') {
          color.copy(HELD_BY_OTHER_COLOR);
        } else {
          color.copy(BOOKED_COLOR);
        }
      } else if (status === 'booked') {
        color.copy(BOOKED_COLOR);
      } else if (seat.tierId === 'club') {
        color.copy(clubDarkColor);
      } else {
        const theta = Math.atan2(seat.position[0], -seat.position[2]);
        const wave = Math.sin(
          theta * 4 + seat.row * 0.42 + (seat.tierId === 'upper' ? 1.1 : 0)
        );
        color.copy(wave > 0.15 ? secondaryColor : primaryColor);
        // Mature raw primary plastic saturation + subtle UV-weathering micro-variation
        const hash = (((i + 1) * 2654435761) >>> 0) % 100;
        const lDelta = (hash / 100 - 0.5) * 0.056;
        color.offsetHSL(0, -0.08, -0.02 + lDelta);
      }

      const inHoveredOtherStand =
        cameraStage === 'block' &&
        hoveredSection !== null &&
        seat.standId === hoveredSection.standId &&
        seat.standId !== focusedStandId;

      if (cameraStage === 'block' && !inActiveStand && seat.id !== selectedSeatId) {
        if (inHoveredOtherStand) {
          color.lerp(SECTION_HOVER_GLOW, 0.32);
        } else {
          color.lerp(ambientDim, 0.48);
        }
      }

      backrestMesh.setColorAt(i, color);
      seatPanMesh.setColorAt(i, color);

      if (fillerMesh) {
        const theta = Math.atan2(seat.position[0], -seat.position[2]);
        const wave = Math.sin(
          theta * 4 + seat.row * 0.42 + (seat.tierId === 'upper' ? 1.1 : 0)
        );
        for (let side = 0; side < 2; side++) {
          const fIdx = i * 2 + side;
          if (inActiveStand) {
            // Keep passive companion chairs recessed/dark on the focused stand so interactive seats pop clearly
            fillerColor.copy(fillerDimActive);
          } else if (inHoveredSection) {
            fillerColor.copy(SECTION_HOVER_GLOW);
          } else {
            const hash = (((fIdx + 1) * 2654435761) >>> 0) % 100;
            if (hash < 18) {
              fillerColor.copy(BOOKED_COLOR);
            } else if (seat.tierId === 'club') {
              fillerColor.copy(clubDarkColor);
            } else {
              fillerColor.copy(wave > 0.15 ? secondaryColor : primaryColor);
              fillerColor.offsetHSL(0, -0.08, -0.025 + (hash / 100 - 0.5) * 0.06);
            }
            if (cameraStage === 'block') {
              if (inHoveredOtherStand) {
                fillerColor.lerp(SECTION_HOVER_GLOW, 0.28);
              } else {
                fillerColor.lerp(ambientDim, 0.48);
              }
            }
          }
          fillerMesh.setColorAt(fIdx, fillerColor);
        }
      }
    }

    if (backrestMesh.instanceColor) backrestMesh.instanceColor.needsUpdate = true;
    if (seatPanMesh.instanceColor) seatPanMesh.instanceColor.needsUpdate = true;
    if (fillerMesh?.instanceColor) fillerMesh.instanceColor.needsUpdate = true;
  }, [
    venue.seatPalette,
    seats,
    seatStatuses,
    selectedSeatId,
    hoveredSeatId,
    hoveredSection,
    focusedStandId,
    cameraStage,
  ]);

  const handlePointerMove = useMemo(
    () => (e: ThreeEvent<PointerEvent>) => {
      if (cameraStage === 'seat') return;
      // Ignore hover churn while orbiting/dragging or immediately after scrolling
      if (e.nativeEvent.buttons !== 0 || performance.now() - lastWheelTimeRef.current < 120) {
        return;
      }
      e.stopPropagation();
      const idx = e.instanceId;
      if (idx !== undefined && seats[idx]) {
        const seat = seats[idx];
        // Front-facing hemisphere guard: reject hits from behind exterior stand walls
        const toCamX = e.camera.position.x - seat.position[0];
        const toCamY = e.camera.position.y - seat.position[1];
        const toCamZ = e.camera.position.z - seat.position[2];
        const dotInwardUp =
          toCamX * Math.sin(seat.facingAngleRad) +
          toCamZ * Math.cos(seat.facingAngleRad) +
          toCamY * 0.65;
        if (dotInwardUp < 0) return;

        document.body.style.cursor = 'pointer';
        if (cameraStage === 'overview') {
          onHoverSection({ standId: seat.standId, tierId: seat.tierId });
          onHoverSeat(null);
        } else if (seat.standId !== focusedStandId) {
          onHoverSection({ standId: seat.standId, tierId: null });
          onHoverSeat(null);
        } else {
          onHoverSection(null);
          onHoverSeat(seat);
        }
      }
    },
    [cameraStage, focusedStandId, seats, onHoverSeat, onHoverSection]
  );

  const handlePointerOut = useMemo(
    () => () => {
      document.body.style.cursor = 'auto';
      onHoverSeat(null);
      onHoverSection(null);
    },
    [onHoverSeat, onHoverSection]
  );

  const handleClick = useMemo(
    () => (e: ThreeEvent<MouseEvent>) => {
      if (cameraStage === 'seat') return;
      if (!isCleanClick(e.nativeEvent.clientX, e.nativeEvent.clientY)) return;
      e.stopPropagation();
      const idx = e.instanceId;
      if (idx === undefined || !seats[idx]) return;
      const seat = seats[idx];

      // Front-facing hemisphere guard: prevent clicking seats through exterior stand back
      const toCamX = e.camera.position.x - seat.position[0];
      const toCamY = e.camera.position.y - seat.position[1];
      const toCamZ = e.camera.position.z - seat.position[2];
      const dotInwardUp =
        toCamX * Math.sin(seat.facingAngleRad) +
        toCamZ * Math.cos(seat.facingAngleRad) +
        toCamY * 0.65;
      if (dotInwardUp < 0) return;

      // Stage 1 -> Stage 2: Clicking any section on the bowl swoops into that stand
      if (cameraStage === 'overview') {
        const stand = venue.stands.find((st) => st.id === seat.standId);
        if (stand) {
          onHoverSection(null);
          onSelectStand(stand);
        }
        return;
      }

      // Stage 2 -> Another Section: Clicking seats on a different stand moves spotlight & focus there
      if (cameraStage === 'block' && seat.standId !== focusedStandId) {
        const otherStand = venue.stands.find((st) => st.id === seat.standId);
        if (otherStand) {
          onHoverSection(null);
          onHoverSeat(null);
          onSelectStand(otherStand);
        }
        return;
      }

      // Stage 2 -> Stage 3: Clicking a seat in the active spotlighted stand dives into Seat POV
      onSelectSeat(seat);
    },
    [
      cameraStage,
      focusedStandId,
      seats,
      venue.stands,
      isCleanClick,
      onHoverSection,
      onHoverSeat,
      onSelectStand,
      onSelectSeat,
    ]
  );

  const seatPBR = useMemo(() => getMoldedSeatPBR(), []);

  // Cycle 2: Sculptural hinge-crease AO + bevel shading + rim sheen on molded seat shells
  const seatShellMaterial = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      roughness: 0.80,
      roughnessMap: seatPBR.roughnessMap,
      normalMap: seatPBR.normalMap,
      normalScale: SEAT_NORMAL_SCALE,
      metalness: 0.02,
      clearcoat: 0.0,
      clearcoatRoughness: 0.85,
      envMapIntensity: 0.36,
    });
    applySeatShellMicroShader(mat);
    return mat;
  }, [seatPBR]);

  useEffect(() => {
    return () => {
      seatShellMaterial.dispose();
    };
  }, [seatShellMaterial]);

  return (
    <group name="instanced-seats" key={venue.venueId}>
      <instancedMesh
        ref={bracketMeshRef}
        geometry={stanchionGeometry}
        args={[undefined, undefined, seats.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#18202c" roughness={0.44} metalness={0.78} />
      </instancedMesh>

      {/* Passive single-draw-call companion terrace chairs for packed shoulder-to-shoulder bowl density */}
      <instancedMesh
        ref={fillerSeatsMeshRef}
        geometry={companionChairGeometry}
        material={seatShellMaterial}
        args={[undefined, undefined, seats.length * 2]}
        frustumCulled={false}
        raycast={() => null}
      />

      <instancedMesh
        ref={backrestMeshRef}
        geometry={backrestGeometry}
        material={seatShellMaterial}
        args={[undefined, undefined, seats.length]}
        frustumCulled={false}
      />

      <instancedMesh
        ref={seatPanMeshRef}
        geometry={seatPanGeometry}
        material={seatShellMaterial}
        args={[undefined, undefined, seats.length]}
        frustumCulled={false}
      />

      {/* Oversized invisible raycast hitboxes covering full tread & gap for effortless seat picking */}
      <instancedMesh
        ref={hitboxMeshRef}
        geometry={hitboxGeometry}
        args={[undefined, undefined, seats.length]}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
        frustumCulled={false}
      >
        <meshBasicMaterial
          transparent
          opacity={0}
          depthWrite={false}
          colorWrite={false}
        />
      </instancedMesh>

      {/* Visible Native WebGL Stand Name Plaques: All Stands in Overview, Other Stands in Block Focus */}
      {(cameraStage === 'overview' || cameraStage === 'block') &&
        standPlaqueData
          .filter((item) => cameraStage === 'overview' || item.stand.id !== focusedStandId)
          .map((item) => (
            <StandPlaque
              key={`${venue.venueId}-${item.stand.id}`}
              stand={item.stand}
              position={item.position}
              minPriceINR={item.minPriceINR}
              availableCount={item.availableCount}
              isHovered={hoveredSection?.standId === item.stand.id}
              onHover={(isOver) => {
                if (isOver) {
                  onHoverSection({ standId: item.stand.id, tierId: null });
                } else {
                  onHoverSection(null);
                }
              }}
              onSelect={() => {
                if (!isCleanClick(pointerDownRef.current?.x ?? 0, pointerDownRef.current?.y ?? 0)) {
                  return;
                }
                onHoverSection(null);
                onHoverSeat(null);
                onSelectStand(item.stand);
              }}
            />
          ))}
      {/* In-3D Spatial Tier (Lower/Club/Upper) & Row Labels on the Focused Stand Only (Fades Out When Leaving) */}
      <StandTierRowLabels
        venue={venue}
        seats={seats}
        seatStatuses={seatStatuses}
        focusedStandId={focusedStandId}
        cameraStage={cameraStage}
      />
    </group>
  );
}
