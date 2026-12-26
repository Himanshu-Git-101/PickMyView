import type { TicketOrder } from '../types/venue';

interface MyTicketsModalProps {
  orders: TicketOrder[];
  onClose: () => void;
  onViewSeatIn3D: (order: TicketOrder) => void;
  onBrowseMatches: () => void;
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function computeEntryGate(standId: string, blockCode: string): string {
  let hash = 0;
  const key = `${standId}:${blockCode}`;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return `Gate ${(hash % 8) + 1}`;
}

function downloadTicketPass(order: TicketOrder): void {
  const firstSeat = order.seats[0];
  const gate = computeEntryGate(firstSeat?.standId ?? 'stand', firstSeat?.blockCode ?? 'A');
  const lines = [
    '====================================================',
    '            PICKMYVIEW - IPL 2027 E-PASS            ',
    '====================================================',
    `Booking Reference : ${order.bookingReference}`,
    `Status            : CONFIRMED`,
    `Match             : Match ${order.matchNumber} - ${order.matchTitle}`,
    `Date & Time       : ${order.dateTimeLabel}`,
    `Stadium           : ${order.venueName}, ${order.city}`,
    `Entry Gate        : ${gate}`,
    ...(order.attendeeName ? [`Pass Holder       : ${order.attendeeName}`] : []),
    ...(order.attendeeContact ? [`Contact           : ${order.attendeeContact}`] : []),
    '----------------------------------------------------',
    'SEATS:',
    ...order.seats.map(
      (s, idx) =>
        `  ${idx + 1}. ${s.standName} | ${s.tierName} | Block ${s.blockCode} | Row ${s.row} Seat ${s.seatNumber} (${formatINR(s.priceINR)})`
    ),
    '----------------------------------------------------',
    `Total Paid        : ${formatINR(order.totalINR)}`,
    `Issued At         : ${new Date(order.confirmedAtIso).toLocaleString('en-IN')}`,
    '====================================================',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${order.bookingReference}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Deterministic crisp inline SVG barcode matrix generated from the booking reference. */
function PassBarcode({ reference }: { reference: string }) {
  const bars: { x: number; w: number }[] = [];
  let hash = 2166136261;
  for (let i = 0; i < reference.length; i++) {
    hash ^= reference.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let x = 0;
  for (let i = 0; i < 34; i++) {
    hash = Math.imul(hash ^ (i + 17), 16777619);
    const width = ((hash >>> 0) % 3) + 1;
    if (i % 2 === 0 || ((hash >>> 2) & 1) === 1) {
      bars.push({ x, w: width });
    }
    x += width + 2;
  }

  return (
    <svg
      width={x}
      height="36"
      viewBox={`0 0 ${x} 36`}
      fill="none"
      aria-hidden="true"
      className="max-w-full"
    >
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y="0" width={b.w} height="36" fill="#111318" />
      ))}
    </svg>
  );
}

export function MyTicketsModal({
  orders,
  onClose,
  onViewSeatIn3D,
  onBrowseMatches,
}: MyTicketsModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My Tickets"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/45 p-4"
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]">
        <div className="flex items-center justify-between border-b border-[#E2E5EC] px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-[#111318]">My Tickets</h3>
            <p className="mt-0.5 text-xs text-[#5E6472]">
              {orders.length === 0
                ? 'No confirmed IPL 2027 passes yet'
                : `${orders.length} confirmed ${orders.length === 1 ? 'order' : 'orders'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#5E6472]"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F5F6F8] p-5">
          {orders.length === 0 ? (
            <div className="rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF] p-8 text-center">
              <p className="text-sm font-semibold text-[#111318]">
                Your digital match passes will appear here.
              </p>
              <p className="mt-1.5 text-xs text-[#5E6472]">
                Select any IPL 2027 match, preview your seat sightline in 3D, and confirm your booking.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowseMatches();
                }}
                className="mt-4 cursor-pointer rounded-[2px] bg-[#DC2626] px-5 py-2 text-xs font-semibold text-[#FFFFFF]"
              >
                Browse IPL 2027 Matches
              </button>
            </div>
          ) : (
            orders.map((order) => {
              const firstSeat = order.seats[0];
              const entryGate = computeEntryGate(
                firstSeat?.standId ?? 'stand',
                firstSeat?.blockCode ?? 'A'
              );
              const seatLabels = order.seats
                .map((s) => `${s.blockCode} R${s.row} S${s.seatNumber}`)
                .join(', ');
              return (
                <article
                  key={order.bookingReference}
                  className="rounded-[2px] border border-[#E2E5EC] bg-[#FFFFFF]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E5EC] bg-[#FFFFFF] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#111318]">
                        IPL 2027 &middot; Match {order.matchNumber}
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#15803D]">
                        <span className="inline-block h-1.5 w-1.5 bg-[#15803D]" />
                        Confirmed
                      </span>
                      <span className="text-[11px] font-semibold text-[#5E6472]">
                        &middot; {entryGate}
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-[#5E6472]">
                      {order.bookingReference}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[1fr_auto]">
                    <div>
                      <h4 className="text-sm font-bold text-[#111318]">
                        {order.matchTitle}
                      </h4>
                      <p className="mt-1 text-xs text-[#5E6472]">
                        {order.venueName}, {order.city} &middot; {order.dateTimeLabel}
                      </p>
                      {order.attendeeName && (
                        <p className="mt-1 text-xs font-medium text-[#111318]">
                          Holder: {order.attendeeName}
                          {order.attendeeContact ? ` (${order.attendeeContact})` : ''}
                        </p>
                      )}

                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#E2E5EC] pt-3 text-xs sm:grid-cols-3">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#5E6472]">
                            Stand &amp; Tier
                          </div>
                          <div className="mt-0.5 font-semibold text-[#111318]">
                            {firstSeat?.standName ?? 'Stadium Stand'}
                          </div>
                          <div className="text-[11px] text-[#5E6472]">
                            {firstSeat?.tierName ?? ''}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#5E6472]">
                            Seats ({order.seats.length})
                          </div>
                          <div className="font-mono-num mt-0.5 font-semibold text-[#111318]">
                            {seatLabels}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#5E6472]">
                            Total Paid
                          </div>
                          <div className="font-mono-num mt-0.5 font-bold text-[#111318]">
                            {formatINR(order.totalINR)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-start justify-between gap-2.5 border-t border-[#E2E5EC] pt-3 sm:items-end sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                      <PassBarcode reference={order.bookingReference} />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadTicketPass(order)}
                          className="cursor-pointer rounded-[2px] border border-[#E2E5EC] bg-[#F5F6F8] px-2.5 py-1.5 text-xs font-semibold text-[#111318]"
                        >
                          Download Pass
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewSeatIn3D(order)}
                          className="cursor-pointer rounded-[2px] border border-[#111318] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111318]"
                        >
                          View in 3D
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
