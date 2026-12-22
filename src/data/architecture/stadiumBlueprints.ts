export interface StadiumBlueprintSpec {
  venueId: string;
  name: string;
  city: string;
  state: string;
  architect: string;
  capacityBenchmark: number;
  fieldDimensionsMeters: {
    northSouthLength: number;
    eastWestWidth: number;
    straightBoundary: string;
    squareBoundary: string;
    turfAndDrainage: string;
  };
  pitchOrientation: string;
  ends: {
    north: string;
    south: string;
  };
  bowlStructure: string;
  namedStands: string[];
  roofEngineering: string;
  floodlightSystem: string;
  referenceUrls: string[];
}

export const STADIUM_BLUEPRINTS: StadiumBlueprintSpec[] = [
  {
    venueId: 'narendra-modi-stadium-ahmedabad',
    name: 'Narendra Modi Stadium',
    city: 'Ahmedabad',
    state: 'Gujarat',
    architect: 'Populous & Walter P Moore (Structural Roof)',
    capacityBenchmark: 132000,
    fieldDimensionsMeters: {
      northSouthLength: 160,
      eastWestWidth: 140,
      straightBoundary: '~75m',
      squareBoundary: '~65m',
      turfAndDrainage: 'Bermuda grass oval with subsoil drainage and 11-pitch central square',
    },
    pitchOrientation: 'North-South',
    ends: {
      north: 'Adani Pavilion End',
      south: 'Jio End',
    },
    bowlStructure:
      '360-degree pillar-free two-tier concrete bowl (55,000 lower + 55,000 upper) separated by 76 mid-tier corporate boxes and a 12m elevated pedestrian podium.',
    namedStands: [
      'Adani Pavilion End',
      'North-East Stand',
      'East Stand (Square)',
      'South-East Stand',
      'Jio End',
      'South-West Stand',
      'West Stand (Square)',
      'North-West Stand',
    ],
    roofEngineering:
      '30m cantilevered radial pleated translucent PTFE fiberglass membrane supported by spoke-wheel tension/compression rings and external slanted Y-columns (zero interior columns).',
    floodlightSystem: '360-degree inner-rim roof-integrated LED floodlights (no corner light poles).',
    referenceUrls: [
      'https://en.wikipedia.org/wiki/Narendra_Modi_Stadium',
      'https://www.walterpmoore.com/projects/narendra-modi-stadium-roof-design',
      'https://upload.wikimedia.org/wikipedia/commons/c/cb/Narendra_Modi_Stadium_view_from_the_gallery.jpg',
    ],
  },
  {
    venueId: 'wankhede-stadium-mumbai',
    name: 'Wankhede Stadium',
    city: 'Mumbai',
    state: 'Maharashtra',
    architect: 'Shashi Prabhu & Associates (2011 Redevelopment)',
    capacityBenchmark: 33108,
    fieldDimensionsMeters: {
      northSouthLength: 140,
      eastWestWidth: 132,
      straightBoundary: '~66m',
      squareBoundary: '~64-68m',
      turfAndDrainage: 'Red-soil Mumbai bounce square with compact coastal outfield',
    },
    pitchOrientation: 'North-South (Arabian Sea crosswind axis)',
    ends: {
      north: 'Garware Pavilion End',
      south: 'Tata End',
    },
    bowlStructure:
      'Compact coastal two-tier bowl with open sea-breeze corners, suspended hospitality boxes, and elevated North/South/East/West stands.',
    namedStands: [
      'Garware Pavilion',
      'North Stand',
      'Sachin Tendulkar Stand',
      'Sunil Gavaskar Stand',
      'Vijay Merchant Stand',
      'MCA Stand',
    ],
    roofEngineering: '25m cantilevered pillar-free PTFE/steel roof engineered for coastal wind loads.',
    floodlightSystem: '4 tall corner floodlight towers positioned outside the seating bowl.',
    referenceUrls: [
      'https://en.wikipedia.org/wiki/Wankhede_Stadium',
    ],
  },
  {
    venueId: 'chinnaswamy-stadium-bengaluru',
    name: 'M. Chinnaswamy Stadium',
    city: 'Bengaluru',
    state: 'Karnataka',
    architect: 'KSCA / Architectural Upgrades with Solar Roof & SubAir',
    capacityBenchmark: 40000,
    fieldDimensionsMeters: {
      northSouthLength: 136,
      eastWestWidth: 126,
      straightBoundary: '~68m',
      squareBoundary: '~61m',
      turfAndDrainage: 'Bermuda outfield with SubAir vacuum subsoil drainage system',
    },
    pitchOrientation: 'North-South',
    ends: {
      north: 'Anil Kumble End',
      south: 'Rahul Dravid End',
    },
    bowlStructure:
      'High-scoring compact ~130m circular bowl featuring a three-level KSCA main pavilion and steep two-tier circular spectator stands.',
    namedStands: [
      'Anil Kumble End (Main Pavilion)',
      'P1 North-East Terrace',
      'East Solar Canopy Stand',
      'G-Stand South-East',
      'Rahul Dravid End',
      'M-Stand South-West',
      'West Solar Canopy Stand',
      'P4 North-West Terrace',
    ],
    roofEngineering:
      'Trussed metal-sheet cantilevered roof canopies fitted with 400 kW rooftop photovoltaic solar panel arrays along East and West decks.',
    floodlightSystem: '4 tall corner floodlight towers.',
    referenceUrls: [
      'https://en.wikipedia.org/wiki/M._Chinnaswamy_Stadium',
    ],
  },
  {
    venueId: 'eden-gardens-kolkata',
    name: 'Eden Gardens',
    city: 'Kolkata',
    state: 'West Bengal',
    architect: 'Burt Hill / CAB Redevelopment',
    capacityBenchmark: 68000,
    fieldDimensionsMeters: {
      northSouthLength: 158,
      eastWestWidth: 136,
      straightBoundary: '~76-78m',
      squareBoundary: '~66-68m',
      turfAndDrainage: 'Lush Maidan alluvial turf with 11-pitch central square',
    },
    pitchOrientation: 'North-South',
    ends: {
      north: 'High Court End',
      south: 'Pavilion End',
    },
    bowlStructure:
      'Vast three-tier circular cauldron with lettered blocks (B, C, D, F, G, H, L) and the iconic B.C. Roy Club House on the western side.',
    namedStands: [
      'Jagmohan Dalmiya Stand (Block B)',
      'Block C Stand',
      'Sourav Ganguly Stand (Block D)',
      'Jhulan Goswami Stand (Block F)',
      'Pankaj Roy Stand (Block G)',
      'Block H Stand',
      'B.C. Roy Club House',
      'Block L Stand',
    ],
    roofEngineering: 'Deep metal-clad cantilevered roof ring shading upper cauldron tiers.',
    floodlightSystem: '4 tall corner floodlight towers.',
    referenceUrls: [
      'https://en.wikipedia.org/wiki/Eden_Gardens',
    ],
  },
  {
    venueId: 'chepauk-stadium-chennai',
    name: 'M. A. Chidambaram Stadium',
    city: 'Chennai',
    state: 'Tamil Nadu',
    architect: 'Hopkins Architects (London) & Nataraj & Venkat',
    capacityBenchmark: 38200,
    fieldDimensionsMeters: {
      northSouthLength: 150,
      eastWestWidth: 134,
      straightBoundary: '~66m',
      squareBoundary: '~68.5m',
      turfAndDrainage: 'Classic Chepauk coastal outfield with 11-pitch square',
    },
    pitchOrientation: 'North-South',
    ends: {
      north: 'Anna Pavilion End',
      south: 'V. Pattabhiraman Gate End',
    },
    bowlStructure:
      'Interconnected multi-tier stands (C, D, E, I, J, K, Anna Pavilion, MCC) unified by an AC hospitality box band.',
    namedStands: [
      'Anna Pavilion',
      'C Stand',
      'D Stand (Square)',
      'E Stand',
      'V. Pattabhiraman Gate (I Stand)',
      'J Stand',
      'K Stand (Square)',
      'MCC Stand',
    ],
    roofEngineering:
      'Hopkins-designed linked-arch curved tensile/steel roof canopy spanning interconnected stands without sightline pillars.',
    floodlightSystem: '4 tall corner floodlight towers.',
    referenceUrls: [
      'https://en.wikipedia.org/wiki/M._A._Chidambaram_Stadium',
    ],
  },
];
