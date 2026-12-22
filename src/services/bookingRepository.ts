import type { SeatStatus } from '../types/venue';

export type SeatStatusMap = Record<string, SeatStatus>;

export interface BookingConfirmation {
  bookingReference: string;
  seatIds: string[];
  confirmedAtIso: string;
}

/**
 * Backend-ready async booking repository contract.
 * A future Python/FastAPI + PostgreSQL/Redis adapter can implement this interface
 * without modifying any 3D scene or UI components.
 */
export interface BookingRepository {
  fetchSeatStatuses(venueId: string, seatIds: string[]): Promise<SeatStatusMap>;
  holdSeat(venueId: string, seatId: string): Promise<SeatStatusMap>;
  releaseSeat(venueId: string, seatId: string): Promise<SeatStatusMap>;
  confirmBooking(
    venueId: string,
    seatIds: string[]
  ): Promise<{ statuses: SeatStatusMap; confirmation: BookingConfirmation }>;
  resetDemoState?(venueId: string, seatIds: string[]): Promise<SeatStatusMap>;
}
