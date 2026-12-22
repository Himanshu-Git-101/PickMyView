import type {
  BookingConfirmation,
  BookingRepository,
  SeatStatusMap,
} from './bookingRepository';
import type { SeatStatus } from '../types/venue';

const STORAGE_KEY_PREFIX = 'pickmyview:v1:bookings:';

/**
 * Deterministic hash (FNV-1a 32-bit) for repeatable initial stadium occupancy.
 * ~25% 'booked', ~5% 'held_by_other', ~70% 'available'.
 */
function deterministicUnitFloat(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function generateInitialStatuses(seatIds: string[]): SeatStatusMap {
  const map: SeatStatusMap = {};
  for (const id of seatIds) {
    const r = deterministicUnitFloat(`nms-v1:${id}`);
    let status: SeatStatus = 'available';
    if (r < 0.25) {
      status = 'booked';
    } else if (r < 0.3) {
      status = 'held_by_other';
    }
    map[id] = status;
  }
  return map;
}

export class LocalBookingRepository implements BookingRepository {
  private getStorageKey(venueId: string): string {
    return `${STORAGE_KEY_PREFIX}${venueId}`;
  }

  private readMap(venueId: string, seatIds?: string[]): SeatStatusMap {
    const key = this.getStorageKey(venueId);
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as SeatStatusMap;
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {
      // Fallback to deterministic seed if localStorage is unavailable or corrupt
    }

    const seeded = generateInitialStatuses(seatIds ?? []);
    this.writeMap(venueId, seeded);
    return seeded;
  }

  private writeMap(venueId: string, map: SeatStatusMap): void {
    try {
      window.localStorage.setItem(this.getStorageKey(venueId), JSON.stringify(map));
    } catch {
      // Ignore quota errors in restricted browser contexts
    }
  }

  async fetchSeatStatuses(venueId: string, seatIds: string[]): Promise<SeatStatusMap> {
    const existing = this.readMap(venueId, seatIds);
    let mutated = false;
    for (const id of seatIds) {
      if (!existing[id]) {
        const r = deterministicUnitFloat(`nms-v1:${id}`);
        existing[id] = r < 0.25 ? 'booked' : r < 0.3 ? 'held_by_other' : 'available';
        mutated = true;
      }
    }
    if (mutated) {
      this.writeMap(venueId, existing);
    }
    return { ...existing };
  }

  async holdSeat(venueId: string, seatId: string): Promise<SeatStatusMap> {
    const map = this.readMap(venueId);
    const current = map[seatId] ?? 'available';
    if (current !== 'available') {
      throw new Error(`Seat ${seatId} is currently ${current} and cannot be held.`);
    }
    map[seatId] = 'held_by_me';
    this.writeMap(venueId, map);
    return { ...map };
  }

  async releaseSeat(venueId: string, seatId: string): Promise<SeatStatusMap> {
    const map = this.readMap(venueId);
    if (map[seatId] === 'held_by_me') {
      map[seatId] = 'available';
      this.writeMap(venueId, map);
    }
    return { ...map };
  }

  async confirmBooking(
    venueId: string,
    seatIds: string[]
  ): Promise<{ statuses: SeatStatusMap; confirmation: BookingConfirmation }> {
    const map = this.readMap(venueId);
    const confirmed: string[] = [];
    for (const id of seatIds) {
      if (map[id] === 'held_by_me') {
        map[id] = 'booked';
        confirmed.push(id);
      }
    }
    this.writeMap(venueId, map);
    const refNumber = Math.floor(100000 + Math.random() * 900000);
    return {
      statuses: { ...map },
      confirmation: {
        bookingReference: `PMV-NMS-${refNumber}`,
        seatIds: confirmed,
        confirmedAtIso: new Date().toISOString(),
      },
    };
  }

  async resetDemoState(venueId: string, seatIds: string[]): Promise<SeatStatusMap> {
    const seeded = generateInitialStatuses(seatIds);
    this.writeMap(venueId, seeded);
    return { ...seeded };
  }
}

export const localBookingRepository = new LocalBookingRepository();
