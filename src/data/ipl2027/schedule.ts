import type { IplMatchFixture, IplTeamCode } from '../../types/venue';
import { IPL_2027_TEAMS } from './teams';

const MARQUEE_PAIRS = new Set([
  'MI-CSK',
  'CSK-MI',
  'RCB-CSK',
  'CSK-RCB',
  'RCB-MI',
  'MI-RCB',
  'KKR-RCB',
  'RCB-KKR',
  'GT-CSK',
  'CSK-GT',
  'GT-MI',
  'MI-GT',
]);

const TEAM_ORDER: IplTeamCode[] = [
  'GT',
  'CSK',
  'MI',
  'RCB',
  'KKR',
  'SRH',
  'DC',
  'LSG',
  'RR',
  'PBKS',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDateLabel(date: Date, timeOfDay: 'day' | 'night'): string {
  const wd = WEEKDAYS[date.getUTCDay()];
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mo = MONTHS[date.getUTCMonth()];
  const yyyy = date.getUTCFullYear();
  const timeStr = timeOfDay === 'day' ? '3:30 PM IST' : '7:30 PM IST';
  return `${wd}, ${dd} ${mo} ${yyyy} · ${timeStr}`;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Generates the complete 74-match IPL 2027 season schedule:
 * - 70 league games (exact 7 home matches per franchise: DC 5 Delhi / 2 Vizag,
 *   RR 5 Jaipur / 2 Guwahati, PBKS 5 Mullanpur / 2 Dharamsala; all others 7 at primary home)
 * - 4 Playoffs: Qualifier 1 (Ahmedabad), Eliminator (Mumbai), Qualifier 2 (Kolkata), Final (Ahmedabad)
 */
function buildIpl2027Schedule(): IplMatchFixture[] {
  const homeOpponents: Record<IplTeamCode, IplTeamCode[]> = {
    GT: ['MI', 'CSK', 'RCB', 'KKR', 'SRH', 'RR', 'PBKS'],
    CSK: ['RCB', 'MI', 'KKR', 'SRH', 'DC', 'LSG', 'RR'],
    MI: ['CSK', 'RCB', 'KKR', 'GT', 'DC', 'SRH', 'LSG'],
    RCB: ['KKR', 'CSK', 'MI', 'SRH', 'RR', 'PBKS', 'LSG'],
    KKR: ['SRH', 'MI', 'RCB', 'CSK', 'GT', 'DC', 'LSG'],
    SRH: ['RCB', 'GT', 'MI', 'KKR', 'DC', 'RR', 'PBKS'],
    DC: ['KKR', 'GT', 'CSK', 'LSG', 'RR', 'RCB', 'PBKS'],
    LSG: ['MI', 'GT', 'CSK', 'RCB', 'SRH', 'PBKS', 'RR'],
    RR: ['CSK', 'MI', 'RCB', 'KKR', 'GT', 'SRH', 'PBKS'],
    PBKS: ['GT', 'MI', 'CSK', 'KKR', 'DC', 'RCB', 'LSG'],
  };

  // Interleave rounds so clubs don't play consecutive home games
  const rawPairs: { home: IplTeamCode; away: IplTeamCode; venueId: string }[] = [];
  for (let round = 0; round < 7; round++) {
    for (let t = 0; t < TEAM_ORDER.length; t++) {
      const home = TEAM_ORDER[(t + round) % TEAM_ORDER.length];
      const away = homeOpponents[home][round];
      const info = IPL_2027_TEAMS[home];
      // Assign last 2 home matches for secondary-venue franchises to Dharamsala / Guwahati / Vizag
      const useSecondary = Boolean(info.secondaryVenueId && round >= 5);
      const venueId = useSecondary && info.secondaryVenueId ? info.secondaryVenueId : info.primaryVenueId;
      rawPairs.push({ home, away, venueId });
    }
  }

  // Opening marquee game: GT vs MI at Narendra Modi Stadium, Ahmedabad
  const openerIdx = rawPairs.findIndex((p) => p.home === 'GT' && p.away === 'MI');
  if (openerIdx > 0) {
    const [opener] = rawPairs.splice(openerIdx, 1);
    rawPairs.unshift(opener);
  }

  const startMs = Date.UTC(2027, 2, 26); // Fri, 26 Mar 2027
  let dayOffset = 0;
  const fixtures: IplMatchFixture[] = [];

  for (let i = 0; i < rawPairs.length; i++) {
    const matchNumber = i + 1;
    const { home, away, venueId } = rawPairs[i];
    const date = new Date(startMs + dayOffset * 86400000);
    const dayOfWeek = date.getUTCDay(); // 0=Sun, 6=Sat

    // Weekend double-headers: first match on Sat/Sun is 3:30 PM Day match
    let timeOfDay: 'day' | 'night' = 'night';
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const prevSameDate =
      fixtures.length > 0 && fixtures[fixtures.length - 1].dateIso === toIsoDate(date);

    if (isWeekend && !prevSameDate && i > 0 && i < rawPairs.length - 1) {
      timeOfDay = 'day';
      // Keep dayOffset unchanged so next match is the 7:30 PM night game same day
    } else {
      timeOfDay = 'night';
      dayOffset += 1;
    }

    const homeInfo = IPL_2027_TEAMS[home];
    const awayInfo = IPL_2027_TEAMS[away];
    const isMarquee = i === 0 || MARQUEE_PAIRS.has(`${home}-${away}`);

    fixtures.push({
      matchId: `ipl27-m${String(matchNumber).padStart(2, '0')}-${home.toLowerCase()}-${away.toLowerCase()}`,
      matchNumber,
      stage: 'league',
      stageLabel: i === 0 ? 'Opening Night · Match 1' : `Match ${matchNumber}`,
      homeTeam: home,
      awayTeam: away,
      title: `${homeInfo.name} vs ${awayInfo.name}`,
      shortTitle: `${home} vs ${away}`,
      venueId,
      dateIso: toIsoDate(date),
      dateTimeLabel: formatDateLabel(date, timeOfDay),
      timeOfDay,
      priceMultiplier: isMarquee ? 1.2 : 1.0,
      isMarquee,
    });
  }

  // 4 Playoff Fixtures (late May 2027)
  const playoffDefs: {
    matchNumber: number;
    stage: IplMatchFixture['stage'];
    stageLabel: string;
    home: IplTeamCode;
    away: IplTeamCode;
    venueId: string;
    date: Date;
    mult: number;
  }[] = [
    {
      matchNumber: 71,
      stage: 'qualifier-1',
      stageLabel: 'Qualifier 1',
      home: 'GT',
      away: 'CSK',
      venueId: 'narendra-modi-stadium-ahmedabad',
      date: new Date(Date.UTC(2027, 4, 25)),
      mult: 1.55,
    },
    {
      matchNumber: 72,
      stage: 'eliminator',
      stageLabel: 'Eliminator',
      home: 'MI',
      away: 'RCB',
      venueId: 'wankhede-stadium-mumbai',
      date: new Date(Date.UTC(2027, 4, 26)),
      mult: 1.55,
    },
    {
      matchNumber: 73,
      stage: 'qualifier-2',
      stageLabel: 'Qualifier 2',
      home: 'KKR',
      away: 'MI',
      venueId: 'eden-gardens-kolkata',
      date: new Date(Date.UTC(2027, 4, 28)),
      mult: 1.65,
    },
    {
      matchNumber: 74,
      stage: 'final',
      stageLabel: 'IPL 2027 Final',
      home: 'GT',
      away: 'MI',
      venueId: 'narendra-modi-stadium-ahmedabad',
      date: new Date(Date.UTC(2027, 4, 30)),
      mult: 2.0,
    },
  ];

  for (const p of playoffDefs) {
    const hInfo = IPL_2027_TEAMS[p.home];
    const aInfo = IPL_2027_TEAMS[p.away];
    fixtures.push({
      matchId: `ipl27-m${p.matchNumber}-${p.stage}`,
      matchNumber: p.matchNumber,
      stage: p.stage,
      stageLabel: p.stageLabel,
      homeTeam: p.home,
      awayTeam: p.away,
      title:
        p.stage === 'final'
          ? `IPL 2027 Final: ${hInfo.shortName} vs ${aInfo.shortName}`
          : `${p.stageLabel}: ${hInfo.shortName} vs ${aInfo.shortName}`,
      shortTitle: `${p.stageLabel} · ${p.home} vs ${p.away}`,
      venueId: p.venueId,
      dateIso: toIsoDate(p.date),
      dateTimeLabel: formatDateLabel(p.date, 'night'),
      timeOfDay: 'night',
      priceMultiplier: p.mult,
      isMarquee: true,
    });
  }

  return fixtures;
}

export const IPL_2027_SCHEDULE: IplMatchFixture[] = buildIpl2027Schedule();

export const DEFAULT_MATCH_ID = IPL_2027_SCHEDULE[0].matchId;

export function getMatchById(matchId: string): IplMatchFixture | undefined {
  return IPL_2027_SCHEDULE.find((m) => m.matchId === matchId);
}

export function getMatchesForVenue(venueId: string): IplMatchFixture[] {
  return IPL_2027_SCHEDULE.filter((m) => m.venueId === venueId);
}

export function getDefaultMatchForVenue(venueId: string): IplMatchFixture | undefined {
  const list = getMatchesForVenue(venueId);
  return list[0];
}

export function getEffectiveSeatPrice(
  basePriceINR: number,
  match?: IplMatchFixture | null
): number {
  const mult = match?.priceMultiplier ?? 1.0;
  return Math.round((basePriceINR * mult) / 100) * 100;
}
