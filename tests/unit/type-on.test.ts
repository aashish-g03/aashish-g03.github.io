import { createTypeOn, TYPE_MS } from '@/lib/motion/type-on';

// jsdom has no layout: each character is 10px wide; `lineOf` puts characters from index `wrapAt` on a second line.
let wrapAt = Infinity;
const CHAR = 10;

// jsdom has no Range.getBoundingClientRect at all, so the stub is installed on the prototype and removed after.
type RectFn = (this: Range) => DOMRect;
const setRangeRect = (fn: RectFn | undefined) => {
  if (fn) Object.defineProperty(Range.prototype, 'getBoundingClientRect', { value: fn, configurable: true, writable: true });
  else delete (Range.prototype as Partial<Range>).getBoundingClientRect;
};

function stubRange() {
  setRangeRect(function (this: Range) {
    const i = this.startOffset;
    const line = i >= wrapAt ? 1 : 0;
    const col = line ? i - wrapAt : i;
    return { left: col * CHAR, right: (col + 1) * CHAR, top: line * 20, bottom: line * 20 + 16, width: CHAR, height: 16, x: col * CHAR, y: line * 20, toJSON() {} } as DOMRect;
  });
}

class FakeFonts extends EventTarget {
  ready = Promise.resolve(this);
}

function mount(text = 'AGENTS · MCP') {
  const p = document.createElement('p');
  const el = document.createElement('span');
  el.textContent = text;
  p.appendChild(el);
  document.body.appendChild(p);
  return el;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createTypeOn (spec §2.4)', () => {
  let fonts: FakeFonts;
  beforeEach(() => {
    wrapAt = Infinity;
    fonts = new FakeFonts();
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    stubRange();
  });
  afterEach(() => {
    document.body.innerHTML = '';
    setRangeRect(undefined);
    vi.restoreAllMocks();
  });

  it('detects a single-line element as a target', () => {
    const t = createTypeOn(mount());
    expect(t.isTarget).toBe(true);
    t.destroy();
  });

  it('set(p) clips at the measured right edge after floor(p·n) characters, stepped', () => {
    const el = mount('ABCDEFGHIJ'); // n = 10
    const t = createTypeOn(el);
    t.set(0.5);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 50px) 0 0)');
    t.set(0.59);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 50px) 0 0)');
    t.set(0.6);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 60px) 0 0)');
    t.set(0);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 0px) 0 0)');
    t.destroy();
  });

  it('set(1) removes the clip rather than setting it full', () => {
    const el = mount();
    const t = createTypeOn(el);
    t.set(0.3);
    t.set(1);
    expect(el.style.clipPath).toBe('');
    t.destroy();
  });

  it('re-measures on document.fonts loadingdone', () => {
    const el = mount('ABCDEFGHIJ');
    const t = createTypeOn(el);
    t.set(0.5);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 50px) 0 0)');
    setRangeRect(function (this: Range) {
      const i = this.startOffset;
      return { left: i * 12, right: (i + 1) * 12, top: 0, bottom: 16, width: 12, height: 16, x: i * 12, y: 0, toJSON() {} } as DOMRect;
    });
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 60px) 0 0)');
    t.destroy();
  });

  it('measures again once document.fonts.ready resolves', async () => {
    let resolve!: () => void;
    fonts.ready = new Promise<FakeFonts>((r) => { resolve = () => r(fonts); });
    const el = mount('ABCDEFGHIJ');
    const t = createTypeOn(el);
    expect(t.isTarget).toBe(true);
    wrapAt = 4; // the web font lands and the line now wraps
    resolve();
    await flush();
    expect(t.isTarget).toBe(false);
    t.destroy();
  });

  it('is not a target when the text spans two line boxes, and rests unclipped', () => {
    wrapAt = 6;
    const el = mount('AGENTS · MCP · A2A');
    const t = createTypeOn(el);
    expect(t.isTarget).toBe(false);
    t.set(0.5);
    expect(el.style.clipPath).toBe('');
    t.destroy();
  });

  it('never changes the text content', () => {
    const el = mount('SDE II · LEENA AI');
    const t = createTypeOn(el, { caret: true });
    for (const p of [0, 0.2, 0.5, 0.99, 1]) {
      t.set(p);
      expect(el.textContent).toBe('SDE II · LEENA AI');
    }
    t.destroy();
    expect(el.textContent).toBe('SDE II · LEENA AI');
  });

  it('shows an aria-hidden sibling caret only while typing, at the clip edge', () => {
    const el = mount('ABCDEFGHIJ');
    const t = createTypeOn(el, { caret: true });
    const caret = el.previousElementSibling as HTMLElement;
    expect(caret).not.toBeNull();
    expect(caret.getAttribute('aria-hidden')).toBe('true');
    expect(caret.textContent).toBe('▍');
    expect(caret.style.color).toBe('var(--color-accent)');
    t.set(0);
    expect(caret.style.visibility).toBe('hidden');
    t.set(0.5);
    expect(caret.style.visibility).toBe('visible');
    expect(caret.style.left).toBe(`${el.offsetLeft + 50}px`);
    t.set(1);
    expect(caret.style.visibility).toBe('hidden');
    t.destroy();
    expect(el.previousElementSibling).toBeNull();
  });

  it('inserts the caret before the element, so it stays :last-child (the hero strip row keeps last:pb-4)', () => {
    const p = document.createElement('div');
    const before = document.createElement('span');
    const el = document.createElement('span');
    el.textContent = 'AGENTS · MCP';
    p.append(before, el);
    document.body.appendChild(p);
    expect(el.matches(':last-child')).toBe(true);
    const t = createTypeOn(el, { caret: true });
    expect(el.matches(':last-child')).toBe(true);
    expect(el.nextElementSibling).toBeNull();
    t.set(0.5);
    expect(el.matches(':last-child')).toBe(true);
    t.destroy();
    expect(el.matches(':last-child')).toBe(true);
    expect(el.previousElementSibling).toBe(before);
  });

  it('has no caret unless asked', () => {
    const el = mount();
    const t = createTypeOn(el);
    expect(el.nextElementSibling).toBeNull();
    expect(el.previousElementSibling).toBeNull();
    t.destroy();
  });

  it('ignores collapsed whitespace (zero-size rects) when detecting lines', () => {
    // A real engine puts the line at some top; a collapsed space reports an all-zero rect, top 0 included.
    setRangeRect(function (this: Range) {
      const i = this.startOffset;
      if (i === 3) return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect;
      return { left: i * CHAR, right: (i + 1) * CHAR, top: 100, bottom: 116, width: CHAR, height: 16, x: i * CHAR, y: 100, toJSON() {} } as DOMRect;
    });
    const el = mount('AB  CD'); // the second space collapses
    const t = createTypeOn(el);
    expect(t.isTarget).toBe(true);
    t.set(4 / 6); // four characters: the collapsed space adds no width
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 30px) 0 0)');
    t.destroy();
  });

  it('measures in the element\'s own px under an x-scaled ancestor', () => {
    const el = mount('ABCDEFGHIJ'); // 10px per char on screen
    Object.defineProperty(el, 'offsetWidth', { value: 50, configurable: true });
    el.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 16, width: 100, height: 16, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const t = createTypeOn(el);
    t.set(0.5);
    expect(el.style.clipPath).toBe('inset(0 calc(100% - 25px) 0 0)');
    t.destroy();
  });

  it('re-measures on a width resize and ignores a height-only resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const resize = (width: number, height: number) => {
      Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
      Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true });
      window.dispatchEvent(new Event('resize'));
    };
    try {
      const t = createTypeOn(mount('ABCDEFGHIJ'));
      expect(t.isTarget).toBe(true);
      wrapAt = 4;
      resize(w, h - 120); // the iOS toolbar: height only
      expect(t.isTarget).toBe(true);
      resize(w - 50, h - 120);
      expect(t.isTarget).toBe(false);
      t.destroy();
    } finally {
      resize(w, h);
    }
  });

  it('destroy removes the clip and stops listening', () => {
    const el = mount('ABCDEFGHIJ');
    const t = createTypeOn(el);
    t.set(0.5);
    t.destroy();
    expect(el.style.clipPath).toBe('');
    wrapAt = 3;
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(t.isTarget).toBe(true);
  });
  // Controller ruling 2026-10-31 (phone-motion checkpoint): once reached, typing completes on a timer, never resting half-typed.
  describe('play / reset / finish (typing completes once reached)', () => {
    let now = 0;
    let frames: FrameRequestCallback[] = [];
    const frame = (ms: number) => { now += ms; const f = frames; frames = []; f.forEach((cb) => cb(now)); };
    beforeEach(() => {
      now = 0;
      frames = [];
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
      vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('one cadence site-wide, about half a second', () => {
      expect(TYPE_MS).toBe(500);
    });

    it('play() types from empty to complete in TYPE_MS, stepped, then removes the clip and hides the caret', () => {
      const el = mount('ABCDEFGHIJ');
      const t = createTypeOn(el, { caret: true });
      t.set(0);
      t.play();
      frame(0);
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 0px) 0 0)');
      frame(250);
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 50px) 0 0)');
      expect((el.previousElementSibling as HTMLElement).style.visibility).toBe('visible');
      frame(260);
      expect(el.style.clipPath).toBe('');
      expect((el.previousElementSibling as HTMLElement).style.visibility).toBe('hidden');
      expect(frames).toHaveLength(0); // the loop stops once complete
      t.destroy();
    });

    it('play() again while typing or once complete does nothing; reset() empties it and play() types again', () => {
      const el = mount('ABCDEFGHIJ');
      const t = createTypeOn(el);
      t.set(0);
      t.play();
      frame(0);
      frame(200);
      t.play(); // no restart
      frame(100);
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 60px) 0 0)');
      frame(300);
      expect(el.style.clipPath).toBe('');
      t.play();
      expect(frames).toHaveLength(0);
      t.reset();
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 0px) 0 0)');
      t.play();
      frame(0);
      frame(250);
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 50px) 0 0)');
      t.destroy();
    });

    it('reset() mid-type stops the timer and rests empty', () => {
      const el = mount('ABCDEFGHIJ');
      const t = createTypeOn(el);
      t.set(0);
      t.play();
      frame(0);
      frame(250);
      t.reset();
      frame(500);
      expect(el.style.clipPath).toBe('inset(0 calc(100% - 0px) 0 0)');
      t.destroy();
    });

    it('finish() rests complete at once (a target already past its start)', () => {
      const el = mount('ABCDEFGHIJ');
      const t = createTypeOn(el);
      t.set(0);
      t.play();
      frame(0);
      t.finish();
      expect(el.style.clipPath).toBe('');
      expect(frames).toHaveLength(0);
      t.play(); // already complete
      expect(frames).toHaveLength(0);
      t.destroy();
    });

    it('destroy() stops a running timer', () => {
      const el = mount('ABCDEFGHIJ');
      const t = createTypeOn(el);
      t.set(0);
      t.play();
      frame(0);
      t.destroy();
      expect(frames).toHaveLength(0);
      expect(el.style.clipPath).toBe('');
    });
  });
});
