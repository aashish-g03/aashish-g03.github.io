// Every number of §7.4 and Appendix B, in one place (plan "Shared contracts"; the mockup's values, chat-mockup.html:1191–1545).
// Rates are px/ms of event time; times are ms; lines are shares of the viewport height H or of the reading band.

/** `quick` (§7.4.3): 780 px/s, the mean over the last QUICK_WINDOW ms, counted once the window holds QUICK_MIN ms. */
export const QUICK = 0.78;
export const QUICK_WINDOW = 150;
export const QUICK_MIN = 120;
/** The speed resets after this long without visitor input (and on a glide). */
export const QUICK_RESET = 400;
/** The snap line, a share of H. */
export const SNAP = 0.3;
/** The index line and the label line, shares of the reading band (§0.3). */
export const INDEX = 0.4;
export const LABEL = 0.45;
/**
 * The typing band's end E and the answer band's end E′, shares of H, never closer than MIN_SPAN to A (§7.4.2). E′ is
 * .60 H (wow-pacing); BAND_EP is the old .40 H, kept for `?stream=40` (`pacing.ts`).
 */
export const BAND_E = 0.75;
export const BAND_EP = 0.4;
export const BAND_EP_WOW = 0.6;
/** The catch-up line (§7.4.4.1, wow-pacing): a share of H, never below E. */
export const CATCH = 0.5;
/**
 * S3: a head unit waits while its top is at or below A − IN_VIEW, the band's bottom (wholly under the band); once any of
 * it shows it plays (R7: nothing above the plate is left pending after a stop; was its whole box 24 px above A).
 */
export const IN_VIEW = 8;
/** S6 (`?flow=old` keeps the old hops): the stream's pace in characters per second, and the soft edge in letters. */
export const FLOW_RATE = 450;
export const FLOW_EDGE = 8;
/** While the stream follows the scroll, the edge closes on the scroll's target with this time constant (ms). */
export const FLOW_TAU = 120;
export const MIN_SPAN = 160;
/** Not enough room (§7.4.2): when A − MIN_SPAN is above the top chrome + NO_ROOM, a section completes as its rule crosses A. */
export const NO_ROOM = 120;
/** Idle completion (§7.4.4.6). */
export const IDLE = 600;
/** The visitor scroll that re-arms after a skip. */
export const SKIP_REARM = 40;
/** A big move (§7.4.4.2): one frame of this share of H, or a burst faster than BURST px/ms. */
export const BIG_FRAME = 0.25;
export const BURST = 2.5;
/** The touch window's tail after `touchend` (§7.4.4.9). */
export const TOUCH_TAIL = 150;
/** Timed typing, ms per character (jittered). */
export const TYPE_MS = [28, 36] as const;
/** Streaming: STREAM_WORDS words every STREAM_MS ms (jittered). */
export const STREAM_MS = [18, 35] as const;
export const STREAM_WORDS = [1, 3] as const;
/** SEND (§7.4.1): the dash, the knob's press, then the pause. */
export const SEND = { dash: 250, press: 160, after: 110 } as const;
/** The flight to the bubble, and its lift-and-fade when the bubble is below the fold. */
export const FLIGHT = 500;
export const FLIGHT_BELOW = 380;
/** The agent line's phases (§7.5). */
export const ROUTE = 340;
export const ROUTE_NO_OWNER = 650;
export const WORK = { base: 230, per: 18, max: 460 } as const;
/** The heading: before, per word, after. */
export const HEAD = { pre: 80, per: 45, post: 140 } as const;
/** Panels: open and close, the hold from the last scroll, the wait between beats. */
export const PANEL_MS = 650;
export const PANEL_HOLD = 2500;
export const PANEL_QUEUE = 900;
/** A jump's glide (the mockup's glideTo default, prep 35 ruling 1). */
export const JUMP_GLIDE = 760;
/** An asked question's glide on Home (§7.11.2 item 4): 620 ms, to its bubble this far under the sticky header. */
export const ASK_GLIDE = 620;
export const ASK_HEAD = 120;
/** FORM's glide and its clearance. */
export const FORM_GLIDE = 420;
export const FORM_CLEAR = 16;
