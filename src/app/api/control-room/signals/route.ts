import { NextRequest, NextResponse } from 'next/server';
import { ingestSignals } from '../../../../control-room/signalIngestion.js';

// Aggregate customer-signal ingestion door. Fail-closed (503) until the
// founder arms it via CONTROL_ROOM_SIGNAL_INGESTION_ARMED=true — arming is
// her switch, never flipped by code. PII/content events reject whole.
// No persistence claim: returns aggregate cards + founder-tap suggestions.
export async function POST(request: NextRequest) {
  const armed = process.env.CONTROL_ROOM_SIGNAL_INGESTION_ARMED === 'true';
  let body: unknown = null;
  try { body = await request.json(); } catch { body = null; }
  const result = ingestSignals(body, { armed });
  const status = result.state === 'fail_closed' ? 503 : result.ok ? 200 : 400;
  return NextResponse.json(result, { status });
}
