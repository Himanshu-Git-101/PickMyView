export type VenueSchemaVersion = '1.0';

export type EndName = string;

export type TierId = 'lower' | 'club' | 'upper';

export type ViewClassification =
  | 'Behind Bowler Arm (Straight)'
  | 'Square of Wicket'
  | 'Deep Fine / Mid-Wicket';

export type SeatStatus = 'available' | 'held_by_me' | 'held_by_other' | 'booked';

export type CameraStage = 'overview' | 'block' | 'seat';

export type TimeOfDay = 'day' | 'night';

export type RoofStyle =
  | 'ptfe-pleated-ring'
  | 'wankhede-cantilever'
  | 'chinnaswamy-solar-truss'
  | 'eden-cantilever-cauldron'
  | 'chepauk-hopkins-arch'
  | 'arun-jaitley-cantilever'
  | 'rajiv-gandhi-wing-canopy'
  | 'ekana-bowl-canopy'
  | 'sawai-mansingh-open'
  | 'mullanpur-modern-truss'
  | 'hpca-himachali-pagoda'
  | 'barsapara-curved-truss'
  | 'aca-vdca-coastal-open';

export type FloodlightStyle =
  | 'roof-ring-360'
  | 'four-corner-towers'
  | 'six-mast-towers';

export type IplTeamCode =
  | 'CSK'
  | 'MI'
  | 'RCB'
  | 'KKR'
  | 'GT'
  | 'SRH'
  | 'DC'
  | 'LSG'
  | 'RR'
  | 'PBKS';

export type IplMatchStage =
  | 'league'
  | 'qualifier-1'
  | 'eliminator'
  | 'qualifier-2'
  | 'final';

export interface IplTeamInfo {
  code: IplTeamCode;
  name: string;
  shortName: string;
  city: string;
  captainName: string;
  coachName: string;
  logoUrl: string;
  captainUrl: string;
  bannerBgHex: string;
  bannerAccentHex: string;
  primaryColor3D: string;
  accentColor3D: string;
  primaryVenueId: string;
  secondaryVenueId?: string;
}

export interface IplMatchFixture {
  matchId: string;
  matchNumber: number;
  stage: IplMatchStage;
  stageLabel: string;
  homeTeam: IplTeamCode;
  awayTeam: IplTeamCode;
  title: string;
  shortTitle: string;
  venueId: string;
  dateIso: string;
  dateTimeLabel: string;
  timeOfDay: TimeOfDay;
  priceMultiplier: number;
  isMarquee?: boolean;
}

export interface BookedSeatTicketItem {
  seatId: string;
  standId: string;
  standName: string;
  tierName: string;
  blockCode: string;
  row: number;
  seatNumber: number;
  priceINR: number;
}

export interface TicketOrder {
  bookingReference: string;
  matchId: string;
  matchNumber: number;
  matchTitle: string;
  dateTimeLabel: string;
  venueId: string;
  venueName: string;
  city: string;
  seats: BookedSeatTicketItem[];
  totalINR: number;
  confirmedAtIso: string;
  attendeeName?: string;
  attendeeContact?: string;
}

export type WallFacadeStyle =
  | 'motera-fluted'
  | 'wankhede-cladding'
  | 'chinnaswamy-brick'
  | 'eden-heritage'
  | 'chepauk-louver';

export interface VenueMaterialProfile {
  floorBase: string;
  floorRgb: [number, number, number];
  floorTintDark: string;
  wallStyle: WallFacadeStyle;
  wallBase: string;
  wallAccent: string;
  fasciaBase: string;
  fasciaTrim: string;
}

export type MatchCategory =
  | 'international'
  | 't20'
  | 'day-night'
  | 'calibrated';

export interface TierConfig {
  id: TierId;
  name: string;
  levelLabel: string;
  realWorldCapacityScale: number;
  rows: number;
  radialStartMeters: number;
  radialEndMeters: number;
  elevationStartMeters: number;
  elevationEndMeters: number;
  basePriceINR: number;
  seatsPerRowPerStand: number;
}

export interface StandConfig {
  id: string;
  name: string;
  shortName: string;
  blockCodePrefix: string;
  endAssociation: EndName;
  angleStartDeg: number;
  angleEndDeg: number;
  centerAngleDeg: number;
  isMainPavilion?: boolean;
  priceMultiplier: number;
  description: string;
  /** Optional per-tier architectural labels (e.g. Block E / North Corporate Box / Block N) */
  tierLabels?: Partial<Record<TierId, string>>;
  /** Optional per-tier block code prefixes (e.g. { lower: 'E', club: 'NCB', upper: 'N' }) */
  tierBlockCodes?: Partial<Record<TierId, string>>;
  /** Optional per-tier price multiplier overrides for accurate category pricing */
  tierPriceMultipliers?: Partial<Record<TierId, number>>;
  /** Optional number of architectural bays in this stand sector */
  bayCount?: number;
}

export interface SightScreenConfig {
  id: string;
  endName: EndName;
  angleDeg: number;
  widthMeters: number;
  heightMeters: number;
  radialOffsetMeters: number;
  excludedHalfAngleDeg: number;
  excludedMaxLowerRow: number;
}

export interface MatchEventInfo {
  id: string;
  title: string;
  seriesLabel: string;
  dateTimeLabel: string;
  gateOpenLabel: string;
  priceRangeLabel: string;
  startingPriceLabel: string;
  categories: MatchCategory[];
  defaultTimeOfDay: TimeOfDay;
}

export interface VenueConfig {
  schemaVersion: VenueSchemaVersion;
  venueId: string;
  referenceSlug: string;
  name: string;
  shortName: string;
  city: string;
  location: string;
  totalCapacityBenchmark: number;
  roofStyle: RoofStyle;
  floodlightStyle: FloodlightStyle;
  seatPalette: {
    primary: string;
    secondary: string;
    club: string;
  };
  scoreboardAnglesDeg: number[];
  openCornerAnglesDeg?: number[];
  hasSolarRoof?: boolean;
  clubHouseAngleDeg?: number;
  homeTeam?: IplTeamCode;
  hasHimalayanBackdrop?: boolean;
  hasEasternGhatsHills?: boolean;
  /** Optional custom architectural material palette (auto-synthesized uniquely when omitted) */
  materialProfile?: VenueMaterialProfile;
  /** True for user-created stadiums built at runtime with the full shared shader/PBR engine */
  isProceduralRuntime?: boolean;
  /** True if a custom stadium provides an external _seats.json anchor file */
  useExternalSeatsJson?: boolean;
  match: MatchEventInfo;
  field: {
    lengthNorthSouthMeters: number;
    widthEastWestMeters: number;
    semiMajorZ: number;
    semiMinorX: number;
    boundarySemiMajorZ: number;
    boundarySemiMinorX: number;
    pitchLengthMeters: number;
    pitchWidthMeters: number;
    centralSquarePitchCount: number;
  };
  architecture: {
    podiumHeightMeters: number;
    corporateBoxCount: number;
    corporateBoxSeatScale: number;
    corporateRingRadialInner: number;
    corporateRingRadialOuter: number;
    corporateRingBaseY: number;
    corporateRingTopY: number;
    seatingDepthMeters: number;
    roofCanopyDepthMeters: number;
    roofInnerRadialOffset: number;
    roofOuterRadialOffset: number;
    roofInnerHeightY: number;
    roofOuterHeightY: number;
    roofPleatCount: number;
    hasFullRoofRing?: boolean;
    coveredAngleRangesDeg?: [number, number][];
  };
  ends: {
    north: EndName;
    south: EndName;
  };
  sightScreens: SightScreenConfig[];
  tiers: TierConfig[];
  stands: StandConfig[];
}

export interface SeatNode {
  id: string;
  standId: string;
  standName: string;
  tierId: TierId;
  tierName: string;
  blockCode: string;
  row: number;
  seatNumber: number;
  position: [number, number, number];
  eyePosition: [number, number, number];
  lookAt: [number, number, number];
  distanceToPitchMeters: number;
  elevationDeg: number;
  viewClassification: ViewClassification;
  isShadedByCanopy: boolean;
  obstructionLabel: string;
  basePriceINR: number;
  facingAngleRad: number;
}

export interface StandSummary {
  stand: StandConfig;
  totalSeats: number;
  availableSeats: number;
  minPriceINR: number;
  maxPriceINR: number;
  badgePosition: [number, number, number];
}
