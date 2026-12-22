#!/usr/bin/env python3
"""
PickMyView V2 Booking Backend — FastAPI + SQLite (with built-in stdlib HTTP fallback).
Runs on http://127.0.0.1:8787
Manages per-match seat locks (8-minute TTL), max-10-ticket IPL caps, and digital ticket orders.
"""

from __future__ import annotations

import json
import os
import random
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent / "pickmyview_v2.db"
HOLD_TTL_MS = 8 * 60 * 1000  # 8 minutes
MAX_TICKETS_PER_MATCH = 10
DB_LOCK = threading.Lock()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with DB_LOCK:
        conn = get_conn()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS seat_holds (
                    match_id TEXT NOT NULL,
                    seat_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    expires_at_ms INTEGER NOT NULL,
                    PRIMARY KEY (match_id, seat_id)
                );
                CREATE TABLE IF NOT EXISTS booked_seats (
                    match_id TEXT NOT NULL,
                    seat_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    booking_ref TEXT NOT NULL,
                    booked_at_iso TEXT NOT NULL,
                    PRIMARY KEY (match_id, seat_id)
                );
                CREATE TABLE IF NOT EXISTS ticket_orders (
                    booking_ref TEXT PRIMARY KEY,
                    match_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    confirmed_at_iso TEXT NOT NULL
                );
                """
            )
            conn.commit()
        finally:
            conn.close()


def _prune_expired(conn: sqlite3.Connection, now_ms: int) -> None:
    conn.execute("DELETE FROM seat_holds WHERE expires_at_ms <= ?", (now_ms,))


def _read_match_state(conn: sqlite3.Connection, match_id: str, client_id: str, now_ms: int) -> dict[str, Any]:
    _prune_expired(conn, now_ms)
    booked_rows = conn.execute(
        "SELECT seat_id FROM booked_seats WHERE match_id = ?", (match_id,)
    ).fetchall()
    hold_rows = conn.execute(
        "SELECT seat_id, client_id, expires_at_ms FROM seat_holds WHERE match_id = ?",
        (match_id,),
    ).fetchall()

    my_held: list[str] = []
    other_held: list[str] = []
    min_exp: int | None = None
    for row in hold_rows:
        if row["client_id"] == client_id:
            my_held.append(row["seat_id"])
            exp = int(row["expires_at_ms"])
            if min_exp is None or exp < min_exp:
                min_exp = exp
        else:
            other_held.append(row["seat_id"])

    return {
        "matchId": match_id,
        "bookedSeatIds": [r["seat_id"] for r in booked_rows],
        "myHeldSeatIds": my_held,
        "otherHeldSeatIds": other_held,
        "holdExpiresAtMs": min_exp if my_held else None,
        "serverTimeMs": now_ms,
    }


def op_get_state(match_id: str, client_id: str) -> dict[str, Any]:
    now_ms = int(time.time() * 1000)
    with DB_LOCK:
        conn = get_conn()
        try:
            state = _read_match_state(conn, match_id, client_id, now_ms)
            conn.commit()
            return state
        finally:
            conn.close()


def op_hold_seats(match_id: str, client_id: str, seat_ids: list[str]) -> tuple[int, dict[str, Any]]:
    now_ms = int(time.time() * 1000)
    clean_ids = list(dict.fromkeys(s for s in seat_ids if isinstance(s, str) and s.strip()))
    with DB_LOCK:
        conn = get_conn()
        try:
            _prune_expired(conn, now_ms)
            my_booked = conn.execute(
                "SELECT COUNT(*) AS c FROM booked_seats WHERE match_id = ? AND client_id = ?",
                (match_id, client_id),
            ).fetchone()["c"]
            my_held_rows = conn.execute(
                "SELECT seat_id FROM seat_holds WHERE match_id = ? AND client_id = ?",
                (match_id, client_id),
            ).fetchall()
            my_held_set = {r["seat_id"] for r in my_held_rows}
            new_requests = [s for s in clean_ids if s not in my_held_set]

            if my_booked + len(my_held_set) + len(new_requests) > MAX_TICKETS_PER_MATCH:
                return (
                    409,
                    {
                        "error": f"Maximum {MAX_TICKETS_PER_MATCH} tickets allowed per match.",
                        "state": _read_match_state(conn, match_id, client_id, now_ms),
                    },
                )

            expires_at = now_ms + HOLD_TTL_MS
            for sid in clean_ids:
                booked_hit = conn.execute(
                    "SELECT 1 FROM booked_seats WHERE match_id = ? AND seat_id = ?",
                    (match_id, sid),
                ).fetchone()
                if booked_hit:
                    continue
                other_hit = conn.execute(
                    "SELECT client_id FROM seat_holds WHERE match_id = ? AND seat_id = ?",
                    (match_id, sid),
                ).fetchone()
                if other_hit and other_hit["client_id"] != client_id:
                    continue
                conn.execute(
                    """
                    INSERT INTO seat_holds (match_id, seat_id, client_id, expires_at_ms)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(match_id, seat_id)
                    DO UPDATE SET expires_at_ms = excluded.expires_at_ms
                    """,
                    (match_id, sid, client_id, expires_at),
                )

            # Refresh expiry for all active holds of this client on this match
            conn.execute(
                "UPDATE seat_holds SET expires_at_ms = ? WHERE match_id = ? AND client_id = ?",
                (expires_at, match_id, client_id),
            )
            state = _read_match_state(conn, match_id, client_id, now_ms)
            conn.commit()
            return 200, state
        finally:
            conn.close()


def op_release_seats(match_id: str, client_id: str, seat_ids: list[str] | None) -> dict[str, Any]:
    now_ms = int(time.time() * 1000)
    with DB_LOCK:
        conn = get_conn()
        try:
            if seat_ids:
                for sid in seat_ids:
                    conn.execute(
                        "DELETE FROM seat_holds WHERE match_id = ? AND seat_id = ? AND client_id = ?",
                        (match_id, sid, client_id),
                    )
            else:
                conn.execute(
                    "DELETE FROM seat_holds WHERE match_id = ? AND client_id = ?",
                    (match_id, client_id),
                )
            state = _read_match_state(conn, match_id, client_id, now_ms)
            conn.commit()
            return state
        finally:
            conn.close()


def op_confirm_order(match_id: str, client_id: str, order_in: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(timezone.utc).isoformat()
    with DB_LOCK:
        conn = get_conn()
        try:
            _prune_expired(conn, now_ms)
            held_rows = conn.execute(
                "SELECT seat_id FROM seat_holds WHERE match_id = ? AND client_id = ?",
                (match_id, client_id),
            ).fetchall()
            held_ids = {r["seat_id"] for r in held_rows}
            req_seats = [s for s in order_in.get("seats", []) if s.get("seatId") in held_ids]

            if not req_seats:
                return (
                    400,
                    {"error": "No active held seats found to confirm. Please select seats again."},
                )

            ref = f"PMV-IPL27-{random.randint(100000, 999999)}"
            for s in req_seats:
                sid = s["seatId"]
                conn.execute(
                    """
                    INSERT OR REPLACE INTO booked_seats (match_id, seat_id, client_id, booking_ref, booked_at_iso)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (match_id, sid, client_id, ref, now_iso),
                )
                conn.execute(
                    "DELETE FROM seat_holds WHERE match_id = ? AND seat_id = ?",
                    (match_id, sid),
                )

            order_out = {
                **order_in,
                "bookingReference": ref,
                "matchId": match_id,
                "seats": req_seats,
                "totalINR": sum(int(s.get("priceINR", 0)) for s in req_seats),
                "confirmedAtIso": now_iso,
            }
            conn.execute(
                """
                INSERT INTO ticket_orders (booking_ref, match_id, client_id, payload_json, confirmed_at_iso)
                VALUES (?, ?, ?, ?, ?)
                """,
                (ref, match_id, client_id, json.dumps(order_out), now_iso),
            )
            state = _read_match_state(conn, match_id, client_id, now_ms)
            conn.commit()
            return 200, {"state": state, "order": order_out}
        finally:
            conn.close()


def op_list_tickets(client_id: str) -> list[dict[str, Any]]:
    with DB_LOCK:
        conn = get_conn()
        try:
            rows = conn.execute(
                "SELECT payload_json FROM ticket_orders WHERE client_id = ? ORDER BY confirmed_at_iso DESC",
                (client_id,),
            ).fetchall()
            return [json.loads(r["payload_json"]) for r in rows]
        finally:
            conn.close()


def op_reset_match(match_id: str, client_id: str) -> dict[str, Any]:
    now_ms = int(time.time() * 1000)
    with DB_LOCK:
        conn = get_conn()
        try:
            conn.execute("DELETE FROM seat_holds WHERE match_id = ?", (match_id,))
            conn.execute("DELETE FROM booked_seats WHERE match_id = ?", (match_id,))
            conn.execute("DELETE FROM ticket_orders WHERE match_id = ?", (match_id,))
            state = _read_match_state(conn, match_id, client_id, now_ms)
            conn.commit()
            return state
        finally:
            conn.close()


init_db()

try:
    from fastapi import FastAPI, Query, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse
    import uvicorn

    app = FastAPI(title="PickMyView V2 IPL 2027 Booking API", version="2.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health():
        return {"ok": True, "engine": "fastapi-sqlite", "ttlSeconds": HOLD_TTL_MS // 1000}

    @app.get("/api/matches/{match_id}/state")
    def match_state(match_id: str, clientId: str = Query("default")):
        return op_get_state(match_id, clientId)

    @app.post("/api/matches/{match_id}/holds")
    async def hold(match_id: str, req: Request):
        body = await req.json()
        code, payload = op_hold_seats(
            match_id, str(body.get("clientId", "default")), list(body.get("seatIds", []))
        )
        return JSONResponse(status_code=code, content=payload)

    @app.delete("/api/matches/{match_id}/holds")
    async def release(match_id: str, req: Request):
        body = await req.json()
        return op_release_seats(
            match_id,
            str(body.get("clientId", "default")),
            body.get("seatIds"),
        )

    @app.post("/api/matches/{match_id}/confirm")
    async def confirm(match_id: str, req: Request):
        body = await req.json()
        code, payload = op_confirm_order(
            match_id, str(body.get("clientId", "default")), dict(body.get("order", {}))
        )
        return JSONResponse(status_code=code, content=payload)

    @app.get("/api/tickets")
    def tickets(clientId: str = Query("default")):
        return {"orders": op_list_tickets(clientId)}

    @app.post("/api/matches/{match_id}/reset")
    async def reset(match_id: str, req: Request):
        body = await req.json() if (await req.body()) else {}
        return op_reset_match(match_id, str(body.get("clientId", "default")))

    def main():
        port = int(os.environ.get("PORT", "8787"))
        uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")

except ImportError:
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import parse_qs, urlparse

    class FallbackHandler(BaseHTTPRequestHandler):
        def _send(self, code: int, obj: Any):
            data = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _body(self) -> dict[str, Any]:
            n = int(self.headers.get("Content-Length", "0"))
            return json.loads(self.rfile.read(n).decode("utf-8")) if n > 0 else {}

        def do_OPTIONS(self):
            self._send(200, {"ok": True})

        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            cid = qs.get("clientId", ["default"])[0]
            if parsed.path == "/api/health":
                self._send(200, {"ok": True, "engine": "stdlib-sqlite", "ttlSeconds": HOLD_TTL_MS // 1000})
            elif parsed.path == "/api/tickets":
                self._send(200, {"orders": op_list_tickets(cid)})
            elif parsed.path.startswith("/api/matches/") and parsed.path.endswith("/state"):
                mid = parsed.path.split("/")[3]
                self._send(200, op_get_state(mid, cid))
            else:
                self._send(404, {"error": "Not found"})

        def do_POST(self):
            parsed = urlparse(self.path)
            body = self._body()
            cid = str(body.get("clientId", "default"))
            parts = parsed.path.split("/")
            if len(parts) >= 5 and parts[1] == "api" and parts[2] == "matches":
                mid = parts[3]
                if parts[4] == "holds":
                    code, payload = op_hold_seats(mid, cid, list(body.get("seatIds", [])))
                    self._send(code, payload)
                elif parts[4] == "confirm":
                    code, payload = op_confirm_order(mid, cid, dict(body.get("order", {})))
                    self._send(code, payload)
                elif parts[4] == "reset":
                    self._send(200, op_reset_match(mid, cid))
                else:
                    self._send(404, {"error": "Not found"})
            else:
                self._send(404, {"error": "Not found"})

        def do_DELETE(self):
            parsed = urlparse(self.path)
            body = self._body()
            parts = parsed.path.split("/")
            if len(parts) >= 5 and parts[1] == "api" and parts[2] == "matches" and parts[4] == "holds":
                self._send(200, op_release_seats(parts[3], str(body.get("clientId", "default")), body.get("seatIds")))
            else:
                self._send(404, {"error": "Not found"})

        def log_message(self, format: str, *args: Any):
            return

    def main():
        port = int(os.environ.get("PORT", "8787"))
        print(f"PickMyView V2 SQLite fallback server running on http://127.0.0.1:{port}")
        ThreadingHTTPServer(("127.0.0.1", port), FallbackHandler).serve_forever()


if __name__ == "__main__":
    main()
