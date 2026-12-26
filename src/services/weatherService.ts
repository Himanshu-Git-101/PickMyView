import type { VenueConfig } from '../types/venue';

export type WeatherCondition =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'storm';

export interface VenueWeatherState {
  venueId: string;
  city: string;
  condition: WeatherCondition;
  label: string;
  temperatureC: number;
  cloudCover: number; // 0..1
  rainIntensity: number; // 0..1
  fogDensity: number; // 0..1
  windSpeedKmh: number;
  humidityPct: number;
  wmoCode: number;
  isLive: boolean;
  fetchedAtIso: string;
}

const STADIUM_COORDS: Record<string, { lat: number; lon: number }> = {
  'narendra-modi-stadium': { lat: 23.0917, lon: 72.5975 },
  'wankhede-stadium': { lat: 18.9389, lon: 72.8258 },
  'm-chinnaswamy-stadium': { lat: 12.9788, lon: 77.5996 },
  'eden-gardens': { lat: 22.5646, lon: 88.3433 },
  'ma-chidambaram-stadium': { lat: 13.0629, lon: 80.2793 },
  'arun-jaitley-stadium': { lat: 28.6379, lon: 77.2432 },
  'rajiv-gandhi-stadium': { lat: 17.4065, lon: 78.5505 },
  'ekana-cricket-stadium': { lat: 26.8115, lon: 81.0156 },
  'sawai-mansingh-stadium': { lat: 26.894, lon: 75.8033 },
  'mullanpur-stadium': { lat: 30.781, lon: 76.7276 },
  'hpca-stadium-dharamsala': { lat: 32.1976, lon: 76.3258 },
  'barsapara-cricket-stadium': { lat: 26.1404, lon: 91.7376 },
  'aca-vdca-stadium': { lat: 17.7975, lon: 83.3519 },
};

const CITY_FALLBACK_COORDS: Record<string, { lat: number; lon: number }> = {
  ahmedabad: { lat: 23.0225, lon: 72.5714 },
  mumbai: { lat: 19.076, lon: 72.8777 },
  bengaluru: { lat: 12.9716, lon: 77.5946 },
  bangalore: { lat: 12.9716, lon: 77.5946 },
  kolkata: { lat: 22.5726, lon: 88.3639 },
  chennai: { lat: 13.0827, lon: 80.2707 },
  delhi: { lat: 28.6139, lon: 77.209 },
  'new delhi': { lat: 28.6139, lon: 77.209 },
  hyderabad: { lat: 17.385, lon: 78.4867 },
  lucknow: { lat: 26.8467, lon: 80.9462 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  chandigarh: { lat: 30.7333, lon: 76.7794 },
  'new chandigarh': { lat: 30.781, lon: 76.7276 },
  dharamsala: { lat: 32.219, lon: 76.3234 },
  guwahati: { lat: 26.1445, lon: 91.7362 },
  visakhapatnam: { lat: 17.6868, lon: 83.2185 },
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const memoryCache = new Map<string, { expiresAt: number; data: VenueWeatherState }>();

function resolveVenueCoords(venue: VenueConfig): { lat: number; lon: number } {
  const byId = STADIUM_COORDS[venue.venueId];
  if (byId) return byId;
  const cityKey = (venue.city || '').trim().toLowerCase();
  if (CITY_FALLBACK_COORDS[cityKey]) return CITY_FALLBACK_COORDS[cityKey];
  return { lat: 23.0917, lon: 72.5975 };
}

function classifyWmoWeather(
  wmoCode: number,
  cloudPct: number,
  rainMm: number,
  precipMm: number,
  humidityPct: number
): {
  condition: WeatherCondition;
  label: string;
  cloudCover: number;
  rainIntensity: number;
  fogDensity: number;
} {
  const clampedCloud = Math.max(0, Math.min(1, cloudPct / 100));
  const wetMm = Math.max(rainMm, precipMm);

  if (wmoCode >= 95) {
    return {
      condition: 'storm',
      label: 'Thunderstorm',
      cloudCover: Math.max(0.88, clampedCloud),
      rainIntensity: Math.max(0.82, Math.min(1, 0.65 + wetMm * 0.12)),
      fogDensity: 0.42,
    };
  }
  if ((wmoCode >= 61 && wmoCode <= 67) || (wmoCode >= 80 && wmoCode <= 82) || wetMm >= 1.2) {
    const heavy = wmoCode === 65 || wmoCode === 82 || wetMm >= 4.0;
    return {
      condition: 'rain',
      label: heavy ? 'Heavy Rain' : 'Rain Showers',
      cloudCover: Math.max(0.78, clampedCloud),
      rainIntensity: heavy ? 0.92 : Math.max(0.48, Math.min(0.82, 0.42 + wetMm * 0.12)),
      fogDensity: heavy ? 0.36 : 0.24,
    };
  }
  if ((wmoCode >= 51 && wmoCode <= 57) || wetMm > 0.05) {
    return {
      condition: 'drizzle',
      label: 'Light Drizzle',
      cloudCover: Math.max(0.68, clampedCloud),
      rainIntensity: 0.28,
      fogDensity: 0.2,
    };
  }
  if (wmoCode === 45 || wmoCode === 48) {
    return {
      condition: 'fog',
      label: 'Misty Haze',
      cloudCover: Math.max(0.55, clampedCloud),
      rainIntensity: 0,
      fogDensity: 0.62,
    };
  }
  if (wmoCode === 3 || clampedCloud >= 0.78) {
    return {
      condition: 'cloudy',
      label: 'Overcast',
      cloudCover: Math.max(0.78, clampedCloud),
      rainIntensity: 0,
      fogDensity: humidityPct > 80 ? 0.18 : 0.08,
    };
  }
  if (wmoCode === 2 || clampedCloud >= 0.32) {
    return {
      condition: 'partly-cloudy',
      label: 'Partly Cloudy',
      cloudCover: Math.max(0.32, Math.min(0.74, clampedCloud)),
      rainIntensity: 0,
      fogDensity: humidityPct > 82 ? 0.12 : 0.04,
    };
  }
  return {
    condition: 'clear',
    label: wmoCode === 1 ? 'Mostly Clear' : 'Clear Sky',
    cloudCover: Math.min(0.24, clampedCloud),
    rainIntensity: 0,
    fogDensity: humidityPct > 85 ? 0.08 : 0.0,
  };
}

export function getFallbackVenueWeather(venue: VenueConfig): VenueWeatherState {
  const isHillStation = Boolean(venue.hasHimalayanBackdrop);
  return {
    venueId: venue.venueId,
    city: venue.city,
    condition: isHillStation ? 'partly-cloudy' : 'clear',
    label: isHillStation ? 'Partly Cloudy' : 'Clear Sky',
    temperatureC: isHillStation ? 18 : 28,
    cloudCover: isHillStation ? 0.42 : 0.18,
    rainIntensity: 0,
    fogDensity: isHillStation ? 0.12 : 0.03,
    windSpeedKmh: isHillStation ? 11 : 9,
    humidityPct: isHillStation ? 64 : 48,
    wmoCode: isHillStation ? 2 : 0,
    isLive: false,
    fetchedAtIso: new Date().toISOString(),
  };
}

export async function fetchVenueWeather(venue: VenueConfig): Promise<VenueWeatherState> {
  const cacheKey = `pickmyview:weather:v1:${venue.venueId}`;
  const now = Date.now();

  const inMem = memoryCache.get(cacheKey);
  if (inMem && inMem.expiresAt > now) {
    return inMem.data;
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { expiresAt: number; data: VenueWeatherState };
        if (parsed && parsed.expiresAt > now && parsed.data?.venueId === venue.venueId) {
          memoryCache.set(cacheKey, parsed);
          return parsed.data;
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const { lat, lon } = resolveVenueCoords(venue);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m,precipitation,rain` +
    `&timezone=Asia%2FKolkata`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        weather_code?: number;
        cloud_cover?: number;
        wind_speed_10m?: number;
        precipitation?: number;
        rain?: number;
      };
    };
    const cur = payload.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      throw new Error('Malformed Open-Meteo response');
    }

    const wmoCode = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const cloudPct = typeof cur.cloud_cover === 'number' ? cur.cloud_cover : 20;
    const rainMm = typeof cur.rain === 'number' ? cur.rain : 0;
    const precipMm = typeof cur.precipitation === 'number' ? cur.precipitation : 0;
    const humidityPct =
      typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : 52;
    const windSpeedKmh =
      typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : 8;

    const classified = classifyWmoWeather(wmoCode, cloudPct, rainMm, precipMm, humidityPct);

    const state: VenueWeatherState = {
      venueId: venue.venueId,
      city: venue.city,
      condition: classified.condition,
      label: classified.label,
      temperatureC: Math.round(cur.temperature_2m),
      cloudCover: classified.cloudCover,
      rainIntensity: classified.rainIntensity,
      fogDensity: classified.fogDensity,
      windSpeedKmh,
      humidityPct,
      wmoCode,
      isLive: true,
      fetchedAtIso: new Date().toISOString(),
    };

    const entry = { expiresAt: now + CACHE_TTL_MS, data: state };
    memoryCache.set(cacheKey, entry);
    try {
      window.sessionStorage.setItem(cacheKey, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors
    }
    return state;
  } catch {
    return getFallbackVenueWeather(venue);
  } finally {
    window.clearTimeout(timeoutId);
  }
}
