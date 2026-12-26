import { useEffect, useMemo, useRef, useState } from 'react';
import { STADIUM_REGISTRY } from '../data/stadiums/stadiumRegistry';
import { IPL_2027_SCHEDULE, getMatchesForVenue } from '../data/ipl2027/schedule';
import { IPL_2027_TEAMS, IPL_2027_TEAM_LIST } from '../data/ipl2027/teams';
import type {
  IplMatchFixture,
  IplTeamCode,
  TierId,
  TicketOrder,
  VenueConfig,
} from '../types/venue';

export interface VenueAvailabilitySummary {
  available: number;
  total: number;
}

export interface HomePageProps {
  venueAvailability: Record<string, VenueAvailabilitySummary>;
  confirmedBookingsCount: number;
  ticketOrders: TicketOrder[];
  registryVersion?: number;
  onLaunchMatch: (matchId: string) => void;
  onLaunchVenue: (
    venueId: string,
    initialStandId?: string,
    initialTierId?: TierId,
    initialRow?: number
  ) => void;
  onOpenMyTickets: () => void;
  onOpenAddStadium?: () => void;
}

type BrowseTab = 'matches' | 'stadiums';
type StageFilter = 'all' | 'day' | 'night' | 'playoffs';

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function getBaseMinPrice(venue?: VenueConfig): number {
  if (!venue) return 1000;
  return Math.min(...venue.tiers.map((t) => t.basePriceINR));
}

function BrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="13" height="13" stroke="#111318" strokeWidth="2" />
      <rect x="9" y="9" width="13" height="13" stroke="#DC2626" strokeWidth="2" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#5E6472]"
    >
      <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.6" />
      <line x1="13.6" y1="13.6" x2="18" y2="18" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function parseMatchDateTime(dateTimeLabel: string, timeOfDay: 'day' | 'night') {
  const parts = dateTimeLabel.split('·').map((p) => p.trim());
  const datePart = parts[0] ?? dateTimeLabel;
  const timePart = parts[1] ?? (timeOfDay === 'day' ? '3:30 PM IST' : '7:30 PM IST');
  const dateMatch = datePart.match(/^([A-Za-z]+,\s*\d+\s+[A-Za-z]+)\s*(\d{4})?$/);
  return {
    dateShort: dateMatch ? dateMatch[1] : datePart,
    dateUpper: (dateMatch ? dateMatch[1] : datePart).toUpperCase(),
    timeUpper: timePart.toUpperCase(),
    timeClean: timePart,
  };
}

/**
 * Full-Size Wide Featured Match Poster (NO separate white side info card).
 * Both IPL 2027 captains stand tall on the left & right flanks in official team colors,
 * while the crisp match title, date, time, venue, starting price, and Book Seats CTA
 * sit directly in the center column of the poster itself.
 */
function FeaturedMatchPosterCard({
  match,
  venue,
  onSelectMatch,
}: {
  match: IplMatchFixture;
  venue: VenueConfig;
  onSelectMatch: () => void;
}) {
  const home = IPL_2027_TEAMS[match.homeTeam];
  const away = IPL_2027_TEAMS[match.awayTeam];
  const dt = parseMatchDateTime(match.dateTimeLabel, match.timeOfDay);
  const minPrice = Math.round((getBaseMinPrice(venue) * match.priceMultiplier) / 100) * 100;
  const numStr = String(match.matchNumber).padStart(2, '0');
  const stageTag =
    match.stage === 'league'
      ? `IPL 2027 · MATCH ${numStr}`
      : match.stageLabel.toUpperCase();

  return (
    <article
      onClick={onSelectMatch}
      className="relative h-[300px] w-[86vw] max-w-[780px] shrink-0 cursor-pointer overflow-hidden rounded-[2px] border border-[#E2E5EC] select-none sm:h-[344px]"
      style={{ backgroundColor: away.bannerBgHex }}
    >
      {/* Flat Solid Geometric Team-Color Split (Zero Gradients) */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polygon points="0,0 53,0 47,100 0,100" fill={home.bannerBgHex} />
        <polygon points="0,0 24,0 12,100 0,100" fill="#FFFFFF" fillOpacity="0.05" />
        <polygon points="76,0 100,0 100,100 84,100" fill="#FFFFFF" fillOpacity="0.05" />
        {/* Center solid dark editorial stage between the two captains for crystal-clear legibility */}
        <polygon points="28,0 72,0 69,100 31,100" fill="#0D1320" fillOpacity="0.78" />
        <line x1="28" y1="0" x2="31" y2="100" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="0.3" />
        <line x1="72" y1="0" x2="69" y2="100" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="0.3" />
      </svg>

      {/* Subtle Watermark Official Logos Behind Captains */}
      <img
        src={home.logoUrl}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none absolute -left-6 top-1/2 h-52 w-52 -translate-y-1/2 object-contain opacity-15"
      />
      <img
        src={away.logoUrl}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none absolute -right-6 top-1/2 h-52 w-52 -translate-y-1/2 object-contain opacity-15"
      />

      {/* Top Corner Official Team Crests */}
      <img
        src={home.logoUrl}
        alt={`${home.name} logo`}
        decoding="async"
        className="pointer-events-none absolute left-3.5 top-3.5 z-20 h-10 w-10 object-contain sm:h-12 sm:w-12"
      />
      <img
        src={away.logoUrl}
        alt={`${away.name} logo`}
        decoding="async"
        className="pointer-events-none absolute right-3.5 top-3.5 z-20 h-10 w-10 object-contain sm:h-12 sm:w-12"
      />

      {/* Standing Left & Right Captain Cutouts */}
      <img
        src={home.captainUrl}
        alt={`${home.captainName} in ${home.name} jersey`}
        decoding="async"
        className="pointer-events-none absolute bottom-0 left-0 z-10 h-[93%] w-[33%] object-contain object-bottom"
      />
      <img
        src={away.captainUrl}
        alt={`${away.captainName} in ${away.name} jersey`}
        decoding="async"
        className="pointer-events-none absolute bottom-0 right-0 z-10 h-[93%] w-[33%] object-contain object-bottom"
      />

      {/* Center Match Details Integrated Directly Onto the Poster */}
      <div className="relative z-20 mx-auto flex h-full w-[54%] max-w-[360px] flex-col items-center justify-between px-2 py-5 text-center sm:py-6">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#FDE68A] sm:text-[11px]">
            {stageTag}
          </div>
          <h2 className="mt-1.5 text-2xl font-black tracking-tight text-[#FFFFFF] sm:text-4xl">
            {home.code} <span className="font-bold text-[#FDE68A]">VS</span> {away.code}
          </h2>
          <p className="mt-1 truncate text-[11px] font-semibold text-[#E2E8F0] sm:text-xs">
            {home.shortName} vs {away.shortName}
          </p>
        </div>

        <div className="w-full border-y border-white/20 py-2.5 sm:py-3">
          <div className="text-xs font-black tracking-wide text-[#FFFFFF] sm:text-sm">
            {dt.dateUpper} &middot; <span className="text-[#FDE68A]">{dt.timeUpper}</span>
          </div>
          <div className="mt-1 truncate text-[11px] font-semibold text-[#CBD5E1] sm:text-xs">
            {venue.name}, {venue.city}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="font-mono-num text-xs font-extrabold text-[#FFFFFF] sm:text-sm">
            From {formatINR(minPrice)}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMatch();
            }}
            className="cursor-pointer rounded-[2px] bg-[#DC2626] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#FFFFFF] sm:px-5 sm:text-xs"
          >
            Book Seats
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * 100% Clean, Zero-Text Card Banner for the Regular Schedule Cards Below:
 * Captains + Official Logos + VS mark only (match text stays plainly below the banner).
 */
function MatchPosterBanner({ match }: { match: IplMatchFixture }) {
  const home = IPL_2027_TEAMS[match.homeTeam];
  const away = IPL_2027_TEAMS[match.awayTeam];

  return (
    <div
      className="relative h-44 w-full overflow-hidden select-none"
      style={{ backgroundColor: away.bannerBgHex }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polygon points="0,0 55,0 45,100 0,100" fill={home.bannerBgHex} />
        <polygon points="0,0 30,0 15,100 0,100" fill="#FFFFFF" fillOpacity="0.06" />
        <polygon points="68,0 100,0 100,100 56,100" fill="#FFFFFF" fillOpacity="0.06" />
        <line x1="55" y1="0" x2="45" y2="100" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="0.5" />
      </svg>

      <img
        src={home.logoUrl}
        alt={`${home.name} logo`}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute left-3 top-3 z-20 h-8 w-8 object-contain"
      />
      <img
        src={away.logoUrl}
        alt={`${away.name} logo`}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute right-3 top-3 z-20 h-8 w-8 object-contain"
      />

      <img
        src={home.captainUrl}
        alt={`${home.captainName}`}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute bottom-0 left-[3%] z-10 h-[92%] w-[43%] object-contain object-bottom"
      />
      <img
        src={away.captainUrl}
        alt={`${away.captainName}`}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute bottom-0 right-[3%] z-10 h-[92%] w-[43%] object-contain object-bottom"
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 text-xl font-black italic tracking-tighter text-[#FFFFFF]/95"
      >
        VS
      </span>
    </div>
  );
}

/**
 * Plain, Minimal Schedule Match Card (Zero Clutter, Zero Unnecessary Trivia).
 */
function MatchCard({
  match,
  venue,
  onSelect,
}: {
  match: IplMatchFixture;
  venue: VenueConfig;
  onSelect: () => void;
}) {
  const dt = parseMatchDateTime(match.dateTimeLabel, match.timeOfDay);
  const minPrice = Math.round((getBaseMinPrice(venue) * match.priceMultiplier) / 100) * 100;

  return (
    <article className="flex flex-col overflow-hidden rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]">
      <MatchPosterBanner match={match} />
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="text-base font-extrabold tracking-tight text-[#111318]">
            {match.title}
          </h3>
          <p className="mt-1 text-xs font-semibold text-[#111318]">
            {dt.dateShort} &middot; <span className="text-[#DC2626]">{dt.timeClean}</span>
          </p>
          <p className="mt-0.5 truncate text-xs text-[#5E6472]">
            {venue.name}, {venue.city}
          </p>
        </div>

        <div className="mt-3.5 flex items-center justify-between border-t border-[#E2E5EC] pt-3">
          <span className="font-mono-num text-sm font-extrabold text-[#111318]">
            From {formatINR(minPrice)}
          </span>
          <button
            type="button"
            onClick={onSelect}
            className="cursor-pointer rounded-[2px] bg-[#DC2626] px-4 py-2 text-xs font-bold text-[#FFFFFF]"
          >
            Select Seats
          </button>
        </div>
      </div>
    </article>
  );
}

function MatchCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]">
      <div className="h-44 w-full bg-[#E2E5EC]" />
      <div className="space-y-2.5 p-4">
        <div className="h-4 w-2/3 bg-[#E2E5EC]" />
        <div className="h-3 w-1/2 bg-[#E2E5EC]" />
        <div className="h-3 w-3/5 bg-[#E2E5EC]" />
        <div className="mt-3 flex items-center justify-between border-t border-[#E2E5EC] pt-3">
          <div className="h-4 w-20 bg-[#E2E5EC]" />
          <div className="h-8 w-24 bg-[#E2E5EC]" />
        </div>
      </div>
    </div>
  );
}

function StadiumDirectoryCard({
  venue,
  onSelect,
}: {
  venue: VenueConfig;
  onSelect: () => void;
}) {
  const matchesCount = getMatchesForVenue(venue.venueId).length;
  const minPrice = getBaseMinPrice(venue);

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]">
      <div>
        <div className="h-44 w-full overflow-hidden border-b border-[#E2E5EC] bg-[#1E2430]">
          <img
            src={`/stadium-covers/${venue.referenceSlug}.jpg`}
            alt={`${venue.name}, ${venue.city}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="p-4">
          <h3 className="text-base font-extrabold tracking-tight text-[#111318]">
            {venue.name}
          </h3>
          <p className="mt-1 text-xs text-[#5E6472]">
            {venue.city} &middot;{' '}
            {matchesCount > 0 ? `${matchesCount} IPL 2027 Matches` : '3D Stadium View'}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[#E2E5EC] px-4 py-3">
        <span className="font-mono-num text-sm font-extrabold text-[#111318]">
          From {formatINR(minPrice)}
        </span>
        <button
          type="button"
          onClick={onSelect}
          className="cursor-pointer rounded-[2px] bg-[#DC2626] px-4 py-2 text-xs font-bold text-[#FFFFFF]"
        >
          Open 3D Stadium
        </button>
      </div>
    </article>
  );
}

/**
 * 60/120 FPS Zero-Re-Render GPU Gliding Featured Poster Track:
 * Continuously glides full-poster Featured Match cards horizontally without any
 * timer countdown bar or React state tick. Pauses smoothly on hover/drag and supports Prev/Next glide.
 */
function FeaturedGlidingRibbon({
  matches,
  venueById,
  onLaunchMatch,
}: {
  matches: IplMatchFixture[];
  venueById: Map<string, VenueConfig>;
  onLaunchMatch: (matchId: string) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const offsetPxRef = useRef(0);
  const velocityRef = useRef(38);
  const impulsePxRef = useRef(0);
  const pausedRef = useRef(false);
  const dragLastXRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);

  const loopMatches = useMemo(
    () => (matches.length > 1 ? [...matches, ...matches, ...matches] : matches),
    [matches]
  );

  useEffect(() => {
    offsetPxRef.current = 0;
    impulsePxRef.current = 0;
  }, [matches]);

  useEffect(() => {
    if (matches.length <= 1) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const track = trackRef.current;
      if (track) {
        const singleSetWidth = track.scrollWidth / 3;
        if (singleSetWidth > 40) {
          const targetVel = pausedRef.current ? 0 : 48;
          velocityRef.current += (targetVel - velocityRef.current) * Math.min(1, dt * 6.5);

          let impulseDelta = 0;
          if (Math.abs(impulsePxRef.current) > 0.4) {
            impulseDelta = impulsePxRef.current * Math.min(1, dt * 8.5);
            impulsePxRef.current -= impulseDelta;
          } else {
            impulsePxRef.current = 0;
          }

          let nextOffset = offsetPxRef.current + velocityRef.current * dt + impulseDelta;
          nextOffset = ((nextOffset % singleSetWidth) + singleSetWidth) % singleSetWidth;
          offsetPxRef.current = nextOffset;
          track.style.transform = `translate3d(-${nextOffset.toFixed(2)}px, 0, 0)`;
        }
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [matches]);

  const nudgeByCard = (dir: -1 | 1) => {
    const track = trackRef.current;
    const firstCard = track?.firstElementChild as HTMLElement | null;
    const stepW = (firstCard?.offsetWidth ?? 680) + 20;
    impulsePxRef.current += dir * stepW;
  };

  return (
    <section
      aria-label="Featured IPL 2027 matches"
      className="w-full"
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
        dragLastXRef.current = null;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
    >
      <div className="mb-3 flex w-full items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
        <h1 className="text-lg font-black tracking-tight text-[#111318] sm:text-xl">
          Featured Matches
        </h1>

        {matches.length > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Glide previous featured match"
              onClick={() => nudgeByCard(-1)}
              className="cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 py-1 text-xs font-bold text-[#111318]"
            >
              &larr;
            </button>
            <button
              type="button"
              aria-label="Glide next featured match"
              onClick={() => nudgeByCard(1)}
              className="cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 py-1 text-xs font-bold text-[#111318]"
            >
              &rarr;
            </button>
          </div>
        )}
      </div>

      <div
        className="w-full overflow-hidden touch-pan-y"
        onPointerDown={(e) => {
          dragLastXRef.current = e.clientX;
          dragMovedRef.current = false;
          pausedRef.current = true;
        }}
        onPointerMove={(e) => {
          if (dragLastXRef.current === null) return;
          const dx = e.clientX - dragLastXRef.current;
          if (Math.abs(dx) > 4) dragMovedRef.current = true;
          dragLastXRef.current = e.clientX;
          offsetPxRef.current -= dx;
        }}
        onPointerUp={() => {
          dragLastXRef.current = null;
          pausedRef.current = false;
        }}
      >
        <div
          ref={trackRef}
          className="flex w-max gap-5 pr-5"
          style={{
            willChange: 'transform',
            backfaceVisibility: 'hidden',
          }}
        >
          {loopMatches.map((m, idx) => {
            const v = venueById.get(m.venueId) ?? STADIUM_REGISTRY[0];
            return (
              <FeaturedMatchPosterCard
                key={`${m.matchId}-${idx}`}
                match={m}
                venue={v}
                onSelectMatch={() => {
                  if (!dragMovedRef.current) onLaunchMatch(m.matchId);
                }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HomePage({
  confirmedBookingsCount,
  registryVersion = 0,
  onLaunchMatch,
  onLaunchVenue,
  onOpenMyTickets,
  onOpenAddStadium,
}: HomePageProps) {
  const [browseTab, setBrowseTab] = useState<BrowseTab>('matches');
  const [selectedCity, setSelectedCity] = useState<string>('All Cities');
  const [selectedTeam, setSelectedTeam] = useState<IplTeamCode | 'ALL'>('ALL');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(12);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const venueById = useMemo(() => {
    const map = new Map<string, VenueConfig>();
    for (const v of STADIUM_REGISTRY) map.set(v.venueId, v);
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryVersion]);

  const carouselMatches = useMemo(() => {
    if (selectedTeam !== 'ALL') {
      return IPL_2027_SCHEDULE.filter(
        (m) => m.homeTeam === selectedTeam || m.awayTeam === selectedTeam
      ).slice(0, 6);
    }
    const findMatch = (predicate: (m: IplMatchFixture) => boolean) =>
      IPL_2027_SCHEDULE.find(predicate);
    const picked = [
      findMatch((m) => m.homeTeam === 'MI' && m.awayTeam === 'CSK'),
      findMatch((m) => m.homeTeam === 'GT' && m.awayTeam === 'MI'),
      findMatch((m) => m.homeTeam === 'CSK' && m.awayTeam === 'RCB'),
      findMatch((m) => m.homeTeam === 'RCB' && m.awayTeam === 'KKR'),
      findMatch((m) => m.homeTeam === 'SRH' && m.awayTeam === 'RCB'),
      findMatch((m) => m.venueId === 'hpca-stadium-dharamsala'),
    ].filter((m): m is IplMatchFixture => Boolean(m));
    return picked.length > 0 ? picked : IPL_2027_SCHEDULE.slice(0, 6);
  }, [selectedTeam]);

  const cityOptions = useMemo(() => {
    const list: string[] = ['All Cities'];
    for (const v of STADIUM_REGISTRY) {
      if (v.city && !list.includes(v.city)) list.push(v.city);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryVersion]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return IPL_2027_SCHEDULE.filter((match) => {
      const venue = venueById.get(match.venueId);
      if (!venue) return false;
      if (selectedCity !== 'All Cities' && venue.city !== selectedCity) return false;
      if (
        selectedTeam !== 'ALL' &&
        match.homeTeam !== selectedTeam &&
        match.awayTeam !== selectedTeam
      ) {
        return false;
      }
      if (stageFilter === 'day' && match.timeOfDay !== 'day') return false;
      if (stageFilter === 'night' && match.timeOfDay !== 'night') return false;
      if (stageFilter === 'playoffs' && match.stage === 'league') return false;
      if (!q) return true;
      const hay = [
        match.title,
        match.shortTitle,
        match.stageLabel,
        venue.name,
        venue.city,
        IPL_2027_TEAMS[match.homeTeam].name,
        IPL_2027_TEAMS[match.awayTeam].name,
        IPL_2027_TEAMS[match.homeTeam].captainName,
        IPL_2027_TEAMS[match.awayTeam].captainName,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [venueById, selectedCity, selectedTeam, stageFilter, searchQuery]);

  const filteredVenues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return STADIUM_REGISTRY.filter((venue) => {
      if (selectedCity !== 'All Cities' && venue.city !== selectedCity) return false;
      if (selectedTeam !== 'ALL') {
        const team = IPL_2027_TEAMS[selectedTeam];
        if (venue.venueId !== team.primaryVenueId && venue.venueId !== team.secondaryVenueId) {
          return false;
        }
      }
      if (!q) return true;
      return `${venue.name} ${venue.city} ${venue.location}`.toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCity, selectedTeam, searchQuery, registryVersion]);

  const visibleMatches = filteredMatches.slice(0, visibleCount);
  const remainingMatches = Math.max(0, filteredMatches.length - visibleMatches.length);

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-[#F5F6F8] text-[#111318]">
      {/* Full-Width Top Booking Header Bar (Zero Side Blank Borders) */}
      <header className="w-full border-b border-[#E2E5EC] bg-[#FFFFFF]">
        <div className="flex w-full flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8 lg:px-10">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-base font-extrabold tracking-tight text-[#111318]">
              PickMyView
            </span>
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-center gap-2.5 sm:max-w-lg">
            <label htmlFor="city-filter" className="sr-only">
              Select city
            </label>
            <select
              id="city-filter"
              value={selectedCity}
              onChange={(e) => {
                setSelectedCity(e.target.value);
                setVisibleCount(12);
              }}
              className="h-9 cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 text-xs font-medium text-[#111318] focus:border-[#111318] focus:outline-none"
            >
              {cityOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>

            <div className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 focus-within:border-[#111318]">
              <SearchIcon />
              <label htmlFor="match-search" className="sr-only">
                Search teams or stadiums
              </label>
              <input
                id="match-search"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(12);
                }}
                placeholder="Search teams or stadiums..."
                className="w-full bg-transparent text-xs text-[#111318] placeholder-[#5E6472] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenAddStadium && (
              <button
                type="button"
                onClick={onOpenAddStadium}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#111318]"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <line x1="6" y1="1.5" x2="6" y2="10.5" stroke="#111318" strokeWidth="1.6" />
                  <line x1="1.5" y1="6" x2="10.5" y2="6" stroke="#111318" strokeWidth="1.6" />
                </svg>
                <span>Add Stadium</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenMyTickets}
              className="flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#111318]"
            >
              <span>My Tickets</span>
              <span className="font-mono-num text-[11px] font-black text-[#DC2626]">
                {confirmedBookingsCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="w-full flex-1 py-6">
        {/* Full-Bleed Edge-to-Edge Continuous Smooth Gliding Featured Matches */}
        <FeaturedGlidingRibbon
          matches={carouselMatches}
          venueById={venueById}
          onLaunchMatch={onLaunchMatch}
        />

        {/* Full-Width Filter Tabs, Team Filter Strip & Schedule Grid */}
        <div className="w-full px-5 sm:px-8 lg:px-10">
        <section className="mt-8 space-y-3.5" aria-label="Match filters">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E5EC]">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setBrowseTab('matches')}
                className={`cursor-pointer border-b-2 pb-2.5 text-sm font-extrabold tracking-tight ${
                  browseTab === 'matches'
                    ? 'border-[#DC2626] text-[#111318]'
                    : 'border-transparent text-[#5E6472]'
                }`}
              >
                Matches ({IPL_2027_SCHEDULE.length})
              </button>
              <button
                type="button"
                onClick={() => setBrowseTab('stadiums')}
                className={`cursor-pointer border-b-2 pb-2.5 text-sm font-extrabold tracking-tight ${
                  browseTab === 'stadiums'
                    ? 'border-[#DC2626] text-[#111318]'
                    : 'border-transparent text-[#5E6472]'
                }`}
              >
                Stadiums ({STADIUM_REGISTRY.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 pb-2.5">
              {browseTab === 'matches' &&
                (
                  [
                    ['all', 'All'],
                    ['day', '3:30 PM'],
                    ['night', '7:30 PM'],
                    ['playoffs', 'Playoffs'],
                  ] as [StageFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStageFilter(key);
                      setVisibleCount(12);
                    }}
                    className={`cursor-pointer border-b-2 pb-0.5 text-xs ${
                      stageFilter === key
                        ? 'border-[#111318] font-extrabold text-[#111318]'
                        : 'border-transparent font-semibold text-[#5E6472]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setPreviewLoading((p) => !p)}
                className="cursor-pointer text-xs font-semibold text-[#5E6472]"
              >
                {previewLoading ? 'Show Cards' : 'Skeleton'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => {
                setSelectedTeam('ALL');
                setVisibleCount(12);
              }}
              className={`cursor-pointer border-b-2 pb-1 text-xs ${
                selectedTeam === 'ALL'
                  ? 'border-[#DC2626] font-extrabold text-[#DC2626]'
                  : 'border-transparent font-semibold text-[#5E6472]'
              }`}
            >
              All Teams
            </button>
            {IPL_2027_TEAM_LIST.map((team) => (
              <button
                key={team.code}
                type="button"
                onClick={() => {
                  setSelectedTeam(team.code);
                  setVisibleCount(12);
                }}
                className={`flex cursor-pointer items-center gap-1.5 border-b-2 pb-1 text-xs ${
                  selectedTeam === team.code
                    ? 'border-[#DC2626] font-extrabold text-[#111318]'
                    : 'border-transparent font-semibold text-[#5E6472]'
                }`}
              >
                <img
                  src={team.logoUrl}
                  alt={`${team.code} logo`}
                  className="h-4 w-4 shrink-0 object-contain"
                />
                <span>{team.code}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Full-Width Responsive Upcoming Matches / Stadiums Grid */}
        <section className="mt-6" aria-label="Upcoming matches">
          {previewLoading ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <MatchCardSkeleton key={i} />
              ))}
            </div>
          ) : browseTab === 'matches' ? (
            filteredMatches.length === 0 ? (
              <div className="border-y border-[#E2E5EC] py-10 text-center">
                <p className="text-sm font-bold text-[#111318]">
                  No matches found for your current filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCity('All Cities');
                    setSelectedTeam('ALL');
                    setStageFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-3 cursor-pointer text-xs font-bold uppercase tracking-wide text-[#DC2626]"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {visibleMatches.map((match) => {
                    const venue = venueById.get(match.venueId);
                    if (!venue) return null;
                    return (
                      <MatchCard
                        key={match.matchId}
                        match={match}
                        venue={venue}
                        onSelect={() => onLaunchMatch(match.matchId)}
                      />
                    );
                  })}
                </div>
                {remainingMatches > 0 && (
                  <div className="mt-7 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 18)}
                      className="cursor-pointer rounded-[2px] border border-[#111318] bg-[#FFFFFF] px-6 py-2.5 text-xs font-bold uppercase tracking-wide text-[#111318]"
                    >
                      Show More ({remainingMatches})
                    </button>
                  </div>
                )}
              </>
            )
          ) : filteredVenues.length === 0 ? (
            <div className="border-y border-[#E2E5EC] py-10 text-center">
              <p className="text-sm font-bold text-[#111318]">
                No stadiums match your filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredVenues.map((venue) => (
                <StadiumDirectoryCard
                  key={venue.venueId}
                  venue={venue}
                  onSelect={() => onLaunchVenue(venue.venueId)}
                />
              ))}
            </div>
          )}
        </section>
        </div>
      </main>

      <footer className="w-full border-t border-[#E2E5EC] bg-[#FFFFFF]">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-[#5E6472] sm:px-8 lg:px-10">
          <span>&copy; {new Date().getFullYear()} PickMyView. IPL 2027 Season.</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="cursor-pointer font-medium text-[#5E6472]"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="cursor-pointer font-medium text-[#5E6472]"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={legalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/45 p-4"
        >
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]">
            <div className="flex items-center justify-between border-b border-[#E2E5EC] px-5 py-3.5">
              <h3 className="text-sm font-bold text-[#111318]">
                {legalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="cursor-pointer rounded-[2px] border border-[#E2E5EC] px-2.5 py-1 text-xs font-medium text-[#5E6472]"
              >
                Close
              </button>
            </div>
            <div className="space-y-3 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-[#5E6472]">
              {legalModal === 'terms' ? (
                <>
                  <p>
                    PickMyView provides interactive 3D stadium seat previews and IPL 2027 ticket booking.
                    Held seats remain locked for 8 minutes per session until released or confirmed.
                  </p>
                  <p>
                    A maximum of 10 tickets per match may be booked per customer account. Prices are
                    displayed in Indian Rupees (INR) per seat.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    PickMyView stores active seat holds and confirmed match passes in browser storage
                    (with optional local SQLite synchronization during local development).
                  </p>
                  <p>
                    We do not sell or share personal browsing activity with third-party advertisers.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
