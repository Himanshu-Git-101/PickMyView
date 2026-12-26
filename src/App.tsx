import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VENUE_ID,
  getVenueById,
  registerCustomVenue,
  STADIUM_REGISTRY,
} from './data/stadiums/stadiumRegistry';
import {
  DEFAULT_MATCH_ID,
  getDefaultMatchForVenue,
  getEffectiveSeatPrice,
  getMatchById,
  getMatchesForVenue,
} from './data/ipl2027/schedule';
import { getSeatsForVenue } from './data/stadiums/seatGenerator';
import {
  buildSeatStatusMap,
  confirmMatchTicketOrder,
  fetchAllTicketOrders,
  fetchMatchDeltaState,
  holdMatchSeats,
  releaseMatchSeats,
  resetMatchDeltaState,
  type MatchDeltaState,
} from './services/iplBookingService';
import {
  fetchVenueWeather,
  getFallbackVenueWeather,
  type VenueWeatherState,
} from './services/weatherService';
import type {
  BookingConfirmation,
  SeatStatusMap,
} from './services/bookingRepository';
import type {
  CameraStage,
  IplMatchFixture,
  SeatNode,
  StandConfig,
  TicketOrder,
  TierId,
  TimeOfDay,
  VenueConfig,
} from './types/venue';
import { StadiumScene } from './components/StadiumScene';
import { BookingHUD } from './components/BookingHUD';
import { AddStadiumModal } from './components/AddStadiumModal';
import { MyTicketsModal } from './components/MyTicketsModal';
import type { HoveredSectionInfo } from './components/stadium/InstancedSeats';
import {
  HomePage,
  type VenueAvailabilitySummary,
} from './pages/HomePage';

function findContiguousSeatsInRow(
  targetSeat: SeatNode,
  partySize: number,
  allSeats: SeatNode[],
  statuses: SeatStatusMap
): SeatNode[] {
  if (partySize <= 1) return [targetSeat];
  const rowSeats = allSeats
    .filter(
      (s) =>
        s.standId === targetSeat.standId &&
        s.tierId === targetSeat.tierId &&
        s.row === targetSeat.row
    )
    .sort((a, b) => a.seatNumber - b.seatNumber);
  const startIdx = rowSeats.findIndex((s) => s.id === targetSeat.id);
  if (startIdx === -1) return [targetSeat];

  const picked: SeatNode[] = [];
  for (let i = startIdx; i < rowSeats.length && picked.length < partySize; i++) {
    if ((statuses[rowSeats[i].id] ?? 'available') === 'available') {
      picked.push(rowSeats[i]);
    } else if (picked.length > 0) {
      break;
    }
  }
  if (picked.length < partySize) {
    for (let i = startIdx - 1; i >= 0 && picked.length < partySize; i--) {
      if ((statuses[rowSeats[i].id] ?? 'available') === 'available') {
        picked.unshift(rowSeats[i]);
      } else {
        break;
      }
    }
  }
  return picked.length > 0 ? picked : [targetSeat];
}

export default function App() {
  const [activeView, setActiveView] = useState<'home' | 'stadium'>('home');
  const [activeVenueId, setActiveVenueId] = useState<string>(DEFAULT_VENUE_ID);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(DEFAULT_MATCH_ID);
  const [registryVersion, setRegistryVersion] = useState(0);
  const [isAddStadiumOpen, setIsAddStadiumOpen] = useState(false);
  const [isTicketsModalOpen, setIsTicketsModalOpen] = useState(false);
  const [ticketOrders, setTicketOrders] = useState<TicketOrder[]>([]);
  const [partySize, setPartySize] = useState<number>(1);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const hoveredSeatOverlayRef = useRef<HTMLDivElement | null>(null);

  const activeVenue = useMemo(
    () => getVenueById(activeVenueId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeVenueId, registryVersion]
  );

  const venueMatches: IplMatchFixture[] = useMemo(
    () => getMatchesForVenue(activeVenue.venueId),
    [activeVenue.venueId]
  );

  const activeMatch: IplMatchFixture | null = useMemo(() => {
    if (!activeMatchId) return null;
    const found = getMatchById(activeMatchId);
    return found && found.venueId === activeVenue.venueId ? found : venueMatches[0] ?? null;
  }, [activeMatchId, activeVenue.venueId, venueMatches]);

  const effectiveMatchKey = activeMatch?.matchId ?? `custom:${activeVenue.venueId}`;
  const isMarqueeMatch = Boolean(activeMatch?.isMarquee);

  const seats = useMemo(() => getSeatsForVenue(activeVenue), [activeVenue]);
  const seatIds = useMemo(() => seats.map((s) => s.id), [seats]);
  const seatsById = useMemo(() => {
    const map = new Map<string, SeatNode>();
    for (const s of seats) map.set(s.id, s);
    return map;
  }, [seats]);

  const [matchDelta, setMatchDelta] = useState<MatchDeltaState>({
    matchId: effectiveMatchKey,
    bookedSeatIds: [],
    myHeldSeatIds: [],
    otherHeldSeatIds: [],
    holdExpiresAtMs: null,
    engine: 'sparse-local',
  });

  const seatStatuses: SeatStatusMap = useMemo(
    () => buildSeatStatusMap(effectiveMatchKey, seatIds, matchDelta, isMarqueeMatch),
    [effectiveMatchKey, seatIds, matchDelta, isMarqueeMatch]
  );

  const [cameraStage, setCameraStage] = useState<CameraStage>('overview');
  const [focusedStand, setFocusedStand] = useState<StandConfig | null>(null);
  const [selectedSeat, setSelectedSeat] = useState<SeatNode | null>(null);
  const [hoveredSeat, setHoveredSeat] = useState<SeatNode | null>(null);
  const [hoveredSection, setHoveredSection] = useState<HoveredSectionInfo | null>(null);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('night');
  const [venueWeather, setVenueWeather] = useState<VenueWeatherState | null>(() =>
    getFallbackVenueWeather(getVenueById(DEFAULT_VENUE_ID))
  );
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTourActive, setIsTourActive] = useState(false);
  const [tourShotIndex, setTourShotIndex] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [lastConfirmation, setLastConfirmation] =
    useState<BookingConfirmation | null>(null);
  const [sectionTransitionNotice, setSectionTransitionNotice] = useState<string | null>(
    null
  );
  const transitionTimerRef = useRef<number | null>(null);

  const showSectionTransition = useCallback((message: string) => {
    setSectionTransitionNotice(message);
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setSectionTransitionNotice(null);
      transitionTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  // Load confirmed IPL 2027 digital passes from FastAPI SQLite / sparse local fallback
  useEffect(() => {
    let active = true;
    fetchAllTicketOrders().then((orders) => {
      if (active) setTicketOrders(orders);
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync live real-world weather for the active stadium (Open-Meteo, 10-min cache + offline fallback)
  useEffect(() => {
    let active = true;
    setVenueWeather(getFallbackVenueWeather(activeVenue));
    fetchVenueWeather(activeVenue).then((data) => {
      if (active) setVenueWeather(data);
    });
    return () => {
      active = false;
    };
  }, [activeVenue]);

  // Sync per-match seat lock deltas whenever switching matches or stadiums
  useEffect(() => {
    let active = true;
    fetchMatchDeltaState(effectiveMatchKey).then((delta) => {
      if (active) setMatchDelta(delta);
    });
    return () => {
      active = false;
    };
  }, [effectiveMatchKey]);

  // Auto-release expired 8-minute holds
  useEffect(() => {
    if (!matchDelta.holdExpiresAtMs || matchDelta.myHeldSeatIds.length === 0) return;
    const msLeft = Math.max(0, matchDelta.holdExpiresAtMs - Date.now());
    const timer = window.setTimeout(() => {
      releaseMatchSeats(effectiveMatchKey).then((delta) => setMatchDelta(delta));
    }, msLeft + 250);
    return () => window.clearTimeout(timer);
  }, [matchDelta.holdExpiresAtMs, matchDelta.myHeldSeatIds.length, effectiveMatchKey]);

  const confirmedBookingsCount = useMemo(
    () => ticketOrders.reduce((sum, o) => sum + o.seats.length, 0),
    [ticketOrders]
  );

  const venueAvailability: Record<string, VenueAvailabilitySummary> = useMemo(() => {
    const out: Record<string, VenueAvailabilitySummary> = {};
    for (const v of STADIUM_REGISTRY) {
      out[v.venueId] = {
        available: Math.round(v.totalCapacityBenchmark * 0.7),
        total: v.totalCapacityBenchmark,
      };
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryVersion]);

  const heldSeats = useMemo(() => {
    const list: SeatNode[] = [];
    for (const id of matchDelta.myHeldSeatIds) {
      const seat = seatsById.get(id);
      if (seat) list.push(seat);
    }
    return list;
  }, [matchDelta.myHeldSeatIds, seatsById]);

  useEffect(() => {
    if (!isTourActive || activeView !== 'stadium') return;
    const timer = window.setInterval(() => {
      setTourShotIndex((prev) => (prev + 1) % 8);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [isTourActive, activeView]);

  const handleToggleTour = useCallback(() => {
    setIsTourActive((prev) => {
      const next = !prev;
      if (next) {
        setCameraStage('overview');
        setFocusedStand(null);
        setSelectedSeat(null);
      }
      return next;
    });
  }, []);

  const handleSelectTourShot = useCallback((idx: number) => {
    setCameraStage('overview');
    setFocusedStand(null);
    setSelectedSeat(null);
    setTourShotIndex(idx);
    setIsTourActive(true);
  }, []);

  const handleNavigateOverview = useCallback(() => {
    setIsTourActive(false);
    setCameraStage('overview');
    setFocusedStand(null);
    setSelectedSeat(null);
    setHoveredSeat(null);
  }, []);

  const handleNavigateStand = useCallback((stand: StandConfig) => {
    setIsTourActive(false);
    setFocusedStand(stand);
    setSelectedSeat(null);
    setHoveredSeat(null);
    setCameraStage('block');
  }, []);

  const handleSelectSeat = useCallback(
    (seat: SeatNode) => {
      setIsTourActive(false);
      const stand =
        activeVenue.stands.find((st) => st.id === seat.standId) ?? null;
      setFocusedStand(stand);
      setSelectedSeat(seat);
      setHoveredSeat(null);
      setCameraStage('seat');
    },
    [activeVenue.stands]
  );

  const handleSwitchVenue = useCallback((venueId: string) => {
    const nextVenue = getVenueById(venueId);
    const defaultMatch = getDefaultMatchForVenue(nextVenue.venueId);
    setActiveVenueId(nextVenue.venueId);
    setActiveMatchId(defaultMatch?.matchId ?? null);
    setFocusedStand(null);
    setSelectedSeat(null);
    setHoveredSeat(null);
    setLastConfirmation(null);
    setBookingError(null);
    setCameraStage('overview');
    setTourShotIndex(0);
    setTimeOfDay(defaultMatch?.timeOfDay ?? nextVenue.match.defaultTimeOfDay);
  }, []);

  const handleSelectMatch = useCallback((matchId: string) => {
    const match = getMatchById(matchId);
    if (!match) return;
    setActiveMatchId(match.matchId);
    setActiveVenueId(match.venueId);
    setTimeOfDay(match.timeOfDay);
    setLastConfirmation(null);
    setBookingError(null);
    setHoveredSeat(null);
  }, []);

  const handleLaunchMatch = useCallback((matchId: string) => {
    const match = getMatchById(matchId);
    if (!match) return;
    setActiveMatchId(match.matchId);
    setActiveVenueId(match.venueId);
    setTimeOfDay(match.timeOfDay);
    setFocusedStand(null);
    setSelectedSeat(null);
    setHoveredSeat(null);
    setLastConfirmation(null);
    setBookingError(null);
    setCameraStage('overview');
    setActiveView('stadium');
  }, []);

  const handleLaunchVenue = useCallback(
    (
      venueId: string,
      initialStandId?: string,
      initialTierId?: TierId,
      initialRow?: number
    ) => {
      const targetVenue = getVenueById(venueId);
      const defaultMatch = getDefaultMatchForVenue(targetVenue.venueId);
      const targetSeats = getSeatsForVenue(targetVenue);
      setActiveVenueId(targetVenue.venueId);
      setActiveMatchId(defaultMatch?.matchId ?? null);
      setTimeOfDay(defaultMatch?.timeOfDay ?? targetVenue.match.defaultTimeOfDay);
      setLastConfirmation(null);
      setBookingError(null);
      setHoveredSeat(null);

      if (initialStandId) {
        const stand =
          targetVenue.stands.find((st) => st.id === initialStandId) ?? null;
        if (stand && initialTierId) {
          const tierSeats = targetSeats.filter(
            (s) => s.standId === stand.id && s.tierId === initialTierId
          );
          const rowSeats =
            initialRow !== undefined
              ? tierSeats.filter((s) => s.row === initialRow)
              : [];
          const pool = rowSeats.length > 0 ? rowSeats : tierSeats;
          const candidate = pool[Math.floor(pool.length / 2)] ?? null;
          if (candidate) {
            setFocusedStand(stand);
            setSelectedSeat(candidate);
            setCameraStage('seat');
            setActiveView('stadium');
            return;
          }
        }
        if (stand) {
          setFocusedStand(stand);
          setSelectedSeat(null);
          setCameraStage('block');
          setActiveView('stadium');
          return;
        }
      }

      setFocusedStand(null);
      setSelectedSeat(null);
      setCameraStage('overview');
      setActiveView('stadium');
    },
    []
  );

  const handleViewTicketIn3D = useCallback((order: TicketOrder) => {
    const first = order.seats[0];
    const targetVenue = getVenueById(order.venueId);
    const targetSeats = getSeatsForVenue(targetVenue);
    const seat = first ? targetSeats.find((s) => s.id === first.seatId) ?? null : null;
    const stand = first
      ? targetVenue.stands.find((st) => st.id === first.standId) ?? null
      : null;
    const match = getMatchById(order.matchId);

    setActiveVenueId(targetVenue.venueId);
    setActiveMatchId(match?.matchId ?? null);
    setTimeOfDay(match?.timeOfDay ?? targetVenue.match.defaultTimeOfDay);
    setIsTicketsModalOpen(false);
    setIsCartOpen(false);
    setFocusedStand(stand);
    setSelectedSeat(seat);
    setCameraStage(seat ? 'seat' : stand ? 'block' : 'overview');
    setActiveView('stadium');
  }, []);

  const handleReturnHome = useCallback(() => {
    setIsCartOpen(false);
    setHoveredSeat(null);
    setActiveView('home');
  }, []);

  const handleCreateCustomVenue = useCallback((venue: VenueConfig) => {
    registerCustomVenue(venue);
    setRegistryVersion((v) => v + 1);
    setActiveVenueId(venue.venueId);
    setActiveMatchId(null);
    setTimeOfDay(venue.match.defaultTimeOfDay);
    setFocusedStand(null);
    setSelectedSeat(null);
    setHoveredSeat(null);
    setLastConfirmation(null);
    setBookingError(null);
    setCameraStage('overview');
    setIsAddStadiumOpen(false);
    setActiveView('stadium');
  }, []);

  const handleCompareSeat = useCallback(
    (direction: 'prev' | 'next' | 'rowDown' | 'rowUp') => {
      if (!selectedSeat) return;
      const sameStandTier = seats.filter(
        (s) =>
          s.standId === selectedSeat.standId && s.tierId === selectedSeat.tierId
      );

      if (direction === 'prev' || direction === 'next') {
        const sameRow = sameStandTier
          .filter((s) => s.row === selectedSeat.row)
          .sort((a, b) => a.seatNumber - b.seatNumber);
        const idx = sameRow.findIndex((s) => s.id === selectedSeat.id);
        if (idx === -1) return;

        const nextIdx = direction === 'prev' ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < sameRow.length) {
          setSelectedSeat(sameRow[nextIdx]);
          return;
        }

        const orderedStands = [...activeVenue.stands].sort(
          (a, b) => a.centerAngleDeg - b.centerAngleDeg
        );
        const curStandIdx = orderedStands.findIndex(
          (st) => st.id === selectedSeat.standId
        );
        if (curStandIdx === -1 || orderedStands.length < 2) return;

        const step = direction === 'next' ? 1 : -1;
        for (let offset = 1; offset < orderedStands.length; offset++) {
          const candStand =
            orderedStands[
              (curStandIdx + step * offset + orderedStands.length) %
                orderedStands.length
            ];
          const candTierSeats = seats.filter(
            (s) => s.standId === candStand.id && s.tierId === selectedSeat.tierId
          );
          if (candTierSeats.length === 0) continue;

          const uniqueRows = Array.from(new Set(candTierSeats.map((s) => s.row))).sort(
            (a, b) =>
              Math.abs(a - selectedSeat.row) - Math.abs(b - selectedSeat.row)
          );
          const targetRowSeats = candTierSeats
            .filter((s) => s.row === uniqueRows[0])
            .sort((a, b) => a.seatNumber - b.seatNumber);
          const nextSeat =
            direction === 'next'
              ? targetRowSeats[0]
              : targetRowSeats[targetRowSeats.length - 1];
          if (nextSeat) {
            setFocusedStand(candStand);
            setSelectedSeat(nextSeat);
            showSectionTransition(
              `Now in ${candStand.shortName} · ${nextSeat.tierName}`
            );
            return;
          }
        }
        return;
      }

      const currentRowSeats = sameStandTier.filter(
        (s) => s.row === selectedSeat.row
      );
      const ratio =
        currentRowSeats.length > 1
          ? (selectedSeat.seatNumber - 1) / (currentRowSeats.length - 1)
          : 0.5;

      const targetRow =
        direction === 'rowUp' ? selectedSeat.row + 1 : selectedSeat.row - 1;
      const targetRowSeats = sameStandTier
        .filter((s) => s.row === targetRow)
        .sort((a, b) => a.seatNumber - b.seatNumber);
      if (targetRowSeats.length > 0) {
        const targetIdx = Math.round(ratio * (targetRowSeats.length - 1));
        if (targetRowSeats[targetIdx]) {
          setSelectedSeat(targetRowSeats[targetIdx]);
        }
        return;
      }

      const tierOrder: TierId[] = ['lower', 'club', 'upper'];
      const curTierIdx = tierOrder.indexOf(selectedSeat.tierId);
      const tierStep = direction === 'rowUp' ? 1 : -1;
      for (
        let ti = curTierIdx + tierStep;
        ti >= 0 && ti < tierOrder.length;
        ti += tierStep
      ) {
        const nextTierId = tierOrder[ti];
        const nextTierSeats = seats.filter(
          (s) => s.standId === selectedSeat.standId && s.tierId === nextTierId
        );
        if (nextTierSeats.length === 0) continue;
        const rowsInTier = Array.from(new Set(nextTierSeats.map((s) => s.row))).sort(
          (a, b) => a - b
        );
        const edgeRow =
          direction === 'rowUp'
            ? rowsInTier[0]
            : rowsInTier[rowsInTier.length - 1];
        const edgeRowSeats = nextTierSeats
          .filter((s) => s.row === edgeRow)
          .sort((a, b) => a.seatNumber - b.seatNumber);
        const targetIdx = Math.round(ratio * (edgeRowSeats.length - 1));
        const nextSeat = edgeRowSeats[targetIdx] ?? edgeRowSeats[0];
        if (nextSeat) {
          setSelectedSeat(nextSeat);
          showSectionTransition(
            `Moved to ${nextSeat.tierName} · Row ${nextSeat.row}`
          );
          return;
        }
      }
    },
    [selectedSeat, seats, activeVenue.stands, showSectionTransition]
  );

  useEffect(() => {
    if (activeView !== 'stadium') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (cameraStage === 'seat') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleCompareSeat('prev');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleCompareSeat('next');
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleCompareSeat('rowUp');
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleCompareSeat('rowDown');
        } else if (e.key === 'Escape' && focusedStand) {
          handleNavigateStand(focusedStand);
        }
      } else if (cameraStage === 'block' && e.key === 'Escape') {
        handleNavigateOverview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    cameraStage,
    focusedStand,
    handleCompareSeat,
    handleNavigateOverview,
    handleNavigateStand,
  ]);

  const handleHoldSeat = useCallback(
    async (seatId: string) => {
      const target = seatsById.get(seatId);
      const groupSeats = target
        ? findContiguousSeatsInRow(target, partySize, seats, seatStatuses)
        : [];
      const idsToHold = groupSeats.length > 0 ? groupSeats.map((s) => s.id) : [seatId];

      setIsBusy(true);
      setBookingError(null);
      try {
        const res = await holdMatchSeats(effectiveMatchKey, idsToHold);
        setMatchDelta(res.delta);
        if (res.error) setBookingError(res.error);
        setLastConfirmation(null);
      } finally {
        setIsBusy(false);
      }
    },
    [effectiveMatchKey, partySize, seats, seatsById, seatStatuses]
  );

  const handleReleaseSeat = useCallback(
    async (seatId: string) => {
      setIsBusy(true);
      try {
        const delta = await releaseMatchSeats(effectiveMatchKey, [seatId]);
        setMatchDelta(delta);
      } finally {
        setIsBusy(false);
      }
    },
    [effectiveMatchKey]
  );

  const handleConfirmBooking = useCallback(
    async (attendee?: { attendeeName?: string; attendeeContact?: string }) => {
      if (heldSeats.length === 0) return;
      setIsBusy(true);
      setBookingError(null);
      try {
        const seatItems = heldSeats.map((s) => ({
          seatId: s.id,
          standId: s.standId,
          standName: s.standName,
          tierName: s.tierName,
          blockCode: s.blockCode,
          row: s.row,
          seatNumber: s.seatNumber,
          priceINR: getEffectiveSeatPrice(s.basePriceINR, activeMatch),
        }));
        const totalINR = seatItems.reduce((sum, s) => sum + s.priceINR, 0);
        const { delta, order } = await confirmMatchTicketOrder({
          matchId: effectiveMatchKey,
          matchNumber: activeMatch?.matchNumber ?? 1,
          matchTitle: activeMatch?.title ?? activeVenue.match.title,
          dateTimeLabel: activeMatch?.dateTimeLabel ?? activeVenue.match.dateTimeLabel,
          venueId: activeVenue.venueId,
          venueName: activeVenue.name,
          city: activeVenue.city,
          seats: seatItems,
          totalINR,
          attendeeName: attendee?.attendeeName?.trim() || undefined,
          attendeeContact: attendee?.attendeeContact?.trim() || undefined,
        });
        setMatchDelta(delta);
        setTicketOrders((prev) => [
          order,
          ...prev.filter((o) => o.bookingReference !== order.bookingReference),
        ]);
        setLastConfirmation({
          bookingReference: order.bookingReference,
          seatIds: seatItems.map((s) => s.seatId),
          confirmedAtIso: order.confirmedAtIso,
        });
      } finally {
        setIsBusy(false);
      }
    },
    [activeMatch, activeVenue, effectiveMatchKey, heldSeats]
  );

  const handleResetDemo = useCallback(async () => {
    setIsBusy(true);
    try {
      const delta = await resetMatchDeltaState(effectiveMatchKey);
      setMatchDelta(delta);
      setTicketOrders((prev) => prev.filter((o) => o.matchId !== effectiveMatchKey));
      setLastConfirmation(null);
    } finally {
      setIsBusy(false);
    }
  }, [effectiveMatchKey]);

  if (activeView === 'home') {
    return (
      <>
        <HomePage
          venueAvailability={venueAvailability}
          confirmedBookingsCount={confirmedBookingsCount}
          ticketOrders={ticketOrders}
          registryVersion={registryVersion}
          onLaunchMatch={handleLaunchMatch}
          onLaunchVenue={handleLaunchVenue}
          onOpenMyTickets={() => setIsTicketsModalOpen(true)}
          onOpenAddStadium={() => setIsAddStadiumOpen(true)}
        />
        {isTicketsModalOpen && (
          <MyTicketsModal
            orders={ticketOrders}
            onClose={() => setIsTicketsModalOpen(false)}
            onViewSeatIn3D={handleViewTicketIn3D}
            onBrowseMatches={() => setIsTicketsModalOpen(false)}
          />
        )}
        {isAddStadiumOpen && (
          <AddStadiumModal
            existingVenues={STADIUM_REGISTRY}
            onClose={() => setIsAddStadiumOpen(false)}
            onCreateVenue={handleCreateCustomVenue}
          />
        )}
      </>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#091122]">
      <StadiumScene
        venue={activeVenue}
        seats={seats}
        seatStatuses={seatStatuses}
        selectedSeat={selectedSeat}
        hoveredSeat={hoveredSeat}
        hoveredSection={hoveredSection}
        focusedStand={focusedStand}
        cameraStage={cameraStage}
        timeOfDay={timeOfDay}
        weather={venueWeather}
        isTourActive={isTourActive}
        tourShotIndex={tourShotIndex}
        activeMatch={activeMatch}
        hoveredSeatOverlayRef={hoveredSeatOverlayRef}
        onHoverSeat={setHoveredSeat}
        onHoverSection={setHoveredSection}
        onSelectSeat={handleSelectSeat}
        onSelectStand={handleNavigateStand}
      />

      <BookingHUD
        venue={activeVenue}
        seats={seats}
        cameraStage={cameraStage}
        timeOfDay={timeOfDay}
        weather={venueWeather}
        focusedStand={focusedStand}
        selectedSeat={selectedSeat}
        hoveredSeat={hoveredSeat}
        hoveredSection={hoveredSection}
        seatStatuses={seatStatuses}
        heldSeats={heldSeats}
        isCartOpen={isCartOpen}
        isBusy={isBusy}
        lastConfirmation={lastConfirmation}
        isTourActive={isTourActive}
        tourShotIndex={tourShotIndex}
        onToggleTour={handleToggleTour}
        onSelectTourShot={handleSelectTourShot}
        onSwitchVenue={handleSwitchVenue}
        onToggleTimeOfDay={() =>
          setTimeOfDay((prev) => (prev === 'night' ? 'day' : 'night'))
        }
        onReturnHome={handleReturnHome}
        onOpenAddStadium={() => setIsAddStadiumOpen(true)}
        hoveredSeatOverlayRef={hoveredSeatOverlayRef}
        sectionTransitionNotice={sectionTransitionNotice}
        activeMatch={activeMatch}
        venueMatches={venueMatches}
        onSelectMatch={handleSelectMatch}
        partySize={partySize}
        onChangePartySize={setPartySize}
        holdExpiresAtMs={matchDelta.holdExpiresAtMs}
        bookingEngine={matchDelta.engine}
        bookingError={bookingError}
        onClearBookingError={() => setBookingError(null)}
        onOpenMyTickets={() => setIsTicketsModalOpen(true)}
        onNavigateOverview={handleNavigateOverview}
        onNavigateStand={handleNavigateStand}
        onSelectSeat={handleSelectSeat}
        onCompareSeat={handleCompareSeat}
        onHoldSeat={handleHoldSeat}
        onReleaseSeat={handleReleaseSeat}
        onConfirmBooking={handleConfirmBooking}
        onToggleCart={setIsCartOpen}
        onClearConfirmation={() => setLastConfirmation(null)}
        onResetDemo={handleResetDemo}
      />

      {isTicketsModalOpen && (
        <MyTicketsModal
          orders={ticketOrders}
          onClose={() => setIsTicketsModalOpen(false)}
          onViewSeatIn3D={handleViewTicketIn3D}
          onBrowseMatches={() => {
            setIsTicketsModalOpen(false);
            setActiveView('home');
          }}
        />
      )}

      {isAddStadiumOpen && (
        <AddStadiumModal
          existingVenues={STADIUM_REGISTRY}
          onClose={() => setIsAddStadiumOpen(false)}
          onCreateVenue={handleCreateCustomVenue}
        />
      )}
    </main>
  );
}
