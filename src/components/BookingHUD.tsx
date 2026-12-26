import { type RefObject, useEffect, useMemo, useState } from 'react';
import {
  getEffectiveSeatPrice,
  getMatchesForVenue,
} from '../data/ipl2027/schedule';
import { IPL_2027_TEAMS } from '../data/ipl2027/teams';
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
import type { VenueWeatherState, WeatherCondition } from '../services/weatherService';

function WeatherGlyph({ condition, isNight }: { condition: WeatherCondition; isNight: boolean }) {
  if (condition === 'rain' || condition === 'drizzle' || condition === 'storm') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M3.5 9.5h9a2.5 2.5 0 0 0 0-5 3.6 3.6 0 0 0-7-1 2.4 2.4 0 0 0-2 6Z" stroke="currentColor" strokeWidth="1.4" />
        <line x1="5.2" y1="11.5" x2="4.4" y2="14.2" stroke="currentColor" strokeWidth="1.4" />
        <line x1="8.2" y1="11.5" x2="7.4" y2="14.2" stroke="currentColor" strokeWidth="1.4" />
        <line x1="11.2" y1="11.5" x2="10.4" y2="14.2" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (condition === 'cloudy' || condition === 'partly-cloudy' || condition === 'fog') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M3.2 11.2h9.6a2.4 2.4 0 0 0 0-4.8 3.6 3.6 0 0 0-7-1.1 2.5 2.5 0 0 0-2.6 5.9Z" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (isNight) {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M13 10.2A5.4 5.4 0 0 1 5.8 3a5.4 5.4 0 1 0 7.2 7.2Z" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
      <line x1="8" y1="1.5" x2="8" y2="3.2" stroke="currentColor" strokeWidth="1.4" />
      <line x1="8" y1="12.8" x2="8" y2="14.5" stroke="currentColor" strokeWidth="1.4" />
      <line x1="1.5" y1="8" x2="3.2" y2="8" stroke="currentColor" strokeWidth="1.4" />
      <line x1="12.8" y1="8" x2="14.5" y2="8" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

interface BookingHUDProps {
  venue: VenueConfig;
  seats: SeatNode[];
  cameraStage: CameraStage;
  timeOfDay: TimeOfDay;
  weather?: VenueWeatherState | null;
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
  onConfirmBooking: (attendee?: {
    attendeeName?: string;
    attendeeContact?: string;
  }) => void;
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

function StepChevronIcon({ dir }: { dir: 'left' | 'right' | 'up' | 'down' }) {
  const points =
    dir === 'left'
      ? '8.5,2.5 4,7 8.5,11.5'
      : dir === 'right'
        ? '5.5,2.5 10,7 5.5,11.5'
        : dir === 'up'
          ? '2.5,8.5 7,4 11.5,8.5'
          : '2.5,5.5 7,10 11.5,5.5';
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.8"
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
  weather,
  focusedStand,
  selectedSeat,
  hoveredSeat,
  hoveredSection,
  seatStatuses,
  heldSeats,
  isCartOpen,
  isBusy,
  lastConfirmation,
  onToggleTimeOfDay,
  onReturnHome,
  hoveredSeatOverlayRef,
  sectionTransitionNotice,
  activeMatch,
  venueMatches = [],
  partySize = 1,
  onChangePartySize,
  holdExpiresAtMs = null,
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [attendeeName, setAttendeeName] = useState(() => {
    try {
      return window.localStorage.getItem('pickmyview:v2:attendee-name') ?? '';
    } catch {
      return '';
    }
  });
  const [attendeeContact, setAttendeeContact] = useState(() => {
    try {
      return window.localStorage.getItem('pickmyview:v2:attendee-contact') ?? '';
    } catch {
      return '';
    }
  });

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

  const displayMatch = useMemo(
    () => activeMatch ?? venueMatches[0] ?? getMatchesForVenue(venue.venueId)[0] ?? null,
    [activeMatch, venueMatches, venue.venueId]
  );

  const homeTeamInfo = displayMatch ? IPL_2027_TEAMS[displayMatch.homeTeam] : null;
  const awayTeamInfo = displayMatch ? IPL_2027_TEAMS[displayMatch.awayTeam] : null;

  const priceOf = (seat: SeatNode) => getEffectiveSeatPrice(seat.basePriceINR, activeMatch);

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
  }, [hoveredSection, venue.stands, seats, seatStatuses, activeMatch]);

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
            'linear-gradient(180deg, rgba(6,9,18,0.84) 0%, rgba(6,9,18,0.36) 60%, rgba(6,9,18,0) 100%)',
        }}
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-36"
        style={{
          background:
            'linear-gradient(0deg, rgba(6,9,18,0.88) 0%, rgba(6,9,18,0.45) 55%, rgba(6,9,18,0) 100%)',
        }}
      />

      {/* TOP BAR: LEFT VENUE BACK-LINK | CENTER PROMINENT MATCH BANNER | RIGHT DAY/NIGHT & CART */}
      <header className="pointer-events-auto relative z-10 grid grid-cols-1 items-start gap-3 px-5 pt-4 sm:px-7 sm:pt-5 lg:grid-cols-[1fr_auto_1fr]">
        {/* Top-Left: Clean All Matches Back Button + Stadium Identity (No Switch Stadium Button) */}
        <div className="flex flex-col items-start">
          <button
            type="button"
            onClick={onReturnHome}
            className="flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-white/20 bg-[#0B101D]/90 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FAF8F5]"
          >
            <span>&larr;</span>
            <span>All Matches</span>
          </button>
          <button
            type="button"
            onClick={onNavigateOverview}
            className="mt-2 flex cursor-pointer items-center gap-2 text-left"
          >
            <span className="inline-block h-2 w-2 bg-[#7EF2B8]" />
            <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#FAF8F5]">
              {venue.name}
            </span>
            <span className="text-[11px] font-medium text-[#94A3B8]">
              &middot; {venue.city}
            </span>
          </button>
          {weather && (
            <div
              className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]"
              title={
                weather.isLive
                  ? `Live ${weather.city} weather (${weather.humidityPct}% humidity, ${weather.windSpeedKmh} km/h wind)`
                  : `${weather.city} forecast fallback`
              }
            >
              <WeatherGlyph condition={weather.condition} isNight={timeOfDay === 'night'} />
              <span className="font-mono-num text-[#FAF8F5]">{weather.temperatureC}&deg;C</span>
              <span>&middot; {weather.label}</span>
              {weather.isLive && (
                <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#7EF2B8]">
                  &middot; LIVE
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Center: Static Prominent Active Match Identity Banner (No Dropdown) */}
        <div className="relative flex flex-col items-center justify-self-center">
          <div className="flex items-center gap-3 rounded-[2px] border border-white/20 bg-[#0B101D]/94 px-4 py-2 text-[#FAF8F5]">
            {homeTeamInfo && (
              <img
                src={homeTeamInfo.logoUrl}
                alt={`${homeTeamInfo.code} logo`}
                className="h-7 w-7 shrink-0 object-contain"
              />
            )}
            <div className="text-center">
              <div className="text-xs font-black uppercase tracking-wider text-[#FFFFFF] sm:text-sm">
                {displayMatch ? displayMatch.title : venue.match.title}
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#CBD5E1] sm:text-[11px]">
                {displayMatch
                  ? `IPL 2027 · Match ${String(displayMatch.matchNumber).padStart(2, '0')} · ${displayMatch.dateTimeLabel}`
                  : `${venue.match.seriesLabel} · ${venue.match.dateTimeLabel}`}
              </div>
            </div>
            {awayTeamInfo && (
              <img
                src={awayTeamInfo.logoUrl}
                alt={`${awayTeamInfo.code} logo`}
                className="h-7 w-7 shrink-0 object-contain"
              />
            )}
          </div>
        </div>

        {/* Top-Right: Prominent Segmented DAY / NIGHT Match Switch + Tickets + Cart */}
        <div className="flex flex-wrap items-center justify-start gap-2 lg:justify-end">
          <div
            role="group"
            aria-label="Match lighting mode"
            className="inline-flex items-center rounded-[2px] border border-white/25 bg-[#0B101D]/95 p-0.5"
          >
            <button
              type="button"
              aria-pressed={timeOfDay === 'day'}
              onClick={() => {
                if (timeOfDay !== 'day') onToggleTimeOfDay();
              }}
              className={`flex cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                timeOfDay === 'day'
                  ? 'bg-[#F5EFE6] text-[#111318]'
                  : 'text-[#94A3B8]'
              }`}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.6" />
                <line x1="8" y1="1.2" x2="8" y2="3" stroke="currentColor" strokeWidth="1.5" />
                <line x1="8" y1="13" x2="8" y2="14.8" stroke="currentColor" strokeWidth="1.5" />
                <line x1="1.2" y1="8" x2="3" y2="8" stroke="currentColor" strokeWidth="1.5" />
                <line x1="13" y1="8" x2="14.8" y2="8" stroke="currentColor" strokeWidth="1.5" />
                <line x1="3.2" y1="3.2" x2="4.5" y2="4.5" stroke="currentColor" strokeWidth="1.5" />
                <line x1="11.5" y1="11.5" x2="12.8" y2="12.8" stroke="currentColor" strokeWidth="1.5" />
                <line x1="12.8" y1="3.2" x2="11.5" y2="4.5" stroke="currentColor" strokeWidth="1.5" />
                <line x1="4.5" y1="11.5" x2="3.2" y2="12.8" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <span>Day</span>
            </button>

            <button
              type="button"
              aria-pressed={timeOfDay === 'night'}
              onClick={() => {
                if (timeOfDay !== 'night') onToggleTimeOfDay();
              }}
              className={`flex cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                timeOfDay === 'night'
                  ? 'bg-[#E2B96F] text-[#0B101D]'
                  : 'text-[#94A3B8]'
              }`}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M13.2 10.4A5.6 5.6 0 0 1 5.6 2.8a5.6 5.6 0 1 0 7.6 7.6Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
              <span>Night</span>
            </button>
          </div>

          {onOpenMyTickets && (
            <button
              type="button"
              onClick={onOpenMyTickets}
              className="cursor-pointer rounded-[2px] border border-white/20 bg-[#0B101D]/90 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FAF8F5]"
            >
              Tickets
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleCart(!isCartOpen)}
            className="cursor-pointer rounded-[2px] border border-[#E2B96F]/55 bg-[#0B101D]/92 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#E2B96F]"
          >
            Cart ({heldSeats.length})
            {heldSeats.length > 0 ? ` · ${formatINR(heldTotalINR)}` : ''}
            {holdCountdownLabel ? ` · ${holdCountdownLabel}` : ''}
          </button>
        </div>
      </header>

      {/* STAGE 2: LIVE NEAR-SEAT FLOATING DETAILS CALLOUT */}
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
                ? 'bg-[#15803D]'
                : st === 'held_by_me'
                  ? 'bg-[#B47A18]'
                  : 'bg-[#78716C]';
            const statusColor =
              st === 'available'
                ? 'text-[#15803D]'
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
                <div className="min-w-[216px] rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3.5 py-2.5 text-left text-[#111318]">
                  <div className="flex items-center justify-between gap-3 border-b border-[#E2E5EC] pb-1.5">
                    <span className="font-mono-num text-[11px] font-bold tracking-wide text-[#111318]">
                      Row {hoveredSeat.row} &middot; Seat {hoveredSeat.seatNumber}
                    </span>
                    <span
                      className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${statusColor}`}
                    >
                      <span className={`inline-block h-1.5 w-1.5 ${dotColor}`} />
                      {statusText}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="font-mono-num text-lg font-extrabold leading-none text-[#111318]">
                      {formatINR(priceOf(hoveredSeat))}
                    </span>
                    <span className="text-[11px] font-semibold text-[#5E6472]">
                      {hoveredSeat.distanceToPitchMeters}m &middot;{' '}
                      {hoveredSeat.isShadedByCanopy ? 'Shaded' : 'Open Sky'}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] font-medium text-[#5E6472]">
                    {hoveredSeat.tierName}
                  </div>
                </div>
                <div className="mx-auto h-2.5 w-px bg-[#E2E5EC]" />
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
          className="pointer-events-none fixed top-28 left-1/2 z-30 -translate-x-1/2 text-center"
        >
          <div className="text-[11px] font-extrabold uppercase tracking-[0.26em] text-[#E2B96F]">
            Now In
          </div>
          <div className="mt-0.5 whitespace-nowrap text-xl font-extrabold uppercase tracking-[0.12em] text-[#FBF9F5] sm:text-2xl">
            {sectionTransitionNotice.replace(/^(Now in|Moved to)\s+/i, '')}
          </div>
        </div>
      )}

      {/* STAGE 3 (SEAT POV): TOP-CENTER EAGLE VIEW EXIT (BELOW MATCH BANNER) */}
      {cameraStage === 'seat' && (
        <button
          type="button"
          onClick={onNavigateOverview}
          style={{
            transform: 'translateX(-50%) perspective(520px) rotateX(14deg)',
            textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
          }}
          className="pointer-events-auto fixed top-[74px] left-1/2 z-20 flex cursor-pointer items-center gap-2 px-2 py-1 text-[#F5EFE6]"
        >
          <span className="text-[#E2B96F]">
            <DirectionArrowIcon rotationDeg={0} />
          </span>
          <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#E2B96F]">
            Eagle View
          </span>
        </button>
      )}

      {/* STAGE 2 ONLY: IMMERSIVE 3D FREE-FLOATING BORDER DIRECTIONAL CONTROLS */}
      {cameraStage === 'block' && focusedStand && standNavigation && (
        <nav aria-label="Section directional navigation">
          {/* TOP BORDER (BELOW MATCH BANNER): Lift Up to Eagle View */}
          <button
            type="button"
            onClick={onNavigateOverview}
            style={{
              transform: 'translateX(-50%) perspective(520px) rotateX(16deg)',
              textShadow: '0 1px 10px rgba(6, 9, 18, 0.95)',
            }}
            className="pointer-events-auto fixed top-[74px] left-1/2 z-20 flex cursor-pointer items-center gap-2 px-2 py-1 text-[#FFFFFF]"
          >
            <span className="text-[#E2B96F]">
              <DirectionArrowIcon rotationDeg={0} />
            </span>
            <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#E2B96F]">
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

      {/* BOTTOM BAR: REDESIGNED ARCHITECTURAL TICKET-PASS & SPATIAL SEAT STEPPER CONSOLE */}
      {cameraStage === 'block' && focusedStand ? (
        <footer className="pointer-events-none relative z-10 flex justify-center px-4 pb-16 sm:px-8">
          {hoveredSectionStats && hoveredSection?.standId !== focusedStand.id && (
            <div className="rounded-[2px] border border-white/20 bg-[#0B101D]/92 px-3.5 py-1.5 text-[11px] font-semibold text-[#E2B96F]">
              Click to switch to {hoveredSectionStats.standName} &middot; from{' '}
              {formatINR(hoveredSectionStats.minPrice)}
            </div>
          )}
        </footer>
      ) : cameraStage === 'seat' && selectedSeat && focusedStand ? (
        <footer
          aria-label="Seat view selection console"
          className="pointer-events-auto relative z-10 flex justify-center px-3 pb-4 sm:px-6 sm:pb-5"
        >
          <div className="w-full max-w-4xl overflow-hidden rounded-[2px] border border-[#D8DCE6] bg-[#FFFFFF] text-[#111318]">
            {/* Top Slim Telemetry & View Exit Ribbon */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E5EC] bg-[#F5F6F8] px-4 py-1.5 text-[11px]">
              <div className="flex items-center gap-3 font-bold">
                <button
                  type="button"
                  onClick={() => onNavigateStand(focusedStand)}
                  className="flex cursor-pointer items-center gap-1 text-[#111318]"
                >
                  <StepChevronIcon dir="left" />
                  <span>Section View</span>
                </button>
                <span className="text-[#CBD5E1]">|</span>
                <button
                  type="button"
                  onClick={onNavigateOverview}
                  className="flex cursor-pointer items-center gap-1 text-[#5E6472]"
                >
                  <StepChevronIcon dir="up" />
                  <span>Eagle View</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-semibold text-[#5E6472]">
                <span className="font-mono-num font-bold text-[#111318]">
                  {selectedSeat.distanceToPitchMeters}m
                </span>
                <span>to pitch</span>
                <span className="text-[#CBD5E1]">&middot;</span>
                <span className="font-mono-num font-bold text-[#111318]">
                  {selectedSeat.elevationDeg}&deg;
                </span>
                <span>angle</span>
                <span className="text-[#CBD5E1]">&middot;</span>
                <span>{selectedSeat.viewClassification.split(' (')[0]}</span>
                <span className="text-[#CBD5E1]">&middot;</span>
                <span className="font-bold text-[#111318]">
                  {selectedSeat.isShadedByCanopy ? 'Canopy Shaded' : 'Open Sky'}
                </span>
              </div>
            </div>

            {/* Main 3-Zone Architectural Ticket Stub & Spatial Navigator */}
            <div className="grid grid-cols-1 divide-y divide-[#E2E5EC] lg:grid-cols-[1.15fr_auto_1.15fr] lg:divide-x lg:divide-y-0">
              {/* Zone 1: Exact Stand, Tier, Block, Row & Seat Identity */}
              <div className="flex flex-col justify-center px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#DC2626]">
                    {selectedSeat.standName}
                  </span>
                  <span className="text-[#CBD5E1]">&middot;</span>
                  <span className="truncate text-[10px] font-bold uppercase tracking-wider text-[#5E6472]">
                    {selectedSeat.tierName}
                  </span>
                </div>

                <div className="mt-1.5 flex items-baseline gap-4">
                  <div>
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[#5E6472]">
                      Block
                    </span>
                    <span className="font-mono-num text-sm font-black text-[#111318]">
                      {selectedSeat.blockCode}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-[#E2E5EC]" />
                  <div>
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[#5E6472]">
                      Row
                    </span>
                    <span className="font-mono-num text-lg font-black leading-none text-[#111318]">
                      {String(selectedSeat.row).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-[#E2E5EC]" />
                  <div>
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[#5E6472]">
                      Seat
                    </span>
                    <span className="font-mono-num text-lg font-black leading-none text-[#111318]">
                      {String(selectedSeat.seatNumber).padStart(2, '0')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Zone 2: Clean 2-Axis Spatial Seat & Row Stepper */}
              <div className="flex flex-wrap items-center justify-center gap-2 bg-[#FAFBFD] px-4 py-3">
                {/* Lateral Seat Axis */}
                <div
                  role="group"
                  aria-label="Step between seats"
                  className="inline-flex items-center rounded-[2px] border border-[#D8DCE6] bg-[#FFFFFF]"
                >
                  <button
                    type="button"
                    onClick={() => onCompareSeat('prev')}
                    className="flex h-9 cursor-pointer items-center gap-1 border-r border-[#E2E5EC] px-2.5 text-xs font-bold text-[#111318]"
                    title="Previous seat (Left Arrow)"
                  >
                    <StepChevronIcon dir="left" />
                    <span>Prev Seat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompareSeat('next')}
                    className="flex h-9 cursor-pointer items-center gap-1 px-2.5 text-xs font-bold text-[#111318]"
                    title="Next seat (Right Arrow)"
                  >
                    <span>Next Seat</span>
                    <StepChevronIcon dir="right" />
                  </button>
                </div>

                {/* Vertical Row Axis */}
                <div
                  role="group"
                  aria-label="Step between rows"
                  className="inline-flex items-center rounded-[2px] border border-[#D8DCE6] bg-[#FFFFFF]"
                >
                  <button
                    type="button"
                    onClick={() => onCompareSeat('rowDown')}
                    className="flex h-9 cursor-pointer items-center gap-1 border-r border-[#E2E5EC] px-2.5 text-xs font-bold text-[#111318]"
                    title="Move one row closer to pitch (Down Arrow)"
                  >
                    <StepChevronIcon dir="down" />
                    <span>Row Front</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompareSeat('rowUp')}
                    className="flex h-9 cursor-pointer items-center gap-1 px-2.5 text-xs font-bold text-[#111318]"
                    title="Move one row higher up stand (Up Arrow)"
                  >
                    <span>Row Back</span>
                    <StepChevronIcon dir="up" />
                  </button>
                </div>
              </div>

              {/* Zone 3: Ticket Quantity, Price & Primary Booking Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  {onChangePartySize && selectedStatus === 'available' ? (
                    <div className="flex items-center gap-1">
                      <span className="mr-1 text-[9px] font-bold uppercase tracking-wider text-[#5E6472]">
                        Seats
                      </span>
                      {[1, 2, 3, 4, 6].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => onChangePartySize(n)}
                          className={`font-mono-num h-5 w-5 cursor-pointer rounded-[2px] border text-[10px] font-extrabold ${
                            partySize === n
                              ? 'border-[#111318] bg-[#111318] text-[#FFFFFF]'
                              : 'border-[#D8DCE6] bg-[#F5F6F8] text-[#5E6472]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                      <span
                        className={`inline-block h-1.5 w-1.5 ${
                          selectedStatus === 'held_by_me' ? 'bg-[#15803D]' : 'bg-[#64748B]'
                        }`}
                      />
                      <span
                        className={
                          selectedStatus === 'held_by_me' ? 'text-[#15803D]' : 'text-[#5E6472]'
                        }
                      >
                        {selectedStatus === 'held_by_me'
                          ? 'Reserved in Your Cart'
                          : selectedStatus === 'booked'
                            ? 'Already Booked'
                            : 'Held by Another Fan'}
                      </span>
                    </div>
                  )}

                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-lg font-black leading-none text-[#111318]">
                      {formatINR(
                        priceOf(selectedSeat) *
                          (selectedStatus === 'available' ? partySize : 1)
                      )}
                    </span>
                    {selectedStatus === 'available' && partySize > 1 && (
                      <span className="font-mono-num text-[10px] font-semibold text-[#5E6472]">
                        ({formatINR(priceOf(selectedSeat))} &times; {partySize})
                      </span>
                    )}
                  </div>
                </div>

                {selectedStatus === 'available' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      onHoldSeat(selectedSeat.id);
                      onToggleCart(true);
                    }}
                    className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-[2px] bg-[#DC2626] px-5 text-xs font-extrabold uppercase tracking-wider text-[#FFFFFF] disabled:opacity-50"
                  >
                    {partySize > 1 ? `Book ${partySize} Seats` : 'Book Seat'}
                  </button>
                )}

                {selectedStatus === 'held_by_me' && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onReleaseSeat(selectedSeat.id)}
                      className="h-9 cursor-pointer whitespace-nowrap rounded-[2px] border border-[#D8DCE6] bg-[#F5F6F8] px-3 text-xs font-bold text-[#111318]"
                    >
                      Release
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCart(true)}
                      className="h-9 cursor-pointer whitespace-nowrap rounded-[2px] bg-[#DC2626] px-4 text-xs font-extrabold uppercase tracking-wider text-[#FFFFFF]"
                    >
                      Checkout
                    </button>
                  </div>
                )}

                {(selectedStatus === 'booked' || selectedStatus === 'held_by_other') && (
                  <button
                    type="button"
                    onClick={() => onCompareSeat('next')}
                    className="h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-[2px] border border-[#111318] bg-[#FFFFFF] px-3.5 text-xs font-bold text-[#111318]"
                  >
                    Next Seat &rarr;
                  </button>
                )}
              </div>
            </div>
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

      {/* ON-DEMAND BOOKING CART & CHECKOUT DRAWER */}
      {isCartOpen && (
        <aside
          aria-label="Booking cart"
          className="pointer-events-auto fixed top-5 right-6 bottom-5 z-30 flex w-[calc(100%-3rem)] max-w-sm flex-col rounded-[2px] border border-white/15 bg-[#0B101D]/96 text-[#FAF8F5]"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div className="min-w-0 pr-2">
              <div className="text-sm font-bold uppercase tracking-wider">Checkout</div>
              <div className="mt-0.5 truncate text-[11px] font-medium text-[#CBD5E1]">
                {displayMatch ? displayMatch.title : venue.match.title}
              </div>
              <div className="truncate text-[10px] text-[#94A3B8]">
                {venue.name}, {venue.city}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleCart(false)}
              className="shrink-0 cursor-pointer rounded-[2px] border border-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase text-[#CBD5E1]"
            >
              Close
            </button>
          </div>

          {holdCountdownLabel && heldSeats.length > 0 && (
            <div className="flex items-center justify-between border-b border-white/10 bg-[#131C2E] px-4 py-2 text-[11px]">
              <span className="font-semibold text-[#CBD5E1]">Seats reserved for checkout</span>
              <span className="font-mono-num font-bold text-[#F5C842]">
                {holdCountdownLabel}
              </span>
            </div>
          )}

          {lastConfirmation && (
            <div className="border-b border-white/10 bg-[#15803D]/20 p-4">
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
                {lastConfirmation.seatIds.length} digital match pass
                {lastConfirmation.seatIds.length === 1 ? '' : 'es'} issued
              </div>
              {onOpenMyTickets && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleCart(false);
                    onOpenMyTickets();
                  }}
                  className="mt-2.5 w-full cursor-pointer rounded-[2px] border border-[#7EF2B8]/50 bg-[#0B101D] py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7EF2B8]"
                >
                  View Digital Ticket Pass
                </button>
              )}
            </div>
          )}

          <div className="flex-1 divide-y divide-white/10 overflow-y-auto">
            {heldSeats.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center px-6 text-center">
                <div className="text-xs font-semibold uppercase tracking-widest text-[#64748B]">
                  No seats in cart
                </div>
                <div className="mt-1.5 text-[11px] text-[#94A3B8]">
                  Click any stand and choose a seat to preview its 3D pitch view before booking.
                </div>
              </div>
            ) : (
              heldSeats.map((seat) => (
                <div key={seat.id} className="flex items-start justify-between gap-2 p-3.5">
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
                    <div className="mt-0.5 text-[10px] font-medium text-[#CBD5E1]">
                      {seat.tierName}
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
                      className="cursor-pointer text-[10px] text-[#94A3B8]"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-white/10 p-4">
            {heldSeats.length > 0 && (
              <div className="mb-3 space-y-2 border-b border-white/10 pb-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  Pass Holder Details
                </div>
                <input
                  type="text"
                  value={attendeeName}
                  onChange={(e) => {
                    setAttendeeName(e.target.value);
                    try {
                      window.localStorage.setItem('pickmyview:v2:attendee-name', e.target.value);
                    } catch {
                      // Ignore storage restrictions
                    }
                  }}
                  placeholder="Full Name (for Digital Pass)"
                  className="h-8 w-full rounded-[2px] border border-white/15 bg-[#12192A] px-2.5 text-xs text-[#FAF8F5] placeholder-[#64748B] focus:border-[#E2B96F] focus:outline-none"
                />
                <input
                  type="text"
                  value={attendeeContact}
                  onChange={(e) => {
                    setAttendeeContact(e.target.value);
                    try {
                      window.localStorage.setItem(
                        'pickmyview:v2:attendee-contact',
                        e.target.value
                      );
                    } catch {
                      // Ignore storage restrictions
                    }
                  }}
                  placeholder="Email or Mobile (Optional)"
                  className="h-8 w-full rounded-[2px] border border-white/15 bg-[#12192A] px-2.5 text-xs text-[#FAF8F5] placeholder-[#64748B] focus:border-[#E2B96F] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Direct 3D Booking Fee</span>
                <span className="font-mono-num text-[#7EF2B8]">₹0</span>
              </div>
              <div className="flex items-baseline justify-between font-mono-num pt-1">
                <span className="text-xs font-semibold text-[#CBD5E1]">
                  Total Payable ({heldSeats.length})
                </span>
                <span className="text-base font-extrabold text-[#FAF8F5]">
                  {formatINR(heldTotalINR)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={heldSeats.length === 0 || isBusy}
              onClick={() =>
                onConfirmBooking({
                  attendeeName,
                  attendeeContact,
                })
              }
              className="mt-3 w-full cursor-pointer rounded-[2px] bg-[#DC2626] py-3 text-xs font-extrabold uppercase tracking-wider text-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isBusy ? 'Confirming...' : `Confirm Booking · ${formatINR(heldTotalINR)}`}
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="mt-2 w-full cursor-pointer py-1 text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]"
            >
              Reset Match Inventory
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
