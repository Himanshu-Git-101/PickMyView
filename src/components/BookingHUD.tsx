import { type RefObject, useEffect, useMemo, useState } from 'react';
import { STADIUM_REGISTRY } from '../data/stadiums/stadiumRegistry';
import { getEffectiveSeatPrice } from '../data/ipl2027/schedule';
import { TOUR_SHOT_LABELS } from './CameraRig';
import type { HoveredSectionInfo } from './stadium/InstancedSeats';
import type {
  CameraStage,
  IplMatchFixture,
  SeatNode,
  SeatStatus,
  StandConfig,
  TierId,
  TimeOfDay,
  VenueConfig,
} from '../types/venue';
import type {
  BookingConfirmation,
  SeatStatusMap,
} from '../services/bookingRepository';

interface BookingHUDProps {
  venue: VenueConfig;
  seats: SeatNode[];
  cameraStage: CameraStage;
  timeOfDay: TimeOfDay;
  focusedStand: StandConfig | null;
  selectedSeat: SeatNode | null;
  hoveredSeat: SeatNode | null;
  hoveredSection: HoveredSectionInfo | null;
  seatStatuses: SeatStatusMap;
  heldSeats: SeatNode[];
  isCartOpen: boolean;
  isBusy: boolean;
  lastConfirmation: BookingConfirmation | null;
  isTourActive: boolean;
  tourShotIndex: number;
  onToggleTour: () => void;
  onSelectTourShot: (idx: number) => void;
  onSwitchVenue: (venueId: string) => void;
  onToggleTimeOfDay: () => void;
  onReturnHome: () => void;
  onOpenAddStadium?: () => void;
  hoveredSeatOverlayRef?: RefObject<HTMLDivElement | null>;
  sectionTransitionNotice?: string | null;
  activeMatch?: IplMatchFixture | null;
  venueMatches?: IplMatchFixture[];
  onSelectMatch?: (matchId: string) => void;
  partySize?: number;
  onChangePartySize?: (size: number) => void;
  holdExpiresAtMs?: number | null;
  bookingEngine?: 'fastapi-sqlite' | 'sparse-local';
  bookingError?: string | null;
  onClearBookingError?: () => void;
  onOpenMyTickets?: () => void;
  onNavigateOverview: () => void;
  onNavigateStand: (stand: StandConfig) => void;
  onSelectSeat: (seat: SeatNode) => void;
  onCompareSeat: (direction: 'prev' | 'next' | 'rowDown' | 'rowUp') => void;
  onHoldSeat: (seatId: string) => void;
  onReleaseSeat: (seatId: string) => void;
  onConfirmBooking: () => void;
  onToggleCart: (open: boolean) => void;
  onClearConfirmation: () => void;
  onResetDemo: () => void;
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function getSectionNumber(standIndex: number, tierId?: TierId | null): string {
  const base = tierId === 'upper' ? 300 : tierId === 'club' ? 200 : 100;
  return String(base + (standIndex + 1) * 4);
}

function getTierDisplayLabel(tierId: TierId | null): string {
  if (tierId === 'lower') return 'LOWER TIER';
  if (tierId === 'club') return 'CLUB LEVEL';
  if (tierId === 'upper') return 'UPPER TIER';
  return 'ALL TIERS';
}

function getCompassLabel(angleDeg: number): string {
  const norm = ((angleDeg % 360) + 360) % 360;
  const dirs = ['North', 'NE', 'East', 'SE', 'South', 'SW', 'West', 'NW'];
  return dirs[Math.round(norm / 45) % 8];
}

function DirectionArrowIcon({ rotationDeg }: { rotationDeg: number }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
      style={{ transform: `rotate(${rotationDeg}deg)` }}
    >
      <line x1="8" y1="13.5" x2="8" y2="2.5" stroke="currentColor" strokeWidth="2" />
      <polyline
        points="3.5,7 8,2.5 12.5,7"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
      />
    </svg>
  );
}

export function BookingHUD({
  venue,
  seats,
  cameraStage,
  timeOfDay,
  focusedStand,
  selectedSeat,
  hoveredSeat,
  hoveredSection,
  seatStatuses,
  heldSeats,
  isCartOpen,
  isBusy,
  lastConfirmation,
  isTourActive,
  tourShotIndex,
  onToggleTour,
  onSelectTourShot,
  onSwitchVenue,
  onToggleTimeOfDay,
  onReturnHome,
  onOpenAddStadium,
  hoveredSeatOverlayRef,
  sectionTransitionNotice,
  activeMatch,
  venueMatches = [],
  onSelectMatch,
  partySize = 1,
  onChangePartySize,
  holdExpiresAtMs = null,
  bookingEngine = 'sparse-local',
  bookingError = null,
  onClearBookingError,
  onOpenMyTickets,
  onNavigateOverview,
  onNavigateStand,
  onSelectSeat,
  onCompareSeat,
  onHoldSeat,
  onReleaseSeat,
  onConfirmBooking,
  onToggleCart,
  onClearConfirmation,
  onResetDemo,
}: BookingHUDProps) {
  const [isVenueMenuOpen, setIsVenueMenuOpen] = useState(false);
  const [isFixtureMenuOpen, setIsFixtureMenuOpen] = useState(false);
  const [isRefDrawerOpen, setIsRefDrawerOpen] = useState(false);
  const [refTab, setRefTab] = useState<'video' | 'storyboard'>('video');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!holdExpiresAtMs) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [holdExpiresAtMs]);

  const holdCountdownLabel = useMemo(() => {
    if (!holdExpiresAtMs || heldSeats.length === 0) return null;
    const remSec = Math.max(0, Math.floor((holdExpiresAtMs - nowMs) / 1000));
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }, [holdExpiresAtMs, nowMs, heldSeats.length]);

  const priceOf = (seat: SeatNode) => getEffectiveSeatPrice(seat.basePriceINR, activeMatch);

  const refVideoSrc = `/stadium-references/${venue.referenceSlug}/reference-walkthrough.mp4`;
  const refStoryboardSrc = `/stadium-references/${venue.referenceSlug}/storyboard.png`;

  const heldTotalINR = heldSeats.reduce((sum, s) => sum + priceOf(s), 0);
  const selectedStatus: SeatStatus = selectedSeat
    ? (seatStatuses[selectedSeat.id] ?? 'available')
    : 'available';

  // Compute tier starting prices for idle Overview footer
  const tierStartingPrices = useMemo(() => {
    const mins: Record<TierId, number> = { lower: Infinity, club: Infinity, upper: Infinity };
    for (const s of seats) {
      const p = getEffectiveSeatPrice(s.basePriceINR, activeMatch);
      if (p < mins[s.tierId]) mins[s.tierId] = p;
    }
    return {
      lower: mins.lower === Infinity ? 1800 : mins.lower,
      club: mins.club === Infinity ? 9500 : mins.club,
      upper: mins.upper === Infinity ? 1200 : mins.upper,
    };
  }, [seats, activeMatch]);

  // Compute live hovered section stats for Stage 1 Overview morphing readout
  const hoveredSectionStats = useMemo(() => {
    if (!hoveredSection) return null;
    const standIdx = venue.stands.findIndex((st) => st.id === hoveredSection.standId);
    const stand = venue.stands[standIdx];
    if (!stand) return null;
    let avail = 0;
    let minPrice = Infinity;
    for (const s of seats) {
      if (
        s.standId === hoveredSection.standId &&
        (hoveredSection.tierId === null || s.tierId === hoveredSection.tierId)
      ) {
        if ((seatStatuses[s.id] ?? 'available') === 'available') avail++;
        const p = getEffectiveSeatPrice(s.basePriceINR, activeMatch);
        if (p < minPrice) minPrice = p;
      }
    }
    return {
      code: getSectionNumber(standIdx, hoveredSection.tierId),
      standName: stand.shortName.toUpperCase(),
      tierLabel: getTierDisplayLabel(hoveredSection.tierId),
      availableSeats: avail,
      minPrice: minPrice === Infinity ? 1500 : minPrice,
    };
  }, [hoveredSection, venue.stands, seats, seatStatuses]);

  // Compute focused stand stats & per-tier minimum prices for Stage 2 customer-friendly selector
  const focusedStandStats = useMemo(() => {
    if (!focusedStand) return null;
    const standIdx = venue.stands.findIndex((st) => st.id === focusedStand.id);
    let avail = 0;
    let minPrice = Infinity;
    const tierMins: Record<TierId, number> = { lower: Infinity, club: Infinity, upper: Infinity };
    const tierAvails: Record<TierId, number> = { lower: 0, club: 0, upper: 0 };
    for (const s of seats) {
      if (s.standId === focusedStand.id) {
        if ((seatStatuses[s.id] ?? 'available') === 'available') {
          avail++;
          tierAvails[s.tierId]++;
        }
        const p = getEffectiveSeatPrice(s.basePriceINR, activeMatch);
        if (p < minPrice) minPrice = p;
        if (p < tierMins[s.tierId]) tierMins[s.tierId] = p;
      }
    }
    return {
      code: getSectionNumber(standIdx, selectedSeat?.tierId ?? 'lower'),
      standIdx,
      availableSeats: avail,
      minPrice: minPrice === Infinity ? 1500 : minPrice,
      tierMins,
      tierAvails,
    };
  }, [focusedStand, venue.stands, seats, seatStatuses, selectedSeat?.tierId]);

  // Compute left, right, and opposite stands around the bowl for immersive edge navigation in Stage 2
  const standNavigation = useMemo(() => {
    if (!focusedStand || venue.stands.length < 2) return null;
    const sorted = [...venue.stands].sort(
      (a, b) => a.centerAngleDeg - b.centerAngleDeg
    );
    const idx = sorted.findIndex((st) => st.id === focusedStand.id);
    if (idx === -1) return null;

    const leftStand = sorted[(idx - 1 + sorted.length) % sorted.length];
    const rightStand = sorted[(idx + 1) % sorted.length];
    const oppositeStand =
      sorted[(idx + Math.floor(sorted.length / 2)) % sorted.length];

    return {
      leftStand,
      leftCompass: getCompassLabel(leftStand.centerAngleDeg),
      rightStand,
      rightCompass: getCompassLabel(rightStand.centerAngleDeg),
      oppositeStand,
      oppositeCompass: getCompassLabel(oppositeStand.centerAngleDeg),
    };
  }, [focusedStand, venue.stands]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Subtle Top & Bottom Dark Edge Vignettes (100% Full-Bleed 3D Canvas) */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-28"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,9,18,0.82) 0%, rgba(6,9,18,0.35) 60%, rgba(6,9,18,0) 100%)',
        }}
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-36"
        style={{
          background:
            'linear-gradient(0deg, rgba(6,9,18,0.88) 0%, rgba(6,9,18,0.45) 55%, rgba(6,9,18,0) 100%)',
        }}
      />

      {/* Subtle top readability scrim so header text stays crisp in bright Day sky mode */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-24 bg-gradient-to-b from-[#050A14]/75 via-[#050A14]/30 to-transparent"
      />
      {/* TOP BAR: 2 CLEAN CORNERS (VELMORA PARK FULL-BLEED STYLE) */}
      <header className="pointer-events-auto relative z-10 flex flex-wrap items-start justify-between gap-4 px-6 pt-5 sm:px-8 sm:pt-6">
        {/* Top-Left: Glowing Dot + Venue Name + Tickets + Inline Home/Switch */}
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#7EF2B8]" />
            <button
              type="button"
              onClick={onNavigateOverview}
              className="cursor-pointer text-sm font-bold uppercase tracking-[0.14em] text-[#FAF8F5]"
            >
              {venue.name}
            </button>
            <span className="text-xs font-medium text-[#94A3B8]">Tickets</span>
          </div>

          <div className="mt-1.5 flex items-center gap-3 pl-4.5 text-[11px] font-medium text-[#94A3B8]">
            <button
              type="button"
              onClick={onReturnHome}
              className="cursor-pointer text-[#CBD5E1]"
            >
              &larr; All Matches
            </button>
            <span className="text-[#475569]">/</span>
            <button
              type="button"
              onClick={() => setIsVenueMenuOpen((prev) => !prev)}
              className="cursor-pointer text-[#CBD5E1] hover:text-[#FAF8F5]"
            >
              Switch Stadium ({STADIUM_REGISTRY.length})
            </button>
          </div>

          {isVenueMenuOpen && (
            <div className="absolute top-full left-0 z-40 mt-3 w-72 border border-white/15 bg-[#0B101D]/95 text-[#FAF8F5]">
              <div className="border-b border-white/10 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8]">
                Select 3D Stadium
              </div>
              {STADIUM_REGISTRY.map((item) => {
                const isCurrent = item.venueId === venue.venueId;
                return (
                  <button
                    key={item.venueId}
                    type="button"
                    onClick={() => {
                      setIsVenueMenuOpen(false);
                      if (!isCurrent) onSwitchVenue(item.venueId);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between border-b border-white/10 px-3.5 py-2.5 text-left last:border-b-0 ${
                      isCurrent ? 'bg-white/10 text-[#FAF8F5]' : 'text-[#CBD5E1] hover:bg-white/5'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold">{item.name}</div>
                      <div className="text-[10px] text-[#94A3B8]">
                        {item.city} &middot; {item.totalCapacityBenchmark.toLocaleString()} cap
                      </div>
                    </div>
                    {isCurrent && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#7EF2B8]" />
                    )}
                  </button>
                );
              })}
              {onOpenAddStadium && (
                <button
                  type="button"
                  onClick={() => {
                    setIsVenueMenuOpen(false);
                    onOpenAddStadium();
                  }}
                  className="flex w-full cursor-pointer items-center justify-center border-t border-white/15 bg-[#F5C842]/10 px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#F5C842] hover:bg-[#F5C842]/20"
                >
                  + Add New Stadium (Photos / Video)
                </button>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Active Match Fixture Switcher + Utility Links + Hold Timer */}
        <div className="relative text-right">
          <button
            type="button"
            onClick={() => venueMatches.length > 1 && setIsFixtureMenuOpen((prev) => !prev)}
            className={`text-sm font-semibold tracking-tight text-[#FAF8F5] ${
              venueMatches.length > 1 ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            {activeMatch ? activeMatch.title : venue.match.title}
            {venueMatches.length > 1 && (
              <span className="ml-1.5 text-[10px] font-bold text-[#E2B96F]">
                ({venueMatches.length} fixtures &#9662;)
              </span>
            )}
          </button>
          <div className="mt-0.5 text-[11px] font-medium text-[#94A3B8]">
            {activeMatch
              ? `${activeMatch.dateTimeLabel} · ${activeMatch.stageLabel}`
              : `${venue.match.dateTimeLabel} · ${venue.match.seriesLabel}`}
          </div>

          {isFixtureMenuOpen && venueMatches.length > 0 && (
            <div className="absolute top-full right-0 z-40 mt-2 w-80 border border-white/15 bg-[#0B101D]/96 text-left text-[#FAF8F5]">
              <div className="border-b border-white/10 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8]">
                IPL 2027 Matches at {venue.shortName}
              </div>
              <div className="max-h-72 overflow-y-auto">
                {venueMatches.map((fx) => {
                  const isActive = fx.matchId === activeMatch?.matchId;
                  return (
                    <button
                      key={fx.matchId}
                      type="button"
                      onClick={() => {
                        setIsFixtureMenuOpen(false);
                        onSelectMatch?.(fx.matchId);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between border-b border-white/10 px-3.5 py-2.5 text-left last:border-b-0 ${
                        isActive ? 'bg-white/10 text-[#FAF8F5]' : 'text-[#CBD5E1] hover:bg-white/5'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">{fx.shortTitle}</div>
                        <div className="text-[10px] text-[#94A3B8]">{fx.dateTimeLabel}</div>
                      </div>
                      <span className="text-[10px] font-semibold uppercase text-[#E2B96F]">
                        {fx.timeOfDay === 'day' ? 'Day' : 'Night'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-2 flex items-center justify-end gap-3 text-[11px] font-medium text-[#CBD5E1]">
            <button
              type="button"
              onClick={onToggleTimeOfDay}
              className="cursor-pointer hover:text-[#FAF8F5]"
            >
              {timeOfDay === 'night' ? 'Night' : 'Day'}
            </button>
            <span className="text-[#475569]">/</span>
            <button
              type="button"
              onClick={() => setIsRefDrawerOpen((prev) => !prev)}
              className="cursor-pointer hover:text-[#FAF8F5]"
            >
              Ref Video
            </button>
            {onOpenMyTickets && (
              <>
                <span className="text-[#475569]">/</span>
                <button
                  type="button"
                  onClick={onOpenMyTickets}
                  className="cursor-pointer hover:text-[#FAF8F5]"
                >
                  Tickets
                </button>
              </>
            )}
            <span className="text-[#475569]">/</span>
            <button
              type="button"
              onClick={() => onToggleCart(!isCartOpen)}
              className="cursor-pointer font-semibold text-[#E2B96F]"
            >
              Cart ({heldSeats.length})
              {heldSeats.length > 0 ? ` · ${formatINR(heldTotalINR)}` : ''}
              {holdCountdownLabel ? ` · ${holdCountdownLabel}` : ''}
            </button>
          </div>
          {bookingEngine === 'fastapi-sqlite' && (
            <div className="mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#7EF2B8]/70">
              Live Hold Server
            </div>
          )}
        </div>
      </header>

      {/* STAGE 2: LIVE NEAR-SEAT FLOATING DETAILS CALLOUT (WARM IVORY EDITORIAL PALETTE) */}
      <div
        ref={hoveredSeatOverlayRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          opacity: 0,
          pointerEvents: 'none',
          zIndex: 25,
          willChange: 'transform, opacity',
        }}
      >
        {cameraStage === 'block' &&
          hoveredSeat &&
          (() => {
            const st = seatStatuses[hoveredSeat.id] ?? 'available';
            const dotColor =
              st === 'available'
                ? 'bg-[#1F6E4A]'
                : st === 'held_by_me'
                  ? 'bg-[#B47A18]'
                  : 'bg-[#78716C]';
            const statusColor =
              st === 'available'
                ? 'text-[#1F6E4A]'
                : st === 'held_by_me'
                  ? 'text-[#9A6510]'
                  : 'text-[#6B655E]';
            const statusText =
              st === 'available'
                ? 'Available'
                : st === 'held_by_me'
                  ? 'In Cart'
                  : st === 'held_by_other'
                    ? 'Reserved'
                    : 'Booked';
            return (
              <div className="-translate-x-1/2 -translate-y-full pb-2.5">
                <div className="min-w-[216px] rounded-[2px] border border-[#DDD6CB] bg-[#FBF9F5] px-3.5 py-2.5 text-left text-[#1C1917]">
                  <div className="flex items-center justify-between gap-3 border-b border-[#EAE4DB] pb-1.5">
                    <span className="font-mono-num text-[11px] font-bold tracking-wide text-[#44403C]">
                      Row {hoveredSeat.row} &middot; Seat {hoveredSeat.seatNumber}
                    </span>
                    <span className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${statusColor}`}>
                      <span className={`inline-block h-1.5 w-1.5 ${dotColor}`} />
                      {statusText}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="font-mono-num text-lg font-extrabold leading-none text-[#1C1917]">
                      {formatINR(priceOf(hoveredSeat))}
                    </span>
                    <span className="text-[11px] font-semibold text-[#6B655E]">
                      {hoveredSeat.distanceToPitchMeters}m &middot;{' '}
                      {hoveredSeat.isShadedByCanopy ? 'Shaded' : 'Open Sky'}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] font-medium text-[#78716C]">
                    {hoveredSeat.tierName}
                  </div>
                </div>
                <div className="mx-auto h-2.5 w-px bg-[#DDD6CB]" />
              </div>
            );
          })()}
      </div>

      {/* NON-BLOCKING FREE-AIR SECTION/TIER TRANSITION TEXT IN SEAT POV */}
      {cameraStage === 'seat' && sectionTransitionNotice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            textShadow:
              '0 2px 16px rgba(4, 8, 18, 0.96), 0 1px 4px rgba(4, 8, 18, 0.95)',
          }}
          className="pointer-events-none fixed top-16 left-1/2 z-30 -translate-x-1/2 text-center"
        >
          <div className="text-[11px] font-extrabold uppercase tracking-[0.26em] text-[#E2B96F]">
            Now In
          </div>
          <div className="mt-0.5 whitespace-nowrap text-xl font-extrabold uppercase tracking-[0.12em] text-[#FBF9F5] sm:text-2xl">
            {sectionTransitionNotice.replace(/^(Now in|Moved to)\s+/i, '')}
          </div>
        </div>
      )}

      {/* STAGE 3 (SEAT POV): TOP-CENTER EAGLE VIEW EXIT */}
      {cameraStage === 'seat' && (
        <button
          type="button"
          onClick={onNavigateOverview}
          style={{
            transform: 'translateX(-50%) perspective(520px) rotateX(14deg)',
            textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
          }}
          className="pointer-events-auto fixed top-6 left-1/2 z-20 flex cursor-pointer items-center gap-2 px-2 py-1 text-[#F5EFE6]"
        >
          <span className="text-[#E2B96F]">
            <DirectionArrowIcon rotationDeg={0} />
          </span>
          <span className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#E2B96F]">
            Eagle View
          </span>
        </button>
      )}

      {/* STAGE 2 ONLY: IMMERSIVE 3D FREE-FLOATING BORDER DIRECTIONAL CONTROLS (HIDDEN IN EAGLE VIEW) */}
      {cameraStage === 'block' && focusedStand && standNavigation && (
        <nav aria-label="Section directional navigation">
          {/* TOP BORDER: Lift Up to Eagle View */}
          <button
            type="button"
            onClick={onNavigateOverview}
            style={{
              transform: 'translateX(-50%) perspective(520px) rotateX(16deg)',
              textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
            }}
            className="pointer-events-auto fixed top-6 left-1/2 z-20 flex cursor-pointer items-center gap-2.5 px-2 py-1 text-[#FFFFFF]"
          >
            <span className="text-[#E2B96F]">
              <DirectionArrowIcon rotationDeg={0} />
            </span>
            <span className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#E2B96F]">
              Eagle View
            </span>
          </button>

          {/* LEFT BORDER: Adjacent Stand on the Left */}
          <button
            type="button"
            onClick={() => onNavigateStand(standNavigation.leftStand)}
            style={{
              transform: 'translateY(-50%) perspective(520px) rotateY(16deg)',
              textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
            }}
            className="pointer-events-auto fixed top-1/2 left-5 z-20 flex cursor-pointer items-center gap-3 px-2 py-1 text-left text-[#FFFFFF]"
            title={`Move to ${standNavigation.leftStand.name} (${standNavigation.leftCompass})`}
          >
            <span className="text-[#E2B96F]">
              <DirectionArrowIcon rotationDeg={-90} />
            </span>
            <div>
              <div className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#FBF9F5]">
                {standNavigation.leftStand.shortName}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#E2B96F]">
                {standNavigation.leftCompass}
              </div>
            </div>
          </button>

          {/* RIGHT BORDER: Adjacent Stand on the Right */}
          <button
            type="button"
            onClick={() => onNavigateStand(standNavigation.rightStand)}
            style={{
              transform: 'translateY(-50%) perspective(520px) rotateY(-16deg)',
              textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
            }}
            className="pointer-events-auto fixed top-1/2 right-5 z-20 flex cursor-pointer items-center gap-3 px-2 py-1 text-right text-[#FFFFFF]"
            title={`Move to ${standNavigation.rightStand.name} (${standNavigation.rightCompass})`}
          >
            <div>
              <div className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#FBF9F5]">
                {standNavigation.rightStand.shortName}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#E2B96F]">
                {standNavigation.rightCompass}
              </div>
            </div>
            <span className="text-[#E2B96F]">
              <DirectionArrowIcon rotationDeg={90} />
            </span>
          </button>

          {/* BOTTOM BORDER: Opposite Stand Across the Pitch */}
          <button
            type="button"
            onClick={() => onNavigateStand(standNavigation.oppositeStand)}
            style={{
              transform: 'translateX(-50%) perspective(520px) rotateX(-16deg)',
              textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
            }}
            className="pointer-events-auto fixed bottom-6 left-1/2 z-20 flex cursor-pointer items-center gap-2.5 px-2 py-1 text-[#FFFFFF]"
            title={`Move across to ${standNavigation.oppositeStand.name} (${standNavigation.oppositeCompass})`}
          >
            <span className="text-[#E2B96F]">
              <DirectionArrowIcon rotationDeg={180} />
            </span>
            <span className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#FBF9F5]">
              {standNavigation.oppositeStand.shortName}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#E2B96F]">
              {standNavigation.oppositeCompass}
            </span>
          </button>
        </nav>
      )}

      {/* BOTTOM BAR: CLEAN SEAT POV DOCK & OVERVIEW HINT (NO CLUTTERED BLOCK TIER BAR) */}
      {cameraStage === 'block' && focusedStand ? (
        <footer className="pointer-events-none relative z-10 flex justify-center px-4 pb-16 sm:px-8">
          {hoveredSectionStats && hoveredSection?.standId !== focusedStand.id && (
            <div
              className="rounded-[2px] border border-[#3E3933] bg-[#161412]/90 px-3 py-1 text-[11px] font-semibold text-[#E2B96F]"
            >
              Click to switch to {hoveredSectionStats.standName} &middot; from{' '}
              {formatINR(hoveredSectionStats.minPrice)}
            </div>
          )}
        </footer>
      ) : cameraStage === 'seat' && selectedSeat && focusedStand && focusedStandStats ? (
        <footer className="pointer-events-auto relative z-10 flex justify-center px-4 pb-6 sm:px-8">
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-[2px] border border-[#3E3933] bg-[#161412]/94 px-4 py-3 text-[#F7F4EE] sm:gap-5 sm:px-5">
            <div className="flex items-center gap-2.5 border-r border-[#332F2A] pr-3 text-xs font-semibold">
              <button
                type="button"
                onClick={onNavigateOverview}
                className="cursor-pointer text-[#E2B96F]"
              >
                &uarr; Eagle View
              </button>
              <span className="text-[#4B453E]">/</span>
              <button
                type="button"
                onClick={() => onNavigateStand(focusedStand)}
                className="cursor-pointer text-[#C7C0B6]"
              >
                &larr; Section
              </button>
            </div>

            <div className="text-left">
              <div className="font-mono-num text-xs font-extrabold uppercase tracking-wider text-[#FBF9F5]">
                Row {selectedSeat.row}, Seat {selectedSeat.seatNumber}
                <span className="ml-2 font-sans text-[11px] font-semibold text-[#E2B96F]">
                  {selectedSeat.tierName}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[#A8A29E]">
                {selectedSeat.distanceToPitchMeters}m to pitch &middot;{' '}
                {selectedSeat.isShadedByCanopy ? 'Canopy Shade' : 'Open Sky'} &middot;{' '}
                {selectedSeat.standName}
              </div>
            </div>

            <div className="flex items-center gap-1.5 border-l border-[#332F2A] pl-3 text-[11px] font-semibold text-[#D6D0C7]">
              <button
                type="button"
                onClick={() => onCompareSeat('prev')}
                className="cursor-pointer rounded-[2px] border border-[#3E3933] bg-[#211E1B] px-2.5 py-1 text-[#F5EFE6]"
                title="Previous seat (seamlessly crosses into adjacent section)"
              >
                &larr; Seat
              </button>
              <button
                type="button"
                onClick={() => onCompareSeat('next')}
                className="cursor-pointer rounded-[2px] border border-[#3E3933] bg-[#211E1B] px-2.5 py-1 text-[#F5EFE6]"
                title="Next seat (seamlessly crosses into adjacent section)"
              >
                Seat &rarr;
              </button>
              <button
                type="button"
                onClick={() => onCompareSeat('rowDown')}
                className="cursor-pointer rounded-[2px] border border-[#3E3933] bg-[#211E1B] px-2.5 py-1 text-[#F5EFE6]"
                title="Row closer (seamlessly steps across tiers)"
              >
                Row -
              </button>
              <button
                type="button"
                onClick={() => onCompareSeat('rowUp')}
                className="cursor-pointer rounded-[2px] border border-[#3E3933] bg-[#211E1B] px-2.5 py-1 text-[#F5EFE6]"
                title="Row higher (seamlessly steps across tiers)"
              >
                Row +
              </button>
            </div>

            {onChangePartySize && (
              <div className="flex items-center gap-1 border-l border-[#332F2A] pl-3 text-[10px] font-bold">
                <span className="mr-1 uppercase tracking-wider text-[#A8A29E]">Qty</span>
                {[1, 2, 3, 4, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChangePartySize(n)}
                    className={`cursor-pointer rounded-[2px] border px-1.5 py-0.5 ${
                      partySize === n
                        ? 'border-[#E2B96F] bg-[#E2B96F] text-[#161412]'
                        : 'border-[#3E3933] bg-[#211E1B] text-[#C7C0B6]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}

            {selectedStatus === 'available' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  onHoldSeat(selectedSeat.id);
                  onToggleCart(true);
                }}
                className="cursor-pointer rounded-[2px] bg-[#DC2626] px-5 py-2.5 font-mono-num text-xs font-extrabold uppercase tracking-wider text-[#FFFFFF] disabled:opacity-50"
              >
                {partySize > 1
                  ? `Add ${partySize} Seats · ${formatINR(priceOf(selectedSeat) * partySize)}`
                  : `Add Ticket · ${formatINR(priceOf(selectedSeat))}`}
              </button>
            )}

            {selectedStatus === 'held_by_me' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onReleaseSeat(selectedSeat.id)}
                  className="cursor-pointer border border-white/25 px-3 py-2 text-xs font-semibold text-[#FAF8F5]"
                >
                  Release
                </button>
                <button
                  type="button"
                  onClick={() => onToggleCart(true)}
                  className="cursor-pointer bg-[#F5C842] px-5 py-2.5 font-mono-num text-xs font-extrabold uppercase tracking-wider text-[#0B0F19]"
                >
                  Checkout &middot; {formatINR(heldTotalINR)}
                </button>
              </div>
            )}

            {(selectedStatus === 'booked' || selectedStatus === 'held_by_other') && (
              <div className="border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                {selectedStatus === 'booked' ? 'Seat Booked' : 'Seat Reserved'}
              </div>
            )}
          </div>
        </footer>
      ) : (
        <footer className="pointer-events-auto relative z-10 flex flex-wrap items-end justify-between gap-4 px-6 pb-6 sm:px-8 sm:pb-7">
          <div className="min-w-[260px]">
            {!hoveredSectionStats ? (
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#FAF8F5]">
                  CHOOSE A STAND TO EXPLORE SEATS
                </div>
                <div className="mt-1.5 text-xs font-medium text-[#94A3B8]">
                  Lower from {formatINR(tierStartingPrices.lower)} &middot; Club from{' '}
                  {formatINR(tierStartingPrices.club)} &middot; Upper from{' '}
                  {formatINR(tierStartingPrices.upper)}
                </div>
              </div>
            ) : (
              <div className="flex items-end gap-4">
                <div className="font-mono-num text-4xl font-bold leading-none tracking-tight text-[#FAF8F5]">
                  {hoveredSectionStats.code}
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.12em] text-[#FAF8F5]">
                    {hoveredSectionStats.standName} &middot; {hoveredSectionStats.tierLabel}
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#94A3B8]">
                    {hoveredSectionStats.availableSeats} seats from{' '}
                    {formatINR(hoveredSectionStats.minPrice)} &middot; Click to zoom in
                  </div>
                </div>
              </div>
            )}
          </div>
        </footer>
      )}

      {/* ON-DEMAND REFERENCE CALIBRATION DRAWER */}
      {isRefDrawerOpen && (
        <aside
          aria-label="Real-time reference calibration drawer"
          className="pointer-events-auto fixed top-20 left-6 z-30 flex max-h-[calc(100vh-7rem)] w-[calc(100%-3rem)] max-w-md flex-col overflow-y-auto border border-white/15 bg-[#0B101D]/95 text-[#FAF8F5]"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider">
                Reference Calibration
              </div>
              <div className="text-[10px] text-[#94A3B8]">
                {venue.name} &middot; Local Wikimedia Reel
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsRefDrawerOpen(false)}
              className="cursor-pointer border border-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#CBD5E1]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 border-b border-white/10 text-[11px] font-semibold uppercase">
            <button
              type="button"
              onClick={() => setRefTab('video')}
              className={`cursor-pointer border-r border-white/10 py-2 ${
                refTab === 'video' ? 'bg-white/15 text-[#FAF8F5]' : 'text-[#94A3B8]'
              }`}
            >
              Walkthrough (.mp4)
            </button>
            <button
              type="button"
              onClick={() => setRefTab('storyboard')}
              className={`cursor-pointer py-2 ${
                refTab === 'storyboard' ? 'bg-white/15 text-[#FAF8F5]' : 'text-[#94A3B8]'
              }`}
            >
              Storyboard (.png)
            </button>
          </div>

          <div className="border-b border-white/10 bg-black p-2">
            {refTab === 'video' ? (
              <video
                key={refVideoSrc}
                src={refVideoSrc}
                controls
                loop
                muted
                autoPlay
                playsInline
                className="aspect-video w-full object-contain"
              />
            ) : (
              <img
                key={refStoryboardSrc}
                src={refStoryboardSrc}
                alt={`${venue.name} architectural reference storyboard`}
                className="aspect-video w-full object-contain"
              />
            )}
          </div>

          <div className="p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#CBD5E1]">
                {isTourActive
                  ? TOUR_SHOT_LABELS[tourShotIndex % TOUR_SHOT_LABELS.length]
                  : '8-Shot Architectural Tour'}
              </span>
              <button
                type="button"
                onClick={onToggleTour}
                className="cursor-pointer rounded-full bg-[#F5C842] px-3.5 py-1 text-[10px] font-bold uppercase text-[#0B0F19]"
              >
                {isTourActive ? 'Stop Tour' : 'Start Tour'}
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1">
              {TOUR_SHOT_LABELS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onSelectTourShot(idx)}
                  className={`cursor-pointer border px-2 py-1.5 text-left text-[10px] font-medium ${
                    isTourActive && tourShotIndex === idx
                      ? 'border-[#F5C842] bg-[#F5C842]/20 text-[#F5C842]'
                      : 'border-white/10 bg-white/5 text-[#CBD5E1]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>
      )}

      {/* NON-BLOCKING BOOKING CAP / VALIDATION NOTICE */}
      {bookingError && (
        <div
          role="alert"
          className="pointer-events-auto fixed top-20 right-6 z-40 flex items-center gap-3 rounded-[2px] border border-[#DC2626]/60 bg-[#161412]/95 px-4 py-2 text-xs font-semibold text-[#FBF9F5]"
        >
          <span>{bookingError}</span>
          {onClearBookingError && (
            <button
              type="button"
              onClick={onClearBookingError}
              className="cursor-pointer text-[10px] uppercase text-[#E2B96F]"
            >
              OK
            </button>
          )}
        </div>
      )}

      {/* ON-DEMAND BOOKING CART DRAWER */}
      {isCartOpen && (
        <aside
          aria-label="Booking cart"
          className="pointer-events-auto fixed top-5 right-6 bottom-5 z-30 flex w-[calc(100%-3rem)] max-w-sm flex-col border border-white/15 bg-[#0B101D]/96 text-[#FAF8F5]"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div>
              <div className="text-sm font-bold uppercase tracking-wider">Your Tickets</div>
              <div className="text-[11px] text-[#94A3B8]">
                {venue.name} &middot; {venue.city}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleCart(false)}
              className="cursor-pointer border border-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase text-[#CBD5E1]"
            >
              Close
            </button>
          </div>

          {lastConfirmation && (
            <div className="border-b border-white/10 bg-[#7EF2B8]/10 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#7EF2B8]">
                  Booking Confirmed
                </span>
                <button
                  type="button"
                  onClick={onClearConfirmation}
                  className="cursor-pointer text-[10px] text-[#94A3B8]"
                >
                  Dismiss
                </button>
              </div>
              <div className="font-mono-num mt-1 text-sm font-bold text-[#FAF8F5]">
                {lastConfirmation.bookingReference}
              </div>
              <div className="mt-0.5 text-[11px] text-[#CBD5E1]">
                {lastConfirmation.seatIds.length} seat
                {lastConfirmation.seatIds.length === 1 ? '' : 's'} locked
              </div>
            </div>
          )}

          <div className="flex-1 divide-y divide-white/10 overflow-y-auto">
            {heldSeats.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-xs uppercase tracking-widest text-[#64748B]">
                No seats selected
              </div>
            ) : (
              heldSeats.map((seat) => (
                <div key={seat.id} className="flex items-start justify-between gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSeat(seat);
                      onToggleCart(false);
                    }}
                    className="cursor-pointer text-left"
                  >
                    <div className="text-xs font-semibold text-[#FAF8F5]">
                      {seat.standName}
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-[#94A3B8]">
                      {seat.blockCode} &middot; Row {seat.row} &middot; Seat {seat.seatNumber}
                    </div>
                  </button>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="font-mono-num text-xs font-bold text-[#F5C842]">
                      {formatINR(priceOf(seat))}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReleaseSeat(seat.id)}
                      className="cursor-pointer text-[10px] text-[#94A3B8] hover:text-[#FAF8F5]"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-white/10 p-4">
            <div className="flex items-baseline justify-between font-mono-num">
              <span className="text-xs text-[#94A3B8]">Total ({heldSeats.length})</span>
              <span className="text-base font-bold text-[#FAF8F5]">
                {formatINR(heldTotalINR)}
              </span>
            </div>
            <button
              type="button"
              disabled={heldSeats.length === 0 || isBusy}
              onClick={onConfirmBooking}
              className="mt-3 w-full cursor-pointer rounded-full bg-[#F5C842] py-3 text-xs font-bold uppercase tracking-wider text-[#0B0F19] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Confirm Booking
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="mt-2 w-full cursor-pointer py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#94A3B8] hover:text-[#FAF8F5]"
            >
              Reset Inventory
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
