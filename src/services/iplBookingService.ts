import type {
  IplMatchFixture,
  SeatStatus,
  TicketOrder,
} from '../types/venue';
import type { SeatStatusMap } from './bookingRepository';

const CLIENT_ID_KEY = 'pickmyview:v2:client-id';
const DELTAS_KEY = 'pickmyview:v2:deltas';
const TICKETS_KEY = 'pickmyview:v2:tickets';
export const HOLD_TTL_MS = 8 * 60 * 1000;
export const MAX_TICKETS_PER_MATCH = 10;

export interface MatchDeltaState {
  matchId: string;
  bookedSeatIds: string[];
  myHeldSeatIds: string[];
  otherHeldSeatIds: string[];
  holdExpiresAtMs: number | null;
  engine: 'fastapi-sqlite' | 'sparse-local';
}

function getClientId(): string {
  try {
    let cid = window.localStorage.getItem(CLIENT_ID_KEY);
    if (!cid) {
      cid = `fan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(CLIENT_ID_KEY, cid);
    }
    return cid;
  } catch {
    return 'fan-local';
  }
}

function deterministicUnitFloat(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

/** Zero-storage deterministic baseline seat occupancy per IPL 2027 fixture. */
export function getBaselineSeatStatus(
  matchId: string,
  seatId: string,
  isMarquee = false
): SeatStatus {
  const r = deterministicUnitFloat(`ipl2027:${matchId}:${seatId}`);
  const bookedCutoff = isMarquee ? 0.34 : 0.25;
  const heldCutoff = bookedCutoff + 0.05;
  if (r < bookedCutoff) return 'booked';
  if (r < heldCutoff) return 'held_by_other';
  return 'available';
}

export function buildSeatStatusMap(
  matchId: string,
  seatIds: string[],
  delta: MatchDeltaState,
  isMarquee = false
): SeatStatusMap {
  const bookedSet = new Set(delta.bookedSeatIds);
  const myHeldSet = new Set(delta.myHeldSeatIds);
  const otherHeldSet = new Set(delta.otherHeldSeatIds);
  const map: SeatStatusMap = {};

  for (const id of seatIds) {
    if (bookedSet.has(id)) {
      map[id] = 'booked';
    } else if (myHeldSet.has(id)) {
      map[id] = 'held_by_me';
    } else if (otherHeldSet.has(id)) {
      map[id] = 'held_by_other';
    } else {
      map[id] = getBaselineSeatStatus(matchId, id, isMarquee);
    }
  }
  return map;
}

/** Ultra-fast approximate availability count for 74-match HomePage cards (zero seat array allocation). */
export function estimateAvailableForMatch(
  match: IplMatchFixture,
  capacityBenchmark: number
): number {
  const ratio = match.isMarquee ? 0.61 : 0.7;
  const jitter = deterministicUnitFloat(`avail:${match.matchId}`) * 0.06 - 0.03;
  const raw = Math.round((capacityBenchmark * Math.max(0.28, ratio + jitter)) / 100) * 100;
  return Math.max(120, raw);
}

type LocalDeltasStore = Record<
  string,
  { booked: string[]; myHeld: string[]; expiresAtMs: number | null }
>;

function readLocalDeltas(): LocalDeltasStore {
  try {
    const raw = window.localStorage.getItem(DELTAS_KEY);
    return raw ? (JSON.parse(raw) as LocalDeltasStore) : {};
  } catch {
    return {};
  }
}

function writeLocalDeltas(store: LocalDeltasStore): void {
  try {
    window.localStorage.setItem(DELTAS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalTickets(): TicketOrder[] {
  try {
    const raw = window.localStorage.getItem(TICKETS_KEY);
    return raw ? (JSON.parse(raw) as TicketOrder[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTickets(orders: TicketOrder[]): void {
  try {
    window.localStorage.setItem(TICKETS_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage quota errors
  }
}

let cachedBackendOnline: boolean | null = null;
let lastProbeMs = 0;

/**
 * Probes `/api/health` cleanly and verifies actual JSON response (never fooled by
 * static SPA `index.html` 200 fallbacks on Vercel, Netlify, or Cloudflare Pages).
 * On static hosts, caches offline status for the entire session so bookings run at 0ms latency.
 */
async function isBackendReachable(): Promise<boolean> {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // On deployed static domains without an explicit API override, lock to instant local mode after 1 probe
  if (cachedBackendOnline === false && !isLocalHost) {
    return false;
  }

  const now = Date.now();
  if (cachedBackendOnline !== null && now - lastProbeMs < 30000) {
    return cachedBackendOnline;
  }
  lastProbeMs = now;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 400);
  try {
    const res = await fetch('/api/health', {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      const payload = await res.json();
      cachedBackendOnline = Boolean(payload && payload.ok !== false);
    } else {
      cachedBackendOnline = false;
    }
  } catch {
    cachedBackendOnline = false;
  } finally {
    window.clearTimeout(timer);
  }
  return Boolean(cachedBackendOnline);
}

function getLocalDelta(matchId: string): MatchDeltaState {
  const store = readLocalDeltas();
  const entry = store[matchId] ?? { booked: [], myHeld: [], expiresAtMs: null };
  const now = Date.now();
  if (entry.expiresAtMs && entry.expiresAtMs <= now) {
    entry.myHeld = [];
    entry.expiresAtMs = null;
    store[matchId] = entry;
    writeLocalDeltas(store);
  }
  return {
    matchId,
    bookedSeatIds: entry.booked,
    myHeldSeatIds: entry.myHeld,
    otherHeldSeatIds: [],
    holdExpiresAtMs: entry.myHeld.length > 0 ? entry.expiresAtMs : null,
    engine: 'sparse-local',
  };
}

export async function fetchMatchDeltaState(matchId: string): Promise<MatchDeltaState> {
  const clientId = getClientId();
  if (await isBackendReachable()) {
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(matchId)}/state?clientId=${encodeURIComponent(clientId)}`
      );
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const data = await res.json();
        return {
          ...data,
          engine: 'fastapi-sqlite',
        };
      }
      cachedBackendOnline = false;
    } catch {
      cachedBackendOnline = false;
    }
  }
  return getLocalDelta(matchId);
}

export async function holdMatchSeats(
  matchId: string,
  seatIds: string[]
): Promise<{ delta: MatchDeltaState; error?: string }> {
  const clientId = getClientId();
  if (await isBackendReachable()) {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, seatIds }),
      });
      if ((res.headers.get('content-type') ?? '').includes('application/json')) {
        const data = await res.json();
        if (res.ok) {
          return { delta: { ...data, engine: 'fastapi-sqlite' } };
        }
        return {
          delta: { ...(data.state ?? getLocalDelta(matchId)), engine: 'fastapi-sqlite' },
          error: data.error,
        };
      }
      cachedBackendOnline = false;
    } catch {
      cachedBackendOnline = false;
    }
  }

  const store = readLocalDeltas();
  const entry = store[matchId] ?? { booked: [], myHeld: [], expiresAtMs: null };
  if (entry.expiresAtMs && entry.expiresAtMs <= Date.now()) {
    entry.myHeld = [];
    entry.expiresAtMs = null;
  }
  const bookedSet = new Set(entry.booked);
  const heldSet = new Set(entry.myHeld);
  const fresh = seatIds.filter(
    (id) =>
      !bookedSet.has(id) &&
      !heldSet.has(id) &&
      getBaselineSeatStatus(matchId, id) === 'available'
  );
  if (fresh.length === 0 && seatIds.every((id) => bookedSet.has(id))) {
    return {
      delta: getLocalDelta(matchId),
      error: 'Selected seat is already booked.',
    };
  }
  if (bookedSet.size + heldSet.size + fresh.length > MAX_TICKETS_PER_MATCH) {
    return {
      delta: getLocalDelta(matchId),
      error: `Maximum ${MAX_TICKETS_PER_MATCH} tickets allowed per match.`,
    };
  }
  fresh.forEach((id) => heldSet.add(id));
  entry.myHeld = Array.from(heldSet);
  entry.expiresAtMs = entry.myHeld.length > 0 ? Date.now() + HOLD_TTL_MS : null;
  store[matchId] = entry;
  writeLocalDeltas(store);
  return { delta: getLocalDelta(matchId) };
}

export async function releaseMatchSeats(
  matchId: string,
  seatIds?: string[]
): Promise<MatchDeltaState> {
  const clientId = getClientId();
  if (await isBackendReachable()) {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/holds`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, seatIds }),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        return { ...(await res.json()), engine: 'fastapi-sqlite' };
      }
      cachedBackendOnline = false;
    } catch {
      cachedBackendOnline = false;
    }
  }

  const store = readLocalDeltas();
  const entry = store[matchId] ?? { booked: [], myHeld: [], expiresAtMs: null };
  if (seatIds && seatIds.length > 0) {
    const drop = new Set(seatIds);
    entry.myHeld = entry.myHeld.filter((id) => !drop.has(id));
  } else {
    entry.myHeld = [];
  }
  entry.expiresAtMs = entry.myHeld.length > 0 ? entry.expiresAtMs : null;
  store[matchId] = entry;
  writeLocalDeltas(store);
  return getLocalDelta(matchId);
}

export async function confirmMatchTicketOrder(
  orderInput: Omit<TicketOrder, 'bookingReference' | 'confirmedAtIso'>
): Promise<{ delta: MatchDeltaState; order: TicketOrder }> {
  const clientId = getClientId();
  let backendOrder: TicketOrder | null = null;
  let backendDelta: MatchDeltaState | null = null;

  if (await isBackendReachable()) {
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(orderInput.matchId)}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId, order: orderInput }),
        }
      );
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const data = await res.json();
        backendDelta = { ...data.state, engine: 'fastapi-sqlite' };
        backendOrder = data.order as TicketOrder;
      } else {
        cachedBackendOnline = false;
      }
    } catch {
      cachedBackendOnline = false;
    }
  }

  // Always mirror confirmed orders & booked seats into localStorage as well so
  // tickets persist seamlessly even if the user later opens the static build offline
  const store = readLocalDeltas();
  const entry = store[orderInput.matchId] ?? { booked: [], myHeld: [], expiresAtMs: null };
  const confirmedIds = orderInput.seats.map((s) => s.seatId);
  entry.booked = Array.from(new Set([...entry.booked, ...confirmedIds]));
  entry.myHeld = [];
  entry.expiresAtMs = null;
  store[orderInput.matchId] = entry;
  writeLocalDeltas(store);

  const order: TicketOrder = backendOrder ?? {
    ...orderInput,
    bookingReference: `PMV-IPL27-${Math.floor(100000 + Math.random() * 900000)}`,
    confirmedAtIso: new Date().toISOString(),
  };
  const existing = readLocalTickets().filter(
    (t) => t.bookingReference !== order.bookingReference
  );
  writeLocalTickets([order, ...existing]);

  return {
    delta: backendDelta ?? getLocalDelta(orderInput.matchId),
    order,
  };
}

export async function fetchAllTicketOrders(): Promise<TicketOrder[]> {
  const clientId = getClientId();
  const localOrders = readLocalTickets();
  if (await isBackendReachable()) {
    try {
      const res = await fetch(`/api/tickets?clientId=${encodeURIComponent(clientId)}`);
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data.orders)) {
          const merged = new Map<string, TicketOrder>();
          for (const o of data.orders as TicketOrder[]) merged.set(o.bookingReference, o);
          for (const o of localOrders) {
            if (!merged.has(o.bookingReference)) merged.set(o.bookingReference, o);
          }
          return Array.from(merged.values());
        }
      }
      cachedBackendOnline = false;
    } catch {
      cachedBackendOnline = false;
    }
  }
  return localOrders;
}

export async function resetMatchDeltaState(matchId: string): Promise<MatchDeltaState> {
  const clientId = getClientId();
  if (await isBackendReachable()) {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const store = readLocalDeltas();
        delete store[matchId];
        writeLocalDeltas(store);
        writeLocalTickets(readLocalTickets().filter((t) => t.matchId !== matchId));
        return { ...(await res.json()), engine: 'fastapi-sqlite' };
      }
      cachedBackendOnline = false;
    } catch {
      cachedBackendOnline = false;
    }
  }

  const store = readLocalDeltas();
  delete store[matchId];
  writeLocalDeltas(store);
  writeLocalTickets(readLocalTickets().filter((t) => t.matchId !== matchId));
  return getLocalDelta(matchId);
}
