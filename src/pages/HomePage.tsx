import { useMemo, useState } from 'react';
import { STADIUM_REGISTRY } from '../data/stadiums/stadiumRegistry';
import { IPL_2027_SCHEDULE, getMatchesForVenue } from '../data/ipl2027/schedule';
import { IPL_2027_TEAMS, IPL_2027_TEAM_LIST } from '../data/ipl2027/teams';
import { estimateAvailableForMatch } from '../services/iplBookingService';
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

function MatchCard({
  match,
  venue,
  onSelect,
}: {
  match: IplMatchFixture;
  venue: VenueConfig;
  onSelect: () => void;
}) {
  const minPrice = Math.round((getBaseMinPrice(venue) * match.priceMultiplier) / 100) * 100;
  const approxAvail = estimateAvailableForMatch(match, venue.totalCapacityBenchmark);

  return (
    <article className="flex flex-col justify-between rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#5E6472]">
              {match.stageLabel}
            </span>
            <span className="rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#5E6472]">
              {match.timeOfDay === 'day' ? '3:30 PM Day' : '7:30 PM Night'}
            </span>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
            <span className="inline-block h-1.5 w-1.5 bg-[#15803D]" />
            {approxAvail.toLocaleString('en-IN')} left
          </span>
        </div>

        <h3 className="mt-3.5 text-lg font-bold tracking-tight text-[#111318]">
          {match.title}
        </h3>
        <p className="mt-1 text-sm text-[#5E6472]">
          {venue.name}, {venue.city}
        </p>
        <p className="mt-1 text-xs font-medium text-[#5E6472]">{match.dateTimeLabel}</p>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-[#E2E5EC] pt-4">
        <div className="font-mono-num text-sm font-bold text-[#111318]">
          From {formatINR(minPrice)}
        </div>
        <button
          type="button"
          onClick={onSelect}
          className="cursor-pointer rounded-[2px] bg-[#DC2626] px-4 py-2 text-xs font-semibold text-[#FFFFFF]"
        >
          Select Seats
        </button>
      </div>
    </article>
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
  const homeTeam = venue.homeTeam ? IPL_2027_TEAMS[venue.homeTeam] : null;
  const minPrice = getBaseMinPrice(venue);

  return (
    <article className="flex flex-col justify-between rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] px-2 py-0.5 text-[11px] font-semibold text-[#5E6472]">
            {homeTeam ? `${homeTeam.code} Home Ground` : 'Custom 3D Stadium'}
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
            <span className="inline-block h-1.5 w-1.5 bg-[#15803D]" />
            {matchesCount > 0 ? `${matchesCount} IPL 2027 Matches` : 'Ready in 3D'}
          </span>
        </div>

        <h3 className="mt-3.5 text-lg font-bold tracking-tight text-[#111318]">
          {venue.name}
        </h3>
        <p className="mt-1 text-sm text-[#5E6472]">
          {venue.location} &middot; {venue.totalCapacityBenchmark.toLocaleString('en-IN')} capacity
        </p>
        <p className="mt-1 text-xs font-medium text-[#5E6472]">
          Ends: {venue.ends.north} &amp; {venue.ends.south}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-[#E2E5EC] pt-4">
        <div className="font-mono-num text-sm font-bold text-[#111318]">
          From {formatINR(minPrice)}
        </div>
        <button
          type="button"
          onClick={onSelect}
          className="cursor-pointer rounded-[2px] bg-[#DC2626] px-4 py-2 text-xs font-semibold text-[#FFFFFF]"
        >
          Open 3D Stadium
        </button>
      </div>
    </article>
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
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const venueById = useMemo(() => {
    const map = new Map<string, VenueConfig>();
    for (const v of STADIUM_REGISTRY) map.set(v.venueId, v);
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryVersion]);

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
      if (selectedTeam !== 'ALL' && match.homeTeam !== selectedTeam && match.awayTeam !== selectedTeam) {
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

  const featuredMatch = IPL_2027_SCHEDULE[0];
  const featuredVenue = venueById.get(featuredMatch.venueId) ?? STADIUM_REGISTRY[0];
  const visibleMatches = filteredMatches.slice(0, visibleCount);
  const remainingMatches = Math.max(0, filteredMatches.length - visibleMatches.length);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8] text-[#111318]">
      {/* Top Booking Header Bar */}
      <header className="border-b border-[#E2E5EC] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-base font-bold tracking-tight text-[#111318]">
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
                Search IPL teams, matches, or stadiums
              </label>
              <input
                id="match-search"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(12);
                }}
                placeholder="Search IPL teams, matches, or stadiums..."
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
              <span className="font-mono-num rounded-[2px] bg-[#F5F6F8] px-1.5 py-0.5 text-[11px] font-bold text-[#111318]">
                {confirmedBookingsCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8">
        {/* Featured IPL 2027 Opener Banner */}
        <section aria-label="Featured IPL 2027 match">
          <div className="flex flex-col justify-between gap-5 rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-6 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="rounded-[2px] bg-[#F5F6F8] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#5E6472]">
                  IPL 2027 &middot; {featuredMatch.stageLabel}
                </span>
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <span className="inline-block h-1.5 w-1.5 bg-[#15803D]" />
                  Tickets Open
                </span>
              </div>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#111318] sm:text-3xl">
                {featuredMatch.title}
              </h1>
              <p className="mt-1.5 text-sm text-[#5E6472]">
                {featuredVenue.name}, {featuredVenue.city} &middot; {featuredMatch.dateTimeLabel}
              </p>
            </div>

            <div className="flex items-center gap-5 sm:flex-col sm:items-end sm:gap-2.5">
              <div className="font-mono-num text-sm font-bold text-[#111318]">
                From {formatINR(Math.round((getBaseMinPrice(featuredVenue) * featuredMatch.priceMultiplier) / 100) * 100)}
              </div>
              <button
                type="button"
                onClick={() => onLaunchMatch(featuredMatch.matchId)}
                className="cursor-pointer rounded-[2px] bg-[#DC2626] px-6 py-2.5 text-xs font-semibold text-[#FFFFFF]"
              >
                Book Seats
              </button>
            </div>
          </div>
        </section>

        {/* Dual Matches / Stadiums Toggle + Stage Filter + 10-Team Filter Bar */}
        <section className="mt-7 space-y-3" aria-label="Discovery filters">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBrowseTab('matches')}
                className={`cursor-pointer rounded-[2px] border px-3.5 py-2 text-xs font-semibold ${
                  browseTab === 'matches'
                    ? 'border-[#111318] bg-[#111318] text-[#FFFFFF]'
                    : 'border-[#E2E5EC] bg-[#FFFFFF] text-[#5E6472]'
                }`}
              >
                IPL 2027 Matches ({IPL_2027_SCHEDULE.length})
              </button>
              <button
                type="button"
                onClick={() => setBrowseTab('stadiums')}
                className={`cursor-pointer rounded-[2px] border px-3.5 py-2 text-xs font-semibold ${
                  browseTab === 'stadiums'
                    ? 'border-[#111318] bg-[#111318] text-[#FFFFFF]'
                    : 'border-[#E2E5EC] bg-[#FFFFFF] text-[#5E6472]'
                }`}
              >
                All India Stadiums ({STADIUM_REGISTRY.length})
              </button>
            </div>

            {browseTab === 'matches' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['day', 'Afternoon 3:30 PM'],
                    ['night', 'Night 7:30 PM'],
                    ['playoffs', 'Playoffs & Final'],
                  ] as [StageFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStageFilter(key);
                      setVisibleCount(12);
                    }}
                    className={`cursor-pointer rounded-[2px] border px-2.5 py-1.5 text-[11px] font-semibold ${
                      stageFilter === key
                        ? 'border-[#111318] bg-[#FFFFFF] text-[#111318]'
                        : 'border-[#E2E5EC] bg-[#FFFFFF] text-[#5E6472]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E2E5EC] pt-3">
            <button
              type="button"
              onClick={() => {
                setSelectedTeam('ALL');
                setVisibleCount(12);
              }}
              className={`cursor-pointer rounded-[2px] border px-2.5 py-1 text-[11px] font-semibold ${
                selectedTeam === 'ALL'
                  ? 'border-[#DC2626] bg-[#DC2626] text-[#FFFFFF]'
                  : 'border-[#E2E5EC] bg-[#FFFFFF] text-[#5E6472]'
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
                className={`cursor-pointer rounded-[2px] border px-2.5 py-1 text-[11px] font-semibold ${
                  selectedTeam === team.code
                    ? 'border-[#111318] bg-[#111318] text-[#FFFFFF]'
                    : 'border-[#E2E5EC] bg-[#FFFFFF] text-[#5E6472]'
                }`}
              >
                {team.code}
              </button>
            ))}
          </div>
        </section>

        {/* Results Grid */}
        <section className="mt-6" aria-label="Results">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold tracking-tight text-[#111318]">
              {browseTab === 'matches' ? 'IPL 2027 Schedule' : 'All India 3D Stadiums'}
            </h2>
            <span className="text-xs font-medium text-[#5E6472]">
              {browseTab === 'matches'
                ? `${filteredMatches.length} ${filteredMatches.length === 1 ? 'match' : 'matches'}`
                : `${filteredVenues.length} ${filteredVenues.length === 1 ? 'stadium' : 'stadiums'}`}
            </span>
          </div>

          {browseTab === 'matches' ? (
            filteredMatches.length === 0 ? (
              <div className="rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-8 text-center">
                <p className="text-sm font-semibold text-[#111318]">
                  No IPL 2027 matches match your filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCity('All Cities');
                    setSelectedTeam('ALL');
                    setStageFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-3 cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] px-4 py-1.5 text-xs font-semibold text-[#111318]"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                  <div className="mt-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 16)}
                      className="cursor-pointer rounded-[2px] border border-[#111318] bg-[#FFFFFF] px-6 py-2.5 text-xs font-semibold text-[#111318]"
                    >
                      Show More Matches ({remainingMatches} remaining)
                    </button>
                  </div>
                )}
              </>
            )
          ) : filteredVenues.length === 0 ? (
            <div className="rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-8 text-center">
              <p className="text-sm font-semibold text-[#111318]">
                No stadiums match your filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
      </main>

      <footer className="border-t border-[#E2E5EC] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-[#5E6472]">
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
                    PickMyView stores active seat holds and confirmed match passes in the local SQLite
                    booking server with automatic browser storage fallback when offline.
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
