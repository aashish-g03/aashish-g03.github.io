// The composer's DOM wiring (§7.6): page events become machine events, and the controls' own behaviour (§7.6.2,
// §7.6.3): the knob's labels and arming, SUGGEST/TOPIC, EMAIL, "–"/"Close form", "Write a message", the focus moves,
// the traces and the placeholder. All of it is in the engine (owner ruling C, 2026-11-15); only the FORM's send
// (`composer-send.ts`, with EmailJS) loads on first use: FORM opening, or SEND. The machine
// (`src/lib/composer/machine.ts`) is the only writer of the composer's state. Every string comes from
// `site.contactUnit` (§9.2); the trace's text is the engine's own, set with `textContent`.
import { contactUnit as cu, email, emailjs } from '@/content/contact-unit';
import type { ComposerEvent, Machine, Unsubscribe } from '@/lib/composer/types';
import type { Fields } from '@/lib/contact';
import { validate } from '@/lib/contact-valid';
import { openMailto } from '@/lib/mailto';
import { bindPress } from '@/lib/press-dom';
import { local } from '@/lib/safe-storage';
import { track } from '@/lib/track';
import { emit } from '@/lib/v3-events';
import { removeEngAttr, setEngAttr, setEngStyle } from './dom';
import { inTouchWindow, isGliding, register, request, scrollOwn } from './frame';
import { afterRestore, type Mount } from './module';
import { use } from './services';

/** The composer machine service (provided by main.ts). */
export function machine(): Machine {
  return use('machine');
}

// ---- the ask channel (Task 46 registers the handler and calls `markAsked`) ----
/** `from`: the field's box as it held the question, before it was cleared (where an answer's question flies from). */
export type AskHandler = (q: string, from: DOMRect | null) => void;
const askers = new Set<AskHandler>();
/** Called with the question on Enter, or on SEND in PLATE, with a non-empty field. The field is cleared first. */
export function onAsk(fn: AskHandler): Unsubscribe {
  askers.add(fn);
  return () => void askers.delete(fn);
}

/** The send path (`composer-send.ts`): loaded on first use, FORM opening or SEND, then kept for the document. */
type SendModule = typeof import('./composer-send');
let sendMod: SendModule | null = null;
let sendLoad: Promise<SendModule> | null = null;
const loadSend = (): Promise<SendModule> =>
  (sendLoad ??= import('./composer-send').then(
    (mod) => (sendMod = mod),
    (err) => {
      sendLoad = null; // the next SEND tries again
      throw err;
    },
  ));

/** The live mount's own API, or none. */
let live: {
  markAsked(): void;
  setTrace(text: string, quiet?: boolean): void;
  confirm(text: string): void;
  beatTyping(): void;
} | null = null;

const SEEN = 'v3.seenNote';
const KEYS = ['name', 'email', 'message'] as const;

/**
 * The visitor asked their first question (§7.5, §7.6.3): the placeholder becomes "Ask a follow-up" and the first-visit
 * note is never shown again (`v3.seenNote`).
 */
export function markAsked(): void {
  local.set(SEEN, '1');
  live?.markAsked();
}

/**
 * Writes the trace line (Task 46: "› last: <agent> · …", "› no agent owns this · asking a human"). `quiet`: the write is
 * not announced (the trace is no live region while it lands; bffix item 1), for a change that says nothing new.
 */
export function setTrace(text: string, quiet = false): void {
  live?.setTrace(text, quiet);
}

/** A confirmation trace ("copied", "link copied", "starter k of n"): back to the idle trace after 2.4 s (polish U13). */
export function confirmTrace(text: string): void {
  live?.confirm(text);
}

/**
 * Says `text` once through the page's polite region (Composer's `announce` node), which no composer state hides: the
 * trace is hidden in FORM, so what must be heard there (an inline mailto's copy; Task 47's "asking a human") goes here,
 * and only here, so nothing is heard twice (CP10 I5). The node is React's and empty: written only after hydration.
 */
export function announce(text: string): void {
  const el = document.querySelector<HTMLElement>('[data-testid=announce]');
  if (!el || document.documentElement.getAttribute('data-hydrated') !== '1') return;
  if (el.textContent !== text) {
    el.textContent = text;
    return;
  }
  // The same words again are a new announcement: cleared, then written in the next frame.
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = text;
  });
}

/** A beat starts typing: a confirmation still showing goes back to the idle trace at once (polish U13). */
export function beatTyping(): void {
  live?.beatTyping();
}

/** EMAIL's copied state (owner): the lit dot, COPIED and, in FORM, the trace over the hint; a failure stays to be read. */
const COPY_MS = 1500;
const COPY_FAIL_MS = 6000;

/** How long a confirmation trace stays, and its fade out and in (polish U13). */
const CONFIRM_MS = 2400;
const CONFIRM_FADE = 160;
/** A quiet trace write stays out of the live region this long: past the accessibility tree's next update. */
const MUTE_MS = 500;

/** Resolves once React has hydrated: the trace is React's empty node, so the engine fills it only after that. */
function whenHydrated(signal: AbortSignal, fn: () => void): void {
  const html = document.documentElement;
  if (html.getAttribute('data-hydrated') === '1') return fn();
  const mo = new MutationObserver(() => {
    if (html.getAttribute('data-hydrated') !== '1') return;
    mo.disconnect();
    fn();
  });
  mo.observe(html, { attributes: true, attributeFilter: ['data-hydrated'] });
  signal.addEventListener('abort', () => mo.disconnect());
}

export const mount: Mount = (doc) => {
  const root = doc.querySelector<HTMLElement>('[data-testid=composer]');
  if (!root) return () => {};
  const m = machine();
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const field = $<HTMLInputElement>('[data-testid=ask-field]');
  const knob = $<HTMLButtonElement>('[data-testid=knob]');
  const keyLeft = $<HTMLButtonElement>('[data-testid=key-left]');
  const keyEmail = $<HTMLButtonElement>('[data-testid=key-email]');
  const minb = $<HTMLButtonElement>('[data-testid=minimise]');
  const traceEl = $<HTMLElement>('[data-testid=trace]');
  /** The starter keys (ask bar A): in PLATE with the field empty, or holding one of them. */
  const starterKeys = [...root.querySelectorAll<HTMLButtonElement>('[data-starter]')];
  /** Their row, and how many of them it shows (batch F item 8: the longest prefix that fits whole, `fitStarters`). */
  const stk = $<HTMLElement>('.stk');
  let shownStarters = starterKeys.length;
  /** The wide FORM's topic keys (ask bar A), in step with TOPIC. */
  const topicKeys = [...root.querySelectorAll<HTMLButtonElement>('[data-topic-key]')];
  // The FORM (§7.6.6): its three fields, in validation order, and the header's inline reason (`role="alert"`).
  const formEls = {
    name: $<HTMLInputElement>('[data-testid=form-name]'),
    email: $<HTMLInputElement>('[data-testid=form-email]'),
    message: $<HTMLTextAreaElement>('[data-testid=form-message]'),
  };
  const cerr = $<HTMLElement>('.cerr');
  const ac = new AbortController();
  const opts = { signal: ac.signal };
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  /** The state the visitor sees: HIDDEN keeps `data-state` at the state underneath. */
  const shown = () => (root.getAttribute('data-state') ?? 'bar') as 'bar' | 'plate' | 'form';
  const filled = () => !!field?.value.trim();

  // ---- the trace ----
  // `v3.seenNote`: the visitor has asked before (`markAsked`).
  let noted = local.get(SEEN) === '1';
  let hydrated = false;
  let pending: string | null = null;
  let pendingErr: string | null = null;
  const idle = () => (noted ? cu.trace.nextIdle : cu.trace.firstIdle);
  /** Bumped by every trace write: a confirmation's revert runs only if nothing has written since. */
  let gen = 0;
  let confirming = false;
  /**
   * A quiet write (bffix item 1): the trace stops being a live region (`aria-live="off"`) while its text changes, and is
   * polite again MUTE_MS later, or at once before the next write, which is heard as usual.
   */
  let muted: ReturnType<typeof setTimeout> | null = null;
  const unmute = () => {
    if (muted === null || !traceEl) return;
    clearTimeout(muted);
    timers.delete(muted);
    muted = null;
    removeEngAttr(traceEl, 'aria-live');
    traceEl.setAttribute('aria-live', 'polite');
  };
  const trace = (text: string, quiet = false) => {
    if (!traceEl) return;
    gen++;
    confirming = false;
    if (traceEl.hasAttribute('data-fade')) removeEngAttr(traceEl, 'data-fade');
    if (!hydrated) {
      pending = text;
      return;
    }
    unmute();
    if (traceEl.textContent === text) return;
    if (quiet) {
      setEngAttr(traceEl, 'aria-live', 'off');
      muted = setTimeout(unmute, MUTE_MS);
      timers.add(muted);
    }
    traceEl.textContent = text;
  };
  /** The trace the current moment shows when nothing has just happened (§7.6.3). */
  const idleNow = () => (shown() === 'form' ? cu.trace.formIdle : filled() ? filledTrace() : idle());
  /**
   * A confirmation: after 2.4 s it fades out (160 ms), swaps to the idle trace and fades in (polish U13); any later write
   * (the next input, an error, a send result) replaces it first. Reduced motion swaps with no fade.
   */
  const confirm = (text: string) => {
    trace(text);
    confirming = true;
    const mine = gen;
    later(() => {
      if (gen !== mine || !traceEl) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void trace(idleNow());
      setEngAttr(traceEl, 'data-fade', '');
      later(() => {
        if (gen === mine) trace(idleNow());
      }, CONFIRM_FADE);
    }, CONFIRM_MS);
  };
  /** The inline reason: React renders `.cerr` empty, so (like the trace) it is written only after hydration. */
  const reason = (text: string) => {
    if (!cerr) return;
    if (!hydrated) {
      pendingErr = text;
      return;
    }
    if (cerr.textContent !== text) cerr.textContent = text;
  };
  whenHydrated(ac.signal, () => {
    hydrated = true;
    trace(pending ?? (shown() === 'form' ? cu.trace.formIdle : idle()));
    if (pendingErr !== null) reason(pendingErr);
  });

  const fieldsNow = (): Fields => ({
    name: formEls.name?.value ?? '',
    email: formEls.email?.value ?? '',
    message: formEls.message?.value ?? '',
  });

  // ---- labels and arming, from the state shown (§7.6.3) ----
  // Seeded from the root, so a re-mount keeps the topic TOPIC chose (the root's data-topic outlives a mount).
  let topic = Number(root.dataset.topic ?? 0) || 0;
  // An index past the list (batch F item 4 dropped one) means the first, on the root too: the header's CSS shows the
  // topic the root names, so a stale one showed "about · " with nothing after it (bffix item 6).
  if (!cu.topics[topic]) {
    topic = 0;
    root.setAttribute('data-topic', '0');
  }
  let starter = -1;
  /**
   * A touch press filled the field and left it unfocused (batch F item 9: no on-screen keyboard): until the visitor
   * focuses or types in it, its trace says press ASK, as SUGGEST's does, not Enter.
   */
  let tapFill = false;
  const filledTrace = () => (tapFill ? cu.trace.starter(starter + 1, shownStarters) : cu.trace.filled);
  /** The last pointerdown's pointer type, for the click that follows it (batch F item 9). */
  let downType = '';
  let was = shown();
  const setAttr = (el: Element | null, name: string, v: string) => {
    if (el && el.getAttribute(name) !== v) el.setAttribute(name, v);
  };
  let sending = false;
  let synced = false;
  /**
   * The send's state on the root (`data-send`): sending, then its result; `idle` once the visitor edits or the FORM
   * opens or closes. CSS shows the trace in FORM only for a send state (lead ruling: §7.6.6's result is seen).
   */
  const setSend = (v: 'idle' | 'sending' | 'sent' | 'failed' | 'throttled' | 'timeout') => setAttr(root, 'data-send', v);
  const formValid = () => !Object.keys(validate(fieldsNow(), cu.invalid)).length;
  const sync = () => {
    const s = shown();
    const form = s === 'form';
    setAttr(knob, 'aria-label', s === 'bar' ? cu.aria.ask : s === 'plate' ? cu.aria.askPlate : cu.aria.send);
    setAttr(minb, 'aria-label', form ? cu.aria.closeForm : cu.aria.minimise);
    // EMAIL's hint is PLATE's: a morph away under a still pointer fires no pointerleave, so it goes here (raskbar M-5).
    if (s !== 'plate' && root.hasAttribute('data-hint')) removeEngAttr(root, 'data-hint');
    setAttr(minb, 'aria-expanded', String(s !== 'bar'));
    setAttr(keyLeft, 'aria-label', form ? cu.aria.topic(cu.topics[topic]) : cu.aria.suggest);
    knob?.toggleAttribute('data-armed', form ? formValid() : filled());
    // The starter keys show while the field is empty or holds a starter as pressed (that key reads pressed).
    const at = cu.starters.indexOf((field?.value.trim() ?? '') as (typeof cu.starters)[number]);
    const keysOn = !!field && (!filled() || at >= 0);
    if (keysOn !== root.hasAttribute('data-keys')) {
      if (keysOn) setEngAttr(root, 'data-keys', '');
      else removeEngAttr(root, 'data-keys');
    }
    starterKeys.forEach((k, i) => setAttr(k, 'aria-pressed', String(i === at)));
    topicKeys.forEach((k, i) => setAttr(k, 'aria-pressed', String(i === topic)));
    if (s !== was && (form || was === 'form')) {
      if (!sending) setSend('idle');
      trace(form ? cu.trace.formIdle : idle());
    }
    // FORM opening (or a mount in FORM) fetches the send path ahead of SEND; a failure here is retried by SEND.
    if (form && (s !== was || !synced) && !sendMod) loadSend().catch(() => {});
    synced = true;
    was = s;
  };

  const focusLater = (el: HTMLElement | null) =>
    requestAnimationFrame(() => {
      if (!ac.signal.aborted) el?.focus({ preventScroll: true });
    });
  /** A short pressed look on a click (mockup :1781), for presses the pointer or Space don't hold. */
  const down = (el: HTMLElement) => {
    el.classList.add('down');
    later(() => el.classList.remove('down'), 90);
  };
  /** The mockup's order (:1775): note the field's box, clear it, re-arm, then hand the question on. */
  const ask = (q: string) => {
    const from = field?.getBoundingClientRect() ?? null;
    if (field) field.value = '';
    m.dispatch({ t: 'input', value: '' });
    sync();
    for (const fn of [...askers]) {
      try {
        fn(q, from);
      } catch (err) {
        console.error('[v3] ask handler failed', err);
      }
    }
  };

  const onKnob = () => {
    const s = shown();
    if (s === 'bar') {
      m.dispatch({ t: 'knob' });
      focusLater(field);
    } else if (s === 'plate') {
      if (filled()) ask(field!.value.trim());
      else {
        trace(cu.trace.typeFirst);
        focusLater(field);
      }
    } else if (s === 'form') return onSend();
    sync();
  };

  // ---- SEND in FORM (§7.6.6) ----
  /**
   * Checked at the press, in the press's own task: an invalid form gets its marks and focus at once and loads nothing;
   * a valid one is sent as it stood at the press, whenever the send path arrives. Every SEND while one is in flight
   * (or waiting for the send path) is ignored: the guard is set before anything awaits.
   */
  const onSend = () => {
    if (sending) return;
    // The send's 10 s deadline counts from the press.
    const since = performance.now();
    const f = fieldsNow();
    const errors = validate(f, cu.invalid);
    for (const k of KEYS) formEls[k]?.removeAttribute('aria-invalid');
    const bad = KEYS.find((k) => errors[k]);
    if (bad) {
      const why = errors[bad]!;
      // The reason shows in the header's alert (role="alert") and the field is ringed; FORM hides an idle trace.
      setSend('idle');
      formEls[bad]?.setAttribute('aria-invalid', 'true');
      reason(why);
      trace(cu.trace.invalid(why));
      formEls[bad]?.focus();
      return;
    }
    sending = true;
    reason('');
    setSend('sending');
    trace(cu.trace.sending);
    // The topic is the root's data-topic (TOPIC writes it; none means the first).
    const t = cu.topics[Number(root.getAttribute('data-topic') ?? 0)] ?? cu.topics[0];
    void (async () => {
      const mod = sendMod ?? (await loadSend().catch(() => null));
      if (ac.signal.aborted) return;
      if (!mod) {
        // The send path failed to load: nothing degrades, the draft stays, and the address is the way out.
        sending = false;
        setSend('failed');
        trace(cu.trace.failed(email));
        return sync();
      }
      await mod.send(
        {
          els: formEls,
          cu,
          email,
          keys: emailjs,
          store: local,
          topic: t,
          since,
          signal: ac.signal,
          trace,
          setSend,
          sent: () => {
            m.dispatch({ t: 'sent' });
            // GA (owner, Dec 6): the topic's name only, a closed set; never a field's text.
            track('form_sent', { topic: t });
          },
        },
        f,
      );
      if (ac.signal.aborted) return;
      sending = false;
      sync();
    })();
  };

  /**
   * A touch press (batch F item 9, owner): the pointerdown's pointer type, else the click's (WebKit's click after a tap
   * says "mouse"); a click with no pointer behind it (a keyboard, a screen reader, a synthetic one) or a pen asks the
   * device's primary pointer.
   */
  const touchPress = (e: MouseEvent) => {
    const t = e.detail > 0 ? downType || (e as PointerEvent).pointerType : '';
    return t === 'touch' || (t !== 'mouse' && matchMedia('(pointer: coarse)').matches);
  };
  /** A starter key: the field takes its question and the knob arms; nothing is asked (ask bar A). */
  const onStarterKey = (i: number, e: MouseEvent) => {
    if (!field || !cu.starters[i]) return;
    starter = i;
    field.value = cu.starters[i];
    track('starter_used', { k: i + 1 });
    m.dispatch({ t: 'input', value: field.value });
    // On a phone the field is not focused, so no keyboard comes up, and ASK asks (batch F item 9, owner): a field the
    // visitor already focused keeps its focus. Otherwise the trace says "Enter to ask": focus goes to the field, the
    // caret at its end, so Enter asks (raskbar I-1, batch E).
    tapFill = touchPress(e) && document.activeElement !== field;
    trace(filledTrace());
    if (!tapFill) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }
    sync();
  };
  /** Picks the contact topic (TOPIC's cycle, or a topic key): the root's data-topic, the trace. */
  const pickTopic = (i: number) => {
    topic = i;
    root.setAttribute('data-topic', String(topic));
    trace(cu.trace.topic(cu.topics[topic]));
  };
  const onLeftKey = (e: MouseEvent) => {
    if (!keyLeft) return;
    if (shown() === 'form') {
      // TOPIC cycles the contact topic; its dot flickers.
      pickTopic((topic + 1) % cu.topics.length);
      keyLeft.classList.remove('fl');
      void keyLeft.offsetWidth;
      keyLeft.classList.add('fl');
      later(() => keyLeft.classList.remove('fl'), 700);
    } else if (field) {
      // SUGGEST cycles the starters the row shows into the field (batch F item 8: "k of N", N the shown count).
      starter = (starter + 1) % shownStarters;
      field.value = cu.starters[starter];
      track('starter_used', { k: starter + 1 });
      m.dispatch({ t: 'input', value: field.value });
      keyLeft.classList.add('on');
      // A touch press with the field unfocused leaves it so, as a starter key's does (batch F item 9): its "press ASK"
      // stays the trace until the field is focused or typed in, with no fade back to "Enter to ask" (bffix item 11).
      tapFill = touchPress(e) && document.activeElement !== field;
      if (tapFill) trace(filledTrace());
      else confirm(cu.trace.starter(starter + 1, shownStarters));
    }
    sync();
  };
  /**
   * EMAIL's feedback (owner): `data-copy` on the root for COPY_MS (ok) or COPY_FAIL_MS (fail) lights the key's dot,
   * swaps its legend to COPIED, and in FORM shows the trace row over the validation hint. The trace is the polite region.
   */
  let copyGen = 0;
  const copied = (v: 'ok' | 'fail') => {
    const mine = ++copyGen;
    setEngAttr(root, 'data-copy', v);
    later(() => {
      if (copyGen === mine) removeEngAttr(root, 'data-copy');
    }, v === 'ok' ? COPY_MS : COPY_FAIL_MS);
  };
  /** EMAIL's hint (ask bar A): "Copy email address" over the trace while the key is hovered or keyboard-focused. */
  /** The key was pressed under this pointer or focus: no hint until the pointer leaves or the focus goes. */
  let spent = false;
  const hint = (on: boolean) => {
    if (on === root.hasAttribute('data-hint')) return;
    if (on) setEngAttr(root, 'data-hint', '');
    else removeEngAttr(root, 'data-hint');
  };
  const onEmail = async () => {
    if (!keyEmail) return;
    // The press hands the trace to the copy: the hint stays off until the pointer leaves or the focus goes.
    spent = true;
    hint(false);
    try {
      await navigator.clipboard.writeText(email);
      confirm(cu.trace.copied(email));
      copied('ok');
    } catch {
      // The clipboard refused (or is absent): the address to select, and a mail handler opens.
      trace(cu.trace.address(email));
      copied('fail');
      openMailto(email);
    }
  };
  const onMinimise = () => {
    const s = shown();
    m.dispatch({ t: 'minimise' });
    if (s === 'form') {
      trace(cu.trace.formClosed);
      focusLater(field);
    } else if (s === 'plate') focusLater(knob);
    sync();
  };
  const onWrite = () => {
    m.dispatch({ t: 'write-message' });
    focusLater(formEls.name?.value.trim() ? formEls.message : formEls.name);
    sync();
  };

  // A real move over the key: not the key arriving under a still pointer (the morph to PLATE moves EMAIL under the BAR's
  // knob), which Chrome reports as an enter and a move at the same place. The pointer's last place is kept on the window
  // (bubbling, so after the key's own listener has compared).
  let lastPtr: { x: number; y: number } | null = null;
  const keep = (e: PointerEvent) => void (lastPtr = { x: e.clientX, y: e.clientY });
  addEventListener('pointermove', keep, opts);
  addEventListener('pointerdown', keep, opts);
  addEventListener('pointerdown', (e) => void (downType = e.pointerType), opts);
  keyEmail?.addEventListener(
    'pointermove',
    (e) => {
      const moved = !lastPtr || lastPtr.x !== e.clientX || lastPtr.y !== e.clientY;
      if (e.pointerType === 'mouse' && moved && !spent) hint(true);
    },
    opts,
  );
  const unhint = () => {
    spent = false;
    hint(false);
  };
  keyEmail?.addEventListener('pointerleave', unhint, opts);
  keyEmail?.addEventListener('focus', () => keyEmail.matches(':focus-visible') && hint(true), opts);
  keyEmail?.addEventListener('blur', unhint, opts);
  field?.addEventListener(
    'focus',
    () => {
      tapFill = false;
      m.dispatch({ t: 'focus' });
    },
    opts,
  );
  field?.addEventListener(
    'input',
    (e) => {
      m.dispatch({ t: 'input', value: field.value });
      if (e.isTrusted) {
        tapFill = false;
        trace(filled() ? cu.trace.filled : idle());
      }
      sync();
    },
    opts,
  );
  field?.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.isComposing || !filled()) return;
      e.preventDefault();
      ask(field.value.trim());
    },
    opts,
  );
  root.querySelector('.cf')?.addEventListener(
    'input',
    (e) => {
      const valid = formValid();
      // A field marked invalid is unmarked once its own problem is gone (mockup :1761).
      const el = e.target as HTMLElement;
      const key = KEYS.find((k) => formEls[k] === el);
      if (key && el.getAttribute('aria-invalid') === 'true' && !validate(fieldsNow(), cu.invalid)[key]) {
        el.removeAttribute('aria-invalid');
        reason('');
      }
      if (e.isTrusted && !sending) {
        setSend('idle');
        trace(valid ? cu.trace.formValid : cu.trace.formIdle);
      }
      sync();
    },
    opts,
  );
  root.addEventListener(
    'click',
    (e) => {
      const t = e.target as Element;
      if (t.closest('[data-testid=minimise]')) return onMinimise();
      if (t.closest('.wm')) return onWrite();
      if (t.closest('[data-testid=knob]')) {
        down(knob!);
        return onKnob();
      }
      if (t.closest('[data-testid=key-left]')) {
        down(keyLeft!);
        return onLeftKey(e as MouseEvent);
      }
      if (t.closest('[data-testid=key-email]')) {
        down(keyEmail!);
        return void onEmail();
      }
      const sk = t.closest<HTMLElement>('[data-starter]');
      if (sk) return onStarterKey(Number(sk.dataset.starter), e as MouseEvent);
      const tk = t.closest<HTMLElement>('[data-topic-key]');
      if (tk && shown() === 'form') {
        pickTopic(Number(tk.dataset.topicKey));
        return sync();
      }
      // A click or tap on the BAR's screen or metal opens the plate for the moment.
      if (shown() === 'bar' && t.closest('.scr, .field')) m.dispatch({ t: 'screen' });
    },
    opts,
  );

  // ---- the press feel on the knob and both keys, written through dom.ts ----
  const unbind = [knob, keyLeft, keyEmail].map((el) => (el ? bindPress(el, (v) => setEngStyle(el, '--press', v)) : () => {}));

  // ---- keyboard modality for the screen's focus ring (mockup :1800) ----
  const html = document.documentElement;
  addEventListener('keydown', (e) => e.key === 'Tab' && html.classList.add('kbd'), { capture: true, signal: ac.signal });
  addEventListener('pointerdown', () => html.classList.remove('kbd'), { capture: true, signal: ac.signal });

  // ---- the phone keyboard: the composer follows visualViewport (§7.6.2) ----
  const vv = window.visualViewport;
  let kb = 0;
  const fit = () => {
    if (!vv) return;
    // A pinch-zoom shrinks the visual viewport too: that is no keyboard, so nothing lifts while zoomed in.
    const next = vv.scale > 1 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    if (next === kb) return;
    kb = next;
    // `--kb` lifts the composer's bottom: the hero writes `translate` on this root for its rise.
    setEngStyle(root, '--kb', kb ? `${kb}px` : null);
    emit('v3:composer-request', {});
  };
  vv?.addEventListener('resize', fit, opts);
  vv?.addEventListener('scroll', fit, opts);
  // A `--kb` left by an earlier mount is stale: start from none, then measure (a keyboard already up at mount, the
  // field focused before the engine ran). The restore strips inline styles, so it measures again there too.
  setEngStyle(root, '--kb', null);
  fit();
  const offRestore = afterRestore(() => {
    kb = 0;
    fit();
  });

  // Scrolls reach the machine from the frame coordinator (frame.ts), the one scroll handler: the visitor's as
  // `own: false`, the page's own (`scrollOwn`, `glide`) as `own: true` at the write that made them.

  const self = {
    markAsked() {
      noted = true;
      setAttr(field, 'placeholder', cu.placeholder.next);
      if (traceEl?.textContent === cu.trace.firstIdle) trace(idle());
    },
    setTrace: trace,
    confirm,
    beatTyping() {
      if (confirming) trace(idleNow());
    },
  };
  live = self;
  const offState = m.subscribe(sync);
  sync();

  // The page end follows the composer (§5.3): the transcript's bottom padding is the composer's height (--pad, the
  // machine's write), tweening with the morph. Read at the page's end, the plate would grow over the last line and the
  // page would clamp as it shrinks; instead the page rides its end for the tween, as its own scroll (the mockup's
  // fitPad), so a transient PLATE never reads it as the visitor's.
  const transcript = doc.querySelector<HTMLElement>('[data-testid=transcript]');
  const PIN_MS = 520; // the morph's 450 ms and a frame or two
  let pinUntil = 0;
  let lastPad = transcript?.style.getPropertyValue('--pad') ?? '';
  const pinEnd = () => scrollOwn(() => document.documentElement.scrollHeight - innerHeight);
  const offPin = m.subscribe(() => {
    if (!transcript) return;
    const pad = transcript.style.getPropertyValue('--pad');
    if (pad === lastPad) return;
    const was = parseFloat(lastPad);
    lastPad = pad;
    if (!(was >= 0)) return;
    // Where the page's end was before this write: without a tween (reduced motion) the padding has already moved.
    const now = parseFloat(getComputedStyle(transcript).paddingBottom) - 24 - was;
    const end = document.documentElement.scrollHeight - innerHeight - now;
    // A glide owns the page's scroll (the FORM glide, strip.ts): the pin never fights it.
    if (scrollY <= 0 || scrollY < end - 8 || isGliding() || inTouchWindow()) return;
    pinUntil = performance.now() + PIN_MS;
    pinEnd();
    request();
  });
  const offFrame = register({
    name: 'composer-pin',
    write() {
      if (!pinUntil) return;
      // A glide started under the pin (the FORM glide, at the page end) takes the scroll: the pin ends for good, so it
      // never resumes after the glide and hops the page back to its end.
      if (isGliding()) return void (pinUntil = 0);
      // A finger on the page takes it: the pin ends, so no page-end scroll queues behind the touch to pull the page
      // back once it lifts (scrollOwn waits for the touch window).
      if (inTouchWindow()) return void (pinUntil = 0);
      if (performance.now() > pinUntil) pinUntil = 0;
      else request();
      pinEnd();
    },
  });
  // ---- the starter row's fit (batch F item 8, owner pick i) ----
  /**
   * The row shows the longest prefix of the starters whose keys fit whole inside its padding (at least one): never a cut
   * key, nothing to scroll. Measured, never from breakpoints: every key unhidden, its width read, the rest hidden again in
   * the same task (no paint between). Hidden keys (`hidden`) leave the Tab order and the accessibility tree; the rest
   * stay reachable by typing. Again on the row's resize (the morph, a window or container change) and after the fonts load.
   */
  const fitStarters = () => {
    if (ac.signal.aborted || !stk || !stk.clientWidth || !starterKeys.length) return;
    for (const k of starterKeys) if (k.hasAttribute('hidden')) removeEngAttr(k, 'hidden');
    const cs = getComputedStyle(stk);
    const room = stk.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const gap = parseFloat(cs.columnGap) || 0;
    let used = 0;
    let n = 0;
    for (const k of starterKeys) {
      const next = used + (n ? gap : 0) + k.getBoundingClientRect().width;
      if (n && next > room + 0.5) break;
      used = next;
      n++;
    }
    shownStarters = n;
    // A focused key about to hide hands its focus to the last key still shown, never to <body> (bffix item 4; not the
    // field, whose focus raises a phone's keyboard: one key always shows).
    if (starterKeys.indexOf(document.activeElement as HTMLButtonElement) >= n) starterKeys[n - 1].focus({ preventScroll: true });
    starterKeys.forEach((k, i) => i >= n && setEngAttr(k, 'hidden', ''));
  };
  const fitRo = typeof ResizeObserver === 'function' && stk ? new ResizeObserver(fitStarters) : null;
  if (stk) fitRo?.observe(stk);
  fitStarters();
  document.fonts?.ready.then(fitStarters).catch(() => {});
  document.fonts?.addEventListener('loadingdone', fitStarters, opts);

  // The test build's hooks (§9.6): the ask channel and the machine, for gates whose consumers land in later tasks.
  if (V3_TEST)
    Object.assign((window as unknown as { __v3: object }).__v3, { onAsk, composerDispatch: (e: ComposerEvent) => m.dispatch(e) });

  return () => {
    ac.abort();
    unmute();
    fitRo?.disconnect();
    for (const k of starterKeys) if (k.hasAttribute('hidden')) removeEngAttr(k, 'hidden');
    offState();
    offPin();
    offFrame();
    offRestore();
    for (const t of timers) clearTimeout(t);
    for (const u of unbind) u();
    html.classList.remove('kbd');
    if (live === self) live = null;
    // Nothing of this mount stays on the page: no "› sending" over a dead SEND, no ring, dash or lit key, no morph.
    sending = false;
    setSend('idle');
    for (const el of Object.values(formEls)) el?.removeAttribute('aria-invalid');
    knob?.removeAttribute('data-armed');
    hint(false);
    removeEngAttr(root, 'data-keys');
    for (const el of [knob, keyLeft, keyEmail]) el?.classList.remove('on', 'fl', 'down');
    root.classList.remove('morph');
    root.closest('.chrome')?.removeAttribute('data-morph');
  };
};
