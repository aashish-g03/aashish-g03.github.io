// The wow-pacing switches (owner, 2026-11-29 and 2026-11-30; §7.4.8): dev and compare toggles only. With no query the
// page runs the owner's defaults (catch=1 catchflight=1 chain=1 stream=60 s3=1 rate=450 edge=1, the stream a flow of
// letters); the tests use a switch as their control. `?wow=0` turns every boolean off and E′ back to .40 H, and a named
// switch still overrides it (`?wow=0&chain=1`). Read from `location.search` when asked, so a reload with a new query
// takes effect; the hash and the page's own history writes keep the query (`replaceHash`).
//   ?catch=0|1   the catch-up line: a pending unit is written at once as it crosses mid-screen, at any speed (§7.4.4.1)
//   ?catchflight=0|1  0: a question's SEND and flight finish before the catch-up line writes its section (default 1: cut)
//   ?chain=0|1   the short chain on scripted sections after the first: agent line final at SEND, heading rises in flight
//   ?stream=40|60  where the answer's scroll-linked stream ends, as a percentage of H (E′, §7.4.2)
//   ?s3=0|1      a stopped reader's question waits typed until its bubble and heading are in view (smoothness S3)
//   ?rate=N      the stream's pace in characters per second (default 450), timed and as the floor while scrolling
//   ?edge=0|1    the stream's soft leading edge: ~8 letters fading 0 → 1 (0: a hard edge)

import { BAND_EP, BAND_EP_WOW, FLOW_RATE } from './lines';

export type Pacing = {
  catch: boolean;
  catchflight: boolean;
  chain: boolean;
  stream: number;
  s3: boolean;
  rate: number;
  edge: boolean;
};

export function pacing(search: string = typeof location === 'undefined' ? '' : location.search): Pacing {
  const q = new URLSearchParams(search);
  const all = q.get('wow') !== '0';
  const flag = (k: string) => {
    const v = q.get(k);
    return v === '1' ? true : v === '0' ? false : all;
  };
  const s = Number(q.get('stream'));
  return {
    catch: flag('catch'),
    // Not part of the wow set: `?wow=0` leaves it on (the catch-up line is off there anyway).
    catchflight: q.get('catchflight') !== '0',
    chain: flag('chain'),
    stream: s === 40 ? BAND_EP : s === 60 ? BAND_EP_WOW : all ? BAND_EP_WOW : BAND_EP,
    s3: flag('s3'),
    rate: rateOf(q.get('rate')),
    edge: flag('edge'),
  };
}

/** Characters per second: 450 by default, kept within 50–5000. */
function rateOf(v: string | null): number {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 ? Math.min(5000, Math.max(50, n)) : FLOW_RATE;
}
