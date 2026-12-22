import { useState } from 'react';
import type {
  FloodlightStyle,
  RoofStyle,
  StandConfig,
  VenueConfig,
  WallFacadeStyle,
} from '../types/venue';

interface AddStadiumModalProps {
  existingVenues: VenueConfig[];
  onClose: () => void;
  onCreateVenue: (venue: VenueConfig) => void;
}

const DEFAULT_STAND_NAMES = [
  'North Pavilion',
  'North-East Stand',
  'East Grand Stand',
  'South-East Stand',
  'South Members Stand',
  'South-West Stand',
  'West Square Stand',
  'North-West Stand',
];

function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

async function extractPaletteFromFiles(
  files: FileList
): Promise<{ primary: string; secondary: string; facade: string; count: number }> {
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let samples = 0;

  let warmBest = { score: -1, r: 217, g: 119, b: 6 };
  let coolBest = { score: -1, r: 30, g: 64, b: 175 };

  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { primary: '#1e40af', secondary: '#d97706', facade: '#c6c2b9', count: 0 };
  }

  let processed = 0;
  const maxFiles = Math.min(files.length, 6);
  for (let i = 0; i < maxFiles; i++) {
    const file = files[i];
    const url = URL.createObjectURL(file);
    try {
      if (file.type.startsWith('image/')) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = url;
        });
        ctx.drawImage(img, 0, 0, 48, 48);
        processed++;
      } else if (file.type.startsWith('video/')) {
        const vid = await new Promise<HTMLVideoElement>((resolve, reject) => {
          const el = document.createElement('video');
          el.muted = true;
          el.playsInline = true;
          el.preload = 'metadata';
          el.onloadeddata = () => {
            el.currentTime = Math.min(1, (el.duration || 2) * 0.25);
          };
          el.onseeked = () => resolve(el);
          el.onerror = reject;
          el.src = url;
        });
        ctx.drawImage(vid, 0, 0, 48, 48);
        vid.src = '';
        processed++;
      } else {
        continue;
      }

      const data = ctx.getImageData(0, 0, 48, 48).data;
      for (let p = 0; p < data.length; p += 16) {
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const lum = (r + g + b) / 3;

        if (lum > 70 && lum < 220 && sat < 0.22) {
          rSum += r;
          gSum += g;
          bSum += b;
          samples++;
        }
        // Skip grass-green pixels when detecting seat colors
        const isGrass = g > r + 18 && g > b + 15;
        if (!isGrass && sat > 0.28 && lum > 35 && lum < 220) {
          const warmScore = (r - b) * sat;
          const coolScore = (b - r) * sat;
          if (warmScore > warmBest.score) warmBest = { score: warmScore, r, g, b };
          if (coolScore > coolBest.score) coolBest = { score: coolScore, r, g, b };
        }
      }
    } catch {
      // Ignore unreadable file safely
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Free scratch canvas immediately
  canvas.width = 0;
  canvas.height = 0;

  return {
    primary: rgbToHex(coolBest.r, coolBest.g, coolBest.b),
    secondary: rgbToHex(warmBest.r, warmBest.g, warmBest.b),
    facade:
      samples > 0
        ? rgbToHex(rSum / samples, gSum / samples, bSum / samples)
        : '#c8c4bc',
    count: processed,
  };
}

export function AddStadiumModal({
  existingVenues,
  onClose,
  onCreateVenue,
}: AddStadiumModalProps) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('Hyderabad');
  const [capacity, setCapacity] = useState(45000);
  const [fieldLength, setFieldLength] = useState(150);
  const [fieldWidth, setFieldWidth] = useState(136);
  const [northEnd, setNorthEnd] = useState('');
  const [southEnd, setSouthEnd] = useState('');
  const [matchTitle, setMatchTitle] = useState('');
  const [roofStyle, setRoofStyle] = useState<RoofStyle>('wankhede-cantilever');
  const [floodlightStyle, setFloodlightStyle] = useState<FloodlightStyle>('four-corner-towers');
  const [wallStyle, setWallStyle] = useState<WallFacadeStyle>('wankhede-cladding');
  const [primarySeat, setPrimarySeat] = useState('#1d4ed8');
  const [secondarySeat, setSecondarySeat] = useState('#ea580c');
  const [facadeColor, setFacadeColor] = useState('#cac6be');
  const [standText, setStandText] = useState(DEFAULT_STAND_NAMES.join(', '));
  const [refSummary, setRefSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setRefSummary('Analyzing uploaded photos / videos...');
    const res = await extractPaletteFromFiles(files);
    if (res.count > 0) {
      setPrimarySeat(res.primary);
      setSecondarySeat(res.secondary);
      setFacadeColor(res.facade);
      setRefSummary(
        `Extracted unique palette from ${res.count} file(s). Adjust any detail below before generating.`
      );
    } else {
      setRefSummary('Could not read pixels from those files. Using editable defaults.');
    }
  };

  const buildVenueObject = (): VenueConfig | null => {
    const trimmedName = name.trim();
    const trimmedCity = city.trim();
    const trimmedNorth = northEnd.trim();
    const trimmedSouth = southEnd.trim();
    const standsList = standText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (!trimmedName || !trimmedCity || !trimmedNorth || !trimmedSouth) {
      setError('Enter a unique stadium name, city, and both North & South bowling ends.');
      return null;
    }
    if (standsList.length < 6) {
      setError('Provide at least 6 comma-separated stand names.');
      return null;
    }

    const forbiddenBlob = `${trimmedName} ${trimmedNorth} ${trimmedSouth} ${standsList.join(' ')}`.toLowerCase();
    if (forbiddenBlob.includes('adani pavilion') || forbiddenBlob.includes('jio end')) {
      setError('Do not copy Narendra Modi Stadium ends ("Adani Pavilion" or "Jio End"). Enter unique venue names.');
      return null;
    }
    if (existingVenues.some((v) => v.name.toLowerCase() === trimmedName.toLowerCase())) {
      setError(`A stadium named "${trimmedName}" already exists.`);
      return null;
    }

    const slug = slugify(`${trimmedName}-${trimmedCity}`) || `custom-${Date.now()}`;
    const semiMajorZ = Math.max(58, Math.min(92, fieldLength / 2));
    const semiMinorX = Math.max(54, Math.min(84, fieldWidth / 2));
    const stepDeg = 360 / standsList.length;

    const stands: StandConfig[] = standsList.map((stName, idx) => {
      const a0 = -stepDeg / 2 + idx * stepDeg;
      const a1 = a0 + stepDeg;
      const center = (a0 + a1) / 2;
      const prefix = stName
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase()
        .slice(0, 3) || `S${idx + 1}`;
      return {
        id: `${slug}-stand-${idx + 1}`,
        name: stName,
        shortName: stName.length > 24 ? stName.slice(0, 23).trimEnd() : stName,
        blockCodePrefix: prefix,
        endAssociation: idx < standsList.length / 2 ? trimmedNorth : trimmedSouth,
        angleStartDeg: a0,
        angleEndDeg: a1,
        centerAngleDeg: center,
        isMainPavilion: idx === 0,
        priceMultiplier: idx === 0 ? 1.35 : idx % 2 === 0 ? 1.15 : 1.0,
        description: `${stName} overlooking ${trimmedNorth} and ${trimmedSouth}.`,
      };
    });

    const facCol = facadeColor.replace('#', '');
    const fr = parseInt(facCol.slice(0, 2), 16) || 198;
    const fg = parseInt(facCol.slice(2, 4), 16) || 194;
    const fb = parseInt(facCol.slice(4, 6), 16) || 186;

    return {
      schemaVersion: '1.0',
      venueId: `${slug}-${Date.now().toString(36)}`,
      referenceSlug: slug,
      name: trimmedName,
      shortName: trimmedName,
      city: (['Ahmedabad', 'Mumbai', 'Bengaluru', 'Kolkata', 'Chennai'].includes(trimmedCity)
        ? trimmedCity
        : 'Hyderabad') as VenueConfig['city'],
      location: `${trimmedCity}, India`,
      totalCapacityBenchmark: Math.max(10000, Math.min(150000, capacity)),
      roofStyle,
      floodlightStyle,
      seatPalette: {
        primary: primarySeat,
        secondary: secondarySeat,
        club: '#1e2430',
      },
      materialProfile: {
        floorBase: '#7c828b',
        floorRgb: [122, 128, 136],
        floorTintDark: 'rgba(18, 24, 34, 0.16)',
        wallStyle,
        wallBase: facadeColor,
        wallAccent: `rgb(${Math.max(24, fr - 80)}, ${Math.max(24, fg - 80)}, ${Math.max(24, fb - 80)})`,
        fasciaBase: '#333d4b',
        fasciaTrim: secondarySeat,
      },
      isProceduralRuntime: true,
      scoreboardAnglesDeg: [52, 232],
      hasSolarRoof: roofStyle === 'chinnaswamy-solar-truss',
      match: {
        id: `${slug}-match-1`,
        title: matchTitle.trim() || `${trimmedCity} XI vs Visiting XI`,
        seriesLabel: 'Custom 3D Match',
        dateTimeLabel: 'Sat, 28 Dec · 7:30 PM',
        gateOpenLabel: 'Gates open 5:30 PM',
        priceRangeLabel: '₹1,200 to ₹15,000',
        startingPriceLabel: '₹1,200 onwards',
        categories: ['t20', 'day-night'],
        defaultTimeOfDay: 'night',
      },
      field: {
        lengthNorthSouthMeters: semiMajorZ * 2,
        widthEastWestMeters: semiMinorX * 2,
        semiMajorZ,
        semiMinorX,
        boundarySemiMajorZ: semiMajorZ - 5,
        boundarySemiMinorX: semiMinorX - 5,
        pitchLengthMeters: 20.12,
        pitchWidthMeters: 3.05,
        centralSquarePitchCount: 11,
      },
      architecture: {
        podiumHeightMeters: 9,
        corporateBoxCount: 48,
        corporateBoxSeatScale: 20,
        corporateRingRadialInner: 18.5,
        corporateRingRadialOuter: 21.0,
        corporateRingBaseY: 13.8,
        corporateRingTopY: 17.6,
        seatingDepthMeters: 44,
        roofCanopyDepthMeters: 24,
        roofInnerRadialOffset: 19.5,
        roofOuterRadialOffset: 43.5,
        roofInnerHeightY: 36.0,
        roofOuterHeightY: 39.0,
        roofPleatCount: 40,
      },
      ends: { north: trimmedNorth, south: trimmedSouth },
      sightScreens: [
        {
          id: `${slug}-north-ss`,
          endName: trimmedNorth,
          angleDeg: 0,
          widthMeters: 16,
          heightMeters: 7.4,
          radialOffsetMeters: 0.9,
          excludedHalfAngleDeg: 6.8,
          excludedMaxLowerRow: 5,
        },
        {
          id: `${slug}-south-ss`,
          endName: trimmedSouth,
          angleDeg: 180,
          widthMeters: 16,
          heightMeters: 7.4,
          radialOffsetMeters: 0.9,
          excludedHalfAngleDeg: 6.8,
          excludedMaxLowerRow: 5,
        },
      ],
      tiers: [
        {
          id: 'lower',
          name: 'Lower Bowl',
          levelLabel: '100-Level',
          realWorldCapacityScale: Math.round(capacity * 0.45),
          rows: 9,
          radialStartMeters: 2.6,
          radialEndMeters: 20.8,
          elevationStartMeters: 1.6,
          elevationEndMeters: 11.4,
          basePriceINR: 2400,
          seatsPerRowPerStand: 14,
        },
        {
          id: 'club',
          name: 'Hospitality Deck',
          levelLabel: '200-Level',
          realWorldCapacityScale: Math.round(capacity * 0.1),
          rows: 2,
          radialStartMeters: 18.8,
          radialEndMeters: 21.0,
          elevationStartMeters: 13.8,
          elevationEndMeters: 15.0,
          basePriceINR: 9500,
          seatsPerRowPerStand: 10,
        },
        {
          id: 'upper',
          name: 'Upper Bowl',
          levelLabel: '300-Level',
          realWorldCapacityScale: Math.round(capacity * 0.45),
          rows: 9,
          radialStartMeters: 23.0,
          radialEndMeters: 42.5,
          elevationStartMeters: 18.8,
          elevationEndMeters: 33.4,
          basePriceINR: 1200,
          seatsPerRowPerStand: 16,
        },
      ],
      stands,
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const venue = buildVenueObject();
    if (!venue) return;
    onCreateVenue(venue);
  };

  const handleDownloadSpec = () => {
    setError(null);
    const venue = buildVenueObject();
    if (!venue) return;
    const blob = new Blob([JSON.stringify(venue, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${venue.referenceSlug}.spec.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add new 3D stadium from photos or video"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-[#E2E5EC] bg-[#FFFFFF] text-[#111318]"
      >
        <div className="flex items-center justify-between border-b border-[#E2E5EC] px-6 py-4">
          <div>
            <h2 className="text-base font-bold">Create New 3D Stadium</h2>
            <p className="mt-0.5 text-xs text-[#5E6472]">
              Automatically applies all PickMyView shaders, PBR textures, HDR sky, and booking engine with unique stand names.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[2px] border border-[#E2E5EC] px-3 py-1.5 text-xs font-semibold text-[#111318]"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
          {/* Reference Photo / Video Upload */}
          <div className="rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] p-4">
            <label className="block font-bold text-[#111318]">
              Upload Reference Photos / Video (auto-extracts unique seat &amp; facade colors)
            </label>
            <input
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleFiles}
              className="mt-2 block w-full text-xs text-[#5E6472] file:mr-3 file:cursor-pointer file:rounded-[2px] file:border file:border-[#E2E5EC] file:bg-[#FFFFFF] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111318]"
            />
            {refSummary && (
              <p className="mt-2 text-[11px] font-medium text-[#15803D]">{refSummary}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-[#111318]">Stadium Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rajiv Gandhi Stadium"
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">City *</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Hyderabad"
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">North Bowling End *</label>
              <input
                value={northEnd}
                onChange={(e) => setNorthEnd(e.target.value)}
                placeholder="e.g. Pavilion End"
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">South Bowling End *</label>
              <input
                value={southEnd}
                onChange={(e) => setSouthEnd(e.target.value)}
                placeholder="e.g. North End"
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Match Title</label>
              <input
                value={matchTitle}
                onChange={(e) => setMatchTitle(e.target.value)}
                placeholder="e.g. Hyderabad vs Bengaluru"
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Capacity</label>
              <input
                type="number"
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value) || 40000)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-semibold text-[#111318]">Roof Architecture</label>
              <select
                value={roofStyle}
                onChange={(e) => setRoofStyle(e.target.value as RoofStyle)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-2.5 py-2 text-xs"
              >
                <option value="wankhede-cantilever">Cantilever PTFE</option>
                <option value="ptfe-pleated-ring">Pleated PTFE Ring</option>
                <option value="chinnaswamy-solar-truss">Metal Truss + Solar</option>
                <option value="eden-cantilever-cauldron">Corrugated Cauldron</option>
                <option value="chepauk-hopkins-arch">Linked-Arch Canopy</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Floodlight Rig</label>
              <select
                value={floodlightStyle}
                onChange={(e) => setFloodlightStyle(e.target.value as FloodlightStyle)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-2.5 py-2 text-xs"
              >
                <option value="four-corner-towers">4 Corner Towers</option>
                <option value="roof-ring-360">360 Inner Roof Ring</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Facade Texture</label>
              <select
                value={wallStyle}
                onChange={(e) => setWallStyle(e.target.value as WallFacadeStyle)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-2.5 py-2 text-xs"
              >
                <option value="wankhede-cladding">Stone Cladding</option>
                <option value="chinnaswamy-brick">Exposed Brick</option>
                <option value="eden-heritage">Heritage Plastered</option>
                <option value="chepauk-louver">Coastal Louvers</option>
                <option value="motera-fluted">Fluted Precast</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="block font-semibold text-[#111318]">Length (m)</label>
              <input
                type="number"
                value={fieldLength}
                onChange={(e) => setFieldLength(Number(e.target.value) || 150)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Width (m)</label>
              <input
                type="number"
                value={fieldWidth}
                onChange={(e) => setFieldWidth(Number(e.target.value) || 136)}
                className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Seat Primary</label>
              <input
                type="color"
                value={primarySeat}
                onChange={(e) => setPrimarySeat(e.target.value)}
                className="mt-1 h-8 w-full cursor-pointer rounded-[2px] border border-[#E2E5EC]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Seat Accent</label>
              <input
                type="color"
                value={secondarySeat}
                onChange={(e) => setSecondarySeat(e.target.value)}
                className="mt-1 h-8 w-full cursor-pointer rounded-[2px] border border-[#E2E5EC]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111318]">Facade Tone</label>
              <input
                type="color"
                value={facadeColor}
                onChange={(e) => setFacadeColor(e.target.value)}
                className="mt-1 h-8 w-full cursor-pointer rounded-[2px] border border-[#E2E5EC]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#111318]">
              Unique Stand Names (comma-separated, min 6) *
            </label>
            <textarea
              rows={2}
              value={standText}
              onChange={(e) => setStandText(e.target.value)}
              className="mt-1 w-full rounded-[2px] border border-[#E2E5EC] px-3 py-2 text-xs"
            />
          </div>

          {error && (
            <div className="rounded-[2px] border border-[#DC2626] bg-[#DC2626]/5 px-3 py-2 font-semibold text-[#DC2626]">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E5EC] px-6 py-4">
          <button
            type="button"
            onClick={handleDownloadSpec}
            className="cursor-pointer rounded-[2px] border border-[#E2E5EC] px-3.5 py-2 text-xs font-semibold text-[#111318]"
          >
            Download CLI Spec (.json)
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[2px] border border-[#E2E5EC] px-4 py-2 text-xs font-semibold text-[#5E6472]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-[2px] bg-[#DC2626] px-5 py-2 text-xs font-bold text-[#FFFFFF]"
            >
              Generate 3D Stadium
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
