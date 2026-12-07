// The `hero-three` chunk (§9.1.3, §7.1): the signature reveal, ported from `chat-reveal.js` (mockup e9d7c90). A
// graphite sculpted ribbon of the signature over the ground; under the pointer it opens onto obsidian carrying real
// code, the same ribbon there in white, its negative. The only module that imports three.js.
import * as T from 'three';
import type { GlyphCmd, Glyphs } from './glyphs';

export type { Glyphs };

/**
 * `ease` is `--ease` (§6.3) as a function of x, the engine's own solver handed in: importing `@/lib/bezier` here would
 * put it in a chunk shared with the engine entry, a second file the engine loads before the first paint.
 */
/** `font`: the code texture's canvas font, already loading (the loader starts it beside this chunk, hero-load.ts `codeFont`). */
export type RevealOpts = { ghost: number; glyphs: Glyphs; dpr: number; msaa: number; shadow: number; ease: (x: number) => number; font: Promise<string> };

export type Reveal = {
  /** The mark's screen box (viewport px): the page travels it to the logo (§7.2). */
  box(): { cx: number; cy: number; w: number; h: number };
  pause(): void;
  resume(): void;
  /**
   * The page has left the hero's top (hp > 0) or come back to it (§7.1, polish U3): leaving cuts a running idle sweep
   * or hold to a quick dissolve (~250 ms), and no new sweep arms while away.
   */
  away(on: boolean): void;
  /**
   * The hand-off's residue (polish U16a): `k` 0 → 1 fades the resting ghost code, the contact shadow and the contour
   * rings to nothing, so only the bone mark travels to the logo slot.
   */
  residue(k: number): void;
  /** Stops the loop, removes every listener and observer, frees the GPU resources and removes the canvas. */
  stop(): void;
  /** Runs `fn` once the first composite frame is on screen (at once if it already is). */
  onFirstFrame(fn: () => void): void;
};

const GROUND = '#EEF1F4';
const OBSIDIAN = '#0A0D12';
const COBALT = '#2F5BFF';
const SLATE = '#5E6672';
const GHOST = '#D3D9E0';
/** The mark's material: graphite at every size (owner, 2026-12-05, as hero A on wow-v4 fba084c; phones since wow-hero
 *  round 5), where bone on the light ground read near-white on near-white. */
const GRAPHITE = '#3B424C';
/** The mark inside the reveal, the graphite's negative (owner, 4 Dec; wow-v4 0ab68f2). */
const NEGATIVE = '#F2F4F7';
/** The contact shadow's opacity at rest. */
const SHADOW_A = 0.11;
const CONTOUR = '#D3D9E0';
const PUNCT = /[()[\]{};,.=<>'"$!&|:+\-*/]/;
/** The flat mark's box (§7.1, Task 23): min(46vw, 620px) wide, centred at 42% of the height. */
const MARK_MAX = 620;
const MARK_VW = 0.46;
const MARK_Y = 0.42;
/** On phones, the line the code's gap comes before (three above, two below); its rows are as many as the hero text
 *  under the mark needs (U92; wow-v4 fba084c GAP_AT_PHONE, its phone rows only), so no text sits on code glyphs. */
const GAP_AT_PHONE = 3;

type Deadline = { timeRemaining(): number };
/** An idle period: an idle callback's deadline when there is one, else a macrotask with a 10 ms budget. */
const idlePeriod = () =>
  new Promise<Deadline>((r) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback((d) => r(d), { timeout: 120 });
    else
      setTimeout(() => {
        const t0 = performance.now();
        r({ timeRemaining: () => Math.max(0, 10 - (performance.now() - t0)) });
      }, 0);
  });
/** Cuts work into idle slices: `slice()` yields to the browser once the current idle period has under 5 ms left. */
function slicer() {
  let d: Deadline | null = null;
  return async () => {
    if (!d || d.timeRemaining() < 5) d = await idlePeriod();
  };
}

// ---------- signature geometry ----------
function shapesOf(glyph: GlyphCmd[]): T.Shape[] {
  const sp = new T.ShapePath();
  for (const c of glyph) {
    const n = c as [string, ...number[]];
    if (n[0] === 'M') sp.moveTo(n[1], n[2]);
    else if (n[0] === 'L') sp.lineTo(n[1], n[2]);
    else if (n[0] === 'Q') sp.quadraticCurveTo(n[1], n[2], n[3], n[4]);
    else if (n[0] === 'C') sp.bezierCurveTo(n[1], n[2], n[3], n[4], n[5], n[6]);
  }
  return sp.toShapes();
}

/** Creased smooth normals for a non-indexed triangle soup (ExtrudeGeometry's own normals are faceted). */
function creasedNormals(P: Float32Array, cosLimit = 0.55): Float32Array {
  const n = P.length / 9,
    F = new Float32Array(n * 3),
    U = new Float32Array(n * 3),
    map = new Map<string, number[]>(),
    N = new Float32Array(P.length);
  const key = (i: number) => `${Math.round(P[i] * 8)},${Math.round(P[i + 1] * 8)},${Math.round(P[i + 2] * 8)}`;
  for (let t = 0; t < n; t++) {
    const o = t * 9,
      ax = P[o + 3] - P[o],
      ay = P[o + 4] - P[o + 1],
      az = P[o + 5] - P[o + 2],
      bx = P[o + 6] - P[o],
      by = P[o + 7] - P[o + 1],
      bz = P[o + 8] - P[o + 2];
    const x = ay * bz - az * by,
      y = az * bx - ax * bz,
      z = ax * by - ay * bx,
      l = Math.hypot(x, y, z) || 1;
    F[t * 3] = x;
    F[t * 3 + 1] = y;
    F[t * 3 + 2] = z;
    U[t * 3] = x / l;
    U[t * 3 + 1] = y / l;
    U[t * 3 + 2] = z / l;
    for (let k = 0; k < 3; k++) {
      const kk = key(o + k * 3);
      let a = map.get(kk);
      if (!a) map.set(kk, (a = []));
      a.push(t);
    }
  }
  for (let t = 0; t < n; t++)
    for (let k = 0; k < 3; k++) {
      const o = t * 9 + k * 3;
      let x = 0,
        y = 0,
        z = 0;
      for (const u of map.get(key(o))!)
        if (U[u * 3] * U[t * 3] + U[u * 3 + 1] * U[t * 3 + 1] + U[u * 3 + 2] * U[t * 3 + 2] > cosLimit) {
          x += F[u * 3];
          y += F[u * 3 + 1];
          z += F[u * 3 + 2];
        }
      const l = Math.hypot(x, y, z) || 1;
      N[o] = x / l;
      N[o + 1] = y / l;
      N[o + 2] = z / l;
    }
  return N;
}

type Part = { P: Float32Array; N: Float32Array; cap: Float32Array };

/** One glyph's extruded, bevelled part (one idle slice of the ribbon build). */
function glyphPart(shapes: T.Shape[], gi: number): Part {
  const g = new T.ExtrudeGeometry(shapes, {
    depth: 64,
    bevelEnabled: true,
    bevelThickness: 14,
    bevelSize: 6.5,
    bevelSegments: 4,
    curveSegments: 10,
  });
  const P = (g.attributes.position.array as Float32Array).slice(),
    cap = new Float32Array(P.length / 3);
  for (const gr of g.groups) if (gr.materialIndex === 0) cap.fill(1, gr.start, gr.start + gr.count);
  for (let i = 2; i < P.length; i += 3) P[i] += gi * 3; // a tiny per-glyph offset: no z-fighting where joins overlap
  g.dispose();
  return { P, N: creasedNormals(P), cap };
}

/** Merges the parts, normalises to width 1 (centred), then folds gently in depth (the normals follow analytically). */
function ribbonOf(parts: Part[]): T.BufferGeometry {
  const len = parts.reduce((s, p) => s + p.P.length, 0),
    P = new Float32Array(len),
    N = new Float32Array(len),
    C = new Float32Array(len / 3);
  let o = 0;
  for (const p of parts) {
    P.set(p.P, o);
    N.set(p.N, o);
    C.set(p.cap, o / 3);
    o += p.P.length;
  }
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < len; i += 3) {
    x0 = Math.min(x0, P[i]);
    x1 = Math.max(x1, P[i]);
    y0 = Math.min(y0, P[i + 1]);
    y1 = Math.max(y1, P[i + 1]);
    z0 = Math.min(z0, P[i + 2]);
    z1 = Math.max(z1, P[i + 2]);
  }
  const s = 1 / (x1 - x0),
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    cz = (z0 + z1) / 2;
  const A = 0.075,
    k = 4.2,
    F = (x: number) => A * Math.sin(x * k + 0.6),
    Fx = (x: number) => A * k * Math.cos(x * k + 0.6);
  const XY = new Float32Array((len / 3) * 2);
  for (let i = 0, j = 0; i < len; i += 3, j += 2) {
    const x = (P[i] - cx) * s,
      y = (P[i + 1] - cy) * s,
      z = (P[i + 2] - cz) * s;
    XY[j] = x;
    XY[j + 1] = y;
    P[i] = x;
    P[i + 1] = y;
    P[i + 2] = z + F(x);
    const nx = N[i] - Fx(x) * N[i + 2],
      l = Math.hypot(nx, N[i + 1], N[i + 2]);
    N[i] = nx / l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(P, 3));
  geo.setAttribute('normal', new T.BufferAttribute(N, 3));
  geo.setAttribute('aXY', new T.BufferAttribute(XY, 2));
  geo.setAttribute('aCap', new T.BufferAttribute(C, 1));
  geo.userData.h = (y1 - y0) * s;
  return geo;
}

// ---------- materials ----------
/** A small softbox room, filtered by PMREM (no HDR file). */
function studioEnv(renderer: T.WebGLRenderer): T.Texture {
  const s = new T.Scene(),
    g = new T.BoxGeometry(1, 1, 1),
    mats: T.Material[] = [];
  const mat = (c: T.Color, side: T.Side = T.FrontSide) => {
    const m = new T.MeshBasicMaterial({ color: c, side });
    mats.push(m);
    return m;
  };
  const room = new T.Mesh(g, mat(new T.Color(0.3, 0.31, 0.33), T.BackSide));
  room.scale.set(14, 9, 14);
  s.add(room);
  const L = (x: number, y: number, z: number, sx: number, sy: number, sz: number, k: number) => {
    const m = new T.Mesh(g, mat(new T.Color(k, k, k)));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    s.add(m);
  };
  L(-1, 4.4, 1.5, 7, 0.1, 3, 6);
  L(-6.9, 1.2, 2, 0.1, 3.5, 5, 4);
  L(6.9, 0.2, -1, 0.1, 2.5, 3, 1.4);
  L(0, 0.5, 6.9, 5, 1.2, 0.1, 2.2);
  const pm = new T.PMREMGenerator(renderer),
    tex = pm.fromScene(s, 0.04).texture;
  pm.dispose();
  g.dispose();
  mats.forEach((m) => m.dispose());
  return tex;
}

type CodeU = { uCode: { value: T.Texture }; uRect: { value: T.Vector4 } };

function addRim<M extends T.Material>(mat: M, rim: string, k: number, code?: CodeU): M {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: new T.Color(rim) };
    sh.uniforms.uRimK = { value: k };
    if (code) Object.assign(sh.uniforms, code);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aXY; attribute float aCap; varying vec2 vXY; varying float vCap;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvXY = aXY; vCap = aCap;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uRim; uniform float uRimK; varying vec2 vXY; varying float vCap;${code ? '\nuniform sampler2D uCode; uniform vec4 uRect;' : ''}`,
      )
      .replace(
        '#include <dithering_fragment>',
        `${
          code
            ? `vec2 cu = (vXY - uRect.xy) / uRect.zw; vec4 cg = (cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0) ? texture2D(uCode, cu) : vec4(0.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, cg.rgb, cg.a * vCap);`
            : ''
        }
        float fr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += uRim * fr * uRimK;
        #include <dithering_fragment>`,
      );
  };
  return mat;
}

/**
 * The code texture. `gapAt` leaves `gapRows` empty rows before that line (the owner's ruling: on desktop one, so the
 * second snippet starts below the proof line; on phones as many as the text under the mark needs, U92), so the hero
 * text never sits on code glyphs; `null` draws the lines without a gap.
 */
function codeCanvas(lines: readonly string[], font: string, gapAt: number | null, gapRows = 1) {
  const FS = 160,
    LH = 1.12,
    rows = lines.length + (gapAt === null ? 0 : gapRows),
    cv = document.createElement('canvas'),
    x = cv.getContext('2d')!;
  x.font = font;
  const w = Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width))) + 8;
  cv.width = w;
  cv.height = Math.ceil(rows * FS * LH);
  x.font = font;
  x.textBaseline = 'middle';
  lines.forEach((l, i) => {
    const row = gapAt !== null && i >= gapAt ? i + gapRows : i;
    let px = 0;
    for (const ch of l) {
      x.fillStyle = PUNCT.test(ch) ? SLATE : COBALT;
      x.fillText(ch, px, (row + 0.5) * FS * LH);
      px += x.measureText(ch).width;
    }
  });
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, w: cv.width, h: cv.height, FS, LH, gapAt, gapRows, n: lines.length };
}

const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const PLANE_VS =
  'varying vec2 vXY; void main(){ vXY = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const CODE_AT =
  'vec2 cu = (vXY - uRect.xy) / uRect.zw; vec4 cg = (cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0) ? texture2D(uCode, cu) : vec4(0.0);';

const TRAIL_FS = `uniform sampler2D uPrev; uniform vec2 uA, uB, uTx; uniform float uR, uS, uK, uDecay, uSub, uAsp; varying vec2 vUv;
  void main(){
    // one blur pass on the trail buffer (3x3 tent)
    float v = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) v += texture2D(uPrev, vUv + vec2(float(i), float(j)) * uTx).r * (i == 0 && j == 0 ? 4.0 : (i == 0 || j == 0) ? 2.0 : 1.0);
    v = max(v / 16.0 * uDecay - uSub, 0.0);
    // velocity-stretched stamp: an ellipse at the cursor, long axis along pos - prev, plus the swept capsule for continuity
    vec2 s = vec2(uAsp, 1.0), p = vUv * s, a = uA * s, b = uB * s, vel = b - a; float sp = length(vel);
    vec2 dir = sp > 1e-5 ? vel / sp : vec2(1.0, 0.0), d = p - b;
    float el = length(vec2(dot(d, dir) / uK, dot(d, vec2(-dir.y, dir.x))));
    vec2 pa = p - a; float h = clamp(dot(pa, vel) / max(dot(vel, vel), 1e-6), 0.0, 1.0); float cap = length(pa - vel * h) * 1.15;
    v = max(v, smoothstep(uR, uR * 0.5, min(el, cap)) * uS);
    gl_FragColor = vec4(v, v, v, 1.0); }`;

const COMP_FS = `uniform sampler2D uBase, uRev, uTrail, uDist; uniform float uAsp, uFull, uSplit, uSp, uDpx, uRes; uniform vec2 uC; uniform vec3 uCon; varying vec2 vUv;
  void main(){
    float f = texture2D(uTrail, vUv).r, fw = max(fwidth(f), 1e-3);
    float m = smoothstep(0.35 - fw, 0.35 + fw, f);   // hard edge: step(0.35) with a one-pixel anti-alias
    m = max(m, step(length((vUv - uC) * vec2(uAsp, 1.0)), uFull * 1.7));
    m = mix(m, step(0.6, vUv.x + (vUv.y - 0.5) * 0.35), uSplit);
    // no text mask: the reveal flows continuously under the hero text, which reads on both grounds by its difference blend
    vec3 base = texture2D(uBase, vUv).rgb;
    // contour lines: rings at a fixed spacing around the mark's silhouette, faint, fading out with distance
    float d = texture2D(uDist, vUv).r * 255.0 * uDpx, k = d / uSp, w = max(fwidth(k), 1e-4);
    float ln = 1.0 - smoothstep(0.0, w * 1.1, abs(fract(k + 0.5) - 0.5));
    base = mix(base, uCon, ln * smoothstep(20.0, 44.0, d) * (1.0 - smoothstep(90.0, 210.0, d)) * 0.75 * uRes);
    gl_FragColor = vec4(mix(base, texture2D(uRev, vUv).rgb, m), 1.0);
    #include <colorspace_fragment>
  }`;

// ---------- engine ----------
/**
 * Starts the reveal in `host` (§7.1). It returns at once; the canvas stays transparent to the page (opacity 0, set by
 * the caller's CSS) until the first frame, which `onFirstFrame` reports. The slow work (the font, the ribbon in idle
 * slices, `compileAsync`) runs before that frame. `ghost` is the resting code's alpha (the page passes .2).
 */
export function start(host: HTMLElement, opts: RevealOpts): Reveal {
  /** `--ease` (§6.3), the one easing family, also used by the CSS intro. */
  const { ghost, glyphs, dpr: DPR, msaa, shadow, ease: OUT } = opts;
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  cv.dataset.reveal = '';
  host.appendChild(cv);
  const mark = (host.closest('[data-testid=hero-mark]') as HTMLElement | null) ?? host;

  const renderer = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NoToneMapping;
  renderer.shadowMap.enabled = true;
  // three r180 removed PCFSoftShadowMap (the mockup's r170 type); PCF with the shadow's radius is its replacement.
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setPixelRatio(DPR);
  // Test build: the program count at ready, after the first frame and now, and the keys of programs made after ready.
  const progs = { ready: -1, first: -1 };
  const keysNow = () => renderer.info.programs!.map((p) => p.cacheKey);
  let readyKeys: string[] = [];
  if (V3_TEST) {
    const w = window as unknown as { __v3?: Record<string, unknown> };
    if (w.__v3)
      w.__v3.heroPrograms = () => ({
        ...progs,
        now: renderer.info.programs!.length,
        keys: keysNow().filter((k) => !readyKeys.includes(k)),
      });
    // The code block's box on the canvas (CSS px) and its em, from the last layout (U96).
    if (w.__v3) w.__v3.heroCode = () => codeBox;
  }
  const camera = new T.PerspectiveCamera(26, 1, 0.1, 60);
  camera.position.z = 8;
  const scene = new T.Scene();
  const env = studioEnv(renderer);
  scene.environment = env;
  const sun = new T.DirectionalLight(0xffffff, 1.35);
  sun.position.set(-2.6, 3.6, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadow, shadow);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const shadowPlane = new T.Mesh(
    new T.PlaneGeometry(60, 40),
    new T.ShadowMaterial({ color: new T.Color('#3D4550'), opacity: SHADOW_A, depthWrite: false }),
  );
  shadowPlane.position.z = -0.4;
  shadowPlane.renderOrder = -1;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  let code: ReturnType<typeof codeCanvas> | null = null,
    codeFontName = '';
  /** (Re)draws the code texture with or without its gap rows; `n` lines of the snippet (all by default). */
  function setCode(gapAt: number | null, gapRows = 1, n = glyphs.code.length) {
    const old = code?.tex;
    code = codeCanvas(glyphs.code.slice(0, n), codeFontName, gapAt, gapRows);
    codeU.uCode.value = code.tex;
    old?.dispose();
  }
  const white = new T.MeshBasicMaterial({ color: 0xffffff }),
    black = new T.Color(0, 0, 0),
    depthMat = new T.MeshDepthMaterial();
  const uRect = { value: new T.Vector4() },
    codeU: CodeU = { uCode: { value: new T.Texture() }, uRect };
  const bone = addRim(
    new T.MeshStandardMaterial({ color: GRAPHITE, roughness: 0.34, metalness: 0.12, envMapIntensity: 0.88 }),
    '#FFFFFF',
    0.22,
  );
  // Inside the reveal the mark is its negative (owner, 4 Dec; wow-v4 0ab68f2): white on the obsidian ground, where the
  // obsidian ribbon read dark on dark. The reveal's own mask cuts it, so it moves with the blob; outside it is graphite.
  const obsidian = addRim(
    new T.MeshStandardMaterial({ color: NEGATIVE, roughness: 0.34, metalness: 0.06, envMapIntensity: 0.7 }),
    '#FFFFFF',
    0.12,
  );
  const ghostMat = new T.ShaderMaterial({
    uniforms: { ...codeU, uC: { value: new T.Color(GHOST) }, uA: { value: ghost } },
    vertexShader: PLANE_VS,
    transparent: true,
    depthWrite: false,
    fragmentShader: `uniform sampler2D uCode; uniform vec4 uRect; uniform vec3 uC; uniform float uA; varying vec2 vXY; void main(){ ${CODE_AT} gl_FragColor = vec4(uC, cg.a * uA); }`,
  });
  const obsMat = new T.ShaderMaterial({
    uniforms: { ...codeU, uO: { value: new T.Color(OBSIDIAN) } },
    vertexShader: PLANE_VS,
    fragmentShader: `uniform sampler2D uCode; uniform vec4 uRect; uniform vec3 uO; varying vec2 vXY; void main(){ ${CODE_AT} gl_FragColor = vec4(mix(uO, cg.rgb, cg.a), 1.0); }`,
  });

  const group = new T.Group();
  scene.add(group);
  const ribbon = new T.Mesh<T.BufferGeometry, T.Material>(new T.BufferGeometry(), bone);
  ribbon.castShadow = true;
  ribbon.customDepthMaterial = depthMat;
  group.add(ribbon);
  const plane = new T.Mesh(new T.PlaneGeometry(6, 6), ghostMat);
  plane.position.z = -0.2;
  group.add(plane);

  // ---- render targets ----
  const rtA = new T.WebGLRenderTarget(1, 1, { samples: msaa }),
    rtB = new T.WebGLRenderTarget(1, 1, { samples: msaa });
  const trailOpts = { type: T.UnsignedByteType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
  const trail = [new T.WebGLRenderTarget(256, 256, trailOpts), new T.WebGLRenderTarget(256, 256, trailOpts)];
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    qScene = new T.Scene();
  const trailMat = new T.ShaderMaterial({
    uniforms: {
      uPrev: { value: null },
      uA: { value: new T.Vector2() },
      uB: { value: new T.Vector2() },
      uR: { value: 0.1 },
      uS: { value: 0 },
      uK: { value: 1 },
      uDecay: { value: 0.97 },
      uSub: { value: 0.004 },
      uAsp: { value: 1 },
      uTx: { value: new T.Vector2() },
    },
    vertexShader: QUAD_VS,
    fragmentShader: TRAIL_FS,
    depthTest: false,
    depthWrite: false,
  });
  const distTex = new T.DataTexture(new Uint8Array(4), 1, 1, T.RedFormat, T.UnsignedByteType);
  distTex.minFilter = distTex.magFilter = T.LinearFilter;
  const compMat = new T.ShaderMaterial({
    uniforms: {
      uBase: { value: null },
      uRev: { value: null },
      uTrail: { value: null },
      uDist: { value: distTex },
      uAsp: { value: 1 },
      uFull: { value: 0 },
      uC: { value: new T.Vector2(0.6, 0.6) },
      uSplit: { value: 0 },
      uCon: { value: new T.Color(CONTOUR) },
      uSp: { value: 30 },
      uDpx: { value: 2 },
      uRes: { value: 1 },
    },
    vertexShader: QUAD_VS,
    fragmentShader: COMP_FS,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), trailMat);
  qScene.add(quad);
  const groundC = new T.Color(GROUND),
    obsC = new T.Color(OBSIDIAN);

  // ---- layout ----
  /** Test build: the code block's box in canvas px; `bottom` is its last drawn row's, `textTop` the hero text's top on a phone. */
  let codeBox: { left: number; right: number; top: number; bottom: number; textTop: number | null; em: number; W: number } | null = null;
  let W = 1,
    H = 1,
    vh = 1,
    vw = 1,
    narrow = false,
    dirty = true,
    ready = false;
  const markBox = { cx: 0, cy: 0, w: 0, h: 0 };
  const rest = new T.Vector3(),
    restRot = new T.Vector3(),
    centreUV = new T.Vector2(0.65, 0.6),
    sweep = [new T.Vector2(), new T.Vector2()];

  /**
   * The flat mark's box inside the canvas, in canvas px (untransformed: both boxes travel together, so the ratio holds).
   * The 3D mark lands on it, so the swap happens in the same box (§3.2). Falls back to the CSS rule if it has no size.
   */
  function flatBox() {
    const c = cv.getBoundingClientRect(),
      m = mark.getBoundingClientRect();
    if (!c.width || !m.width || mark === host) return { cx: W * 0.5, cy: H * MARK_Y, w: Math.min(W * MARK_VW, MARK_MAX) };
    const k = W / c.width;
    return { cx: (m.left + m.width / 2 - c.left) * k, cy: (m.top + m.height / 2 - c.top) * k, w: m.width * k };
  }

  /**
   * The proof block's centre in canvas px (it travels with the canvas, so the ratio holds), or null without one: the
   * proof line, and the proof drum's line under it when the drum sits there (desktop), so the code's gap row clears both.
   */
  function proofCentre(): number | null {
    const hero = host.closest('[data-testid=hero]');
    const p = hero?.querySelector<HTMLElement>('.hero-proof');
    const c = cv.getBoundingClientRect();
    if (!p || !c.height) return null;
    const r = p.getBoundingClientRect();
    const d = hero?.querySelector<HTMLElement>('.hero-drum-wheel')?.getBoundingClientRect();
    const bottom = d && d.height && d.top >= r.bottom && d.top - r.bottom < r.height ? d.bottom : r.bottom;
    return ((r.top + bottom) / 2 - c.top) * (H / c.height);
  }

  /**
   * On phones, the hero text under the mark in canvas px, or null without it: from the proof line's top to the bottom of
   * whichever of the links and the proof drum (its ticks) shows lowest under it, so the code's gap rows clear all of it
   * (U92; wow-v4's textBlock). The rows after the gap must clear the jump links too: where they would reach them (a
   * short phone), the block runs on to the jump links' bottom.
   */
  function phoneBlock(after: number): { top: number; bottom: number; idBottom: number } | null {
    const hero = host.closest('[data-testid=hero]');
    const p = hero?.querySelector<HTMLElement>('.hero-proof');
    const c = cv.getBoundingClientRect();
    if (!p || !c.height) return null;
    const r = p.getBoundingClientRect();
    let bottom = r.bottom;
    for (const sel of ['.hero-lk', '.hero-drum']) {
      const b = hero?.querySelector<HTMLElement>(sel)?.getBoundingClientRect();
      if (b && b.height && b.top >= r.bottom) bottom = Math.max(bottom, b.bottom);
    }
    const k = H / c.height;
    const j = hero?.querySelector<HTMLElement>('.hero-jl')?.getBoundingClientRect();
    // `after` is the height of the rows after the gap (canvas px): with a 16 px margin, the room they need above the
    // jump links. Without it, the gap runs on over the jump links and those rows fall below them.
    if (j && j.height && j.top >= bottom && (j.top - bottom) * k < after + 16) bottom = j.bottom;
    // The name and role above the mark: the code's first row starts below them (at 768 × 1024, centring put
    // "fs.linkSync" over the role line).
    const id = hero?.querySelector<HTMLElement>('.hero-id')?.getBoundingClientRect();
    return { top: (r.top - c.top) * k, bottom: (bottom - c.top) * k, idBottom: id && id.height ? (id.bottom - c.top) * k : 0 };
  }

  function layout() {
    vh = 2 * camera.position.z * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    vw = vh * camera.aspect;
    narrow = camera.aspect < 0.8;
    const f = flatBox();
    // the mark fills the flat mark's box; its mass centred at 42% of the height (§7.1)
    const s = (f.w * vh) / H;
    const cxPx = f.cx,
      cyPx = f.cy;
    group.scale.setScalar(s);
    rest.set((cxPx / W - 0.5) * vw, (0.5 - cyPx / H) * vh, 0);
    restRot.set(-0.06, 0.08, 0.02);
    // the code block: 72pt-class mono on desktop (96 px em at 1440), anchored in the mark's own space; on phones at
    // phone scale (U96, owner Dec 7): clamp(16, .055W, 28) up to 600 px wide, .055W on a portrait tablet (768 → 42), so
    // the longest row, from .08W, ends inside W − 16 down to 320 (the lane's .056W ends ~1 px past it at 320 and 360)
    const ppu = (s * H) / vh,
      em = narrow ? (W <= 600 ? Math.min(28, Math.max(16, W * 0.055)) : W * 0.055) : Math.min(132, Math.max(64, W * 0.0667));
    // On desktop the gap row sits on the proof line (owner ruling): its centre on the proof's centre. On phones the
    // mockup's em, with as many gap rows as the text under the mark needs, centred on it (U92): three lines above it,
    // two below.
    // A phone (≤ 600 px) draws only the lines above the gap, crewmate's three (owner, U92; U105: since U96's smaller em
    // the two rows after the gap fell under the text on a tap at 320 and 412). A portrait tablet keeps all of them.
    const phone = narrow && W <= 600,
      n = phone ? GAP_AT_PHONE : glyphs.code.length,
      pitch = em * code!.LH,
      block = narrow ? phoneBlock(phone ? 0 : (glyphs.code.length - GAP_AT_PHONE) * pitch) : null,
      gapAt = phone ? null : narrow ? (block ? GAP_AT_PHONE : null) : (glyphs.codeBreak ?? null),
      centred = block ? Math.ceil((block.bottom - block.top + 16) / pitch) : 1,
      // The code's top: centred on the block, but never above the name and role's bottom + 8 px; pushed down, the gap
      // runs on until it clears the block's bottom + 8 px.
      phoneTop = block ? Math.max((block.top + block.bottom) / 2 - (GAP_AT_PHONE + centred / 2) * pitch, block.idBottom + 8) : 0,
      gapRows = block ? Math.max(centred, Math.ceil((block.bottom + 8 - (phoneTop + GAP_AT_PHONE * pitch)) / pitch)) : 1;
    if (code && (code.gapAt !== gapAt || code.gapRows !== gapRows || code.n !== n)) setCode(gapAt, gapRows, n);
    const proofY = proofCentre();
    const sx0 = narrow ? W * 0.08 : W * 0.5 - ((s * H) / vh) * 0.46,
      syTop = narrow
        ? block
          ? phoneTop
          : H * 0.22
        : gapAt !== null && proofY !== null
          ? proofY - (gapAt + 0.5) * pitch
          : H * 0.18,
      k = em / code!.FS;
    const w = (code!.w * k) / ppu,
      h = (code!.h * k) / ppu,
      gx = W / 2 + (rest.x * H) / vh,
      gy = H / 2 - (rest.y * H) / vh;
    const x0 = (sx0 - gx) / ppu,
      yTop = (gy - syTop) / ppu;
    uRect.value.set(x0, yTop - h, w, h);
    // the glyphs' right, not the pad; the bottom of the last row drawn (the gap rows only count with a row after them)
    const drawn = gapAt === null || gapAt >= n ? n : n + gapRows;
    codeBox = { left: sx0, right: sx0 + (code!.w - 8) * k, top: syTop, bottom: syTop + drawn * pitch, textTop: block ? block.top : null, em, W };
    camera.updateMatrixWorld();
    const pc = rest.clone().project(camera);
    centreUV.set(pc.x * 0.5 + 0.5, pc.y * 0.5 + 0.5);
    compMat.uniforms.uC.value.copy(centreUV);
    // the idle sweep: a diagonal across the mark, upper left to lower right
    const rh = (ribbon.geometry.userData.h as number) || 0.3;
    const hw = narrow ? 0.38 : 0.27,
      hh = (rh * s * 0.5) / vh;
    sweep[0].set(centreUV.x - hw, centreUV.y + hh * 1.4);
    sweep[1].set(centreUV.x + hw, centreUV.y - hh * 1.4);
    const sc = sun.shadow.camera,
      e = vw * 0.8;
    sc.left = -e;
    sc.right = e;
    sc.top = vh;
    sc.bottom = -vh;
    sc.updateProjectionMatrix();
    Object.assign(markBox, { cx: cxPx, cy: cyPx, w: (s * H) / vh, h: (rh * s * H) / vh });
    applyPose(0, 0, 0);
    dirty = true;
  }
  function applyPose(dx: number, dy: number, settle: number) {
    group.position.copy(rest);
    group.rotation.set(restRot.x + dx + settle * -0.06, restRot.y + dy + settle * 0.28, restRot.z);
  }
  /**
   * The silhouette at the rest pose → a chamfer distance field → the contour rings in the composite. Cut into idle
   * slices (rows at a time), so it never makes a long task; a newer layout cancels an older run.
   */
  let contourRun = 0;
  async function contours() {
    const run = ++contourRun;
    const slice = slicer();
    const live = () => !stopped && run === contourRun;
    const gw = 384,
      gh = Math.max(96, Math.round((384 * H) / W)),
      cell = W / gw;
    await slice();
    if (!live()) return;
    const rt = new T.WebGLRenderTarget(gw, gh);
    ribbon.material = white;
    plane.visible = shadowPlane.visible = false;
    scene.background = black;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = new Uint8Array(gw * gh * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, gw, gh, px);
    rt.dispose();
    plane.visible = shadowPlane.visible = true;
    ribbon.material = bone;
    const INF = 1e6,
      D = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) D[i] = px[i * 4] > 127 ? 0 : INF;
    for (let y = 0; y < gh; y++) {
      if (y % 16 === 0) {
        await slice();
        if (!live()) return;
      }
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        let v = D[i];
        if (x) v = Math.min(v, D[i - 1] + 3);
        if (y) {
          v = Math.min(v, D[i - gw] + 3);
          if (x) v = Math.min(v, D[i - gw - 1] + 4);
          if (x < gw - 1) v = Math.min(v, D[i - gw + 1] + 4);
        }
        D[i] = v;
      }
    }
    for (let y = gh - 1; y >= 0; y--) {
      if (y % 16 === 0) {
        await slice();
        if (!live()) return;
      }
      for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        let v = D[i];
        if (x < gw - 1) v = Math.min(v, D[i + 1] + 3);
        if (y < gh - 1) {
          v = Math.min(v, D[i + gw] + 3);
          if (x < gw - 1) v = Math.min(v, D[i + gw + 1] + 4);
          if (x) v = Math.min(v, D[i + gw - 1] + 4);
        }
        D[i] = v;
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      // smooth the chamfer field so the rings read as soft curves, not stairs
      const B = new Float32Array(D);
      for (let y = 2; y < gh - 2; y++) {
        if (y % 8 === 0) {
          await slice();
          if (!live()) return;
        }
        for (let x = 2; x < gw - 2; x++) {
          let a = 0;
          for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) a += B[(y + j) * gw + x + i];
          D[y * gw + x] = a / 25;
        }
      }
    }
    const dpx = 2,
      out = new Uint8Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) out[i] = Math.min(255, Math.round(((D[i] / 3) * cell) / dpx));
    distTex.image = { data: out, width: gw, height: gh };
    distTex.needsUpdate = true;
    compMat.uniforms.uDpx.value = dpx;
    dirty = true;
  }
  let pendingResize = false;
  /** A hidden hero (display:none) has no size: wait until it shows again instead of sizing the targets to 0. */
  function resize(): Promise<void> {
    if (!ready || !cv.clientWidth || !cv.clientHeight || !visible) {
      pendingResize = true;
      return Promise.resolve();
    }
    pendingResize = false;
    W = cv.clientWidth;
    H = cv.clientHeight;
    renderer.setSize(W, H, false);
    const bw = Math.round(W * DPR),
      bh = Math.round(H * DPR);
    rtA.setSize(bw, bh);
    rtB.setSize(bw, bh);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const th = Math.max(96, Math.min(512, Math.round((256 * H) / W)));
    trail.forEach((t) => {
      t.setSize(256, th);
      renderer.setRenderTarget(t);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
    });
    renderer.setRenderTarget(null);
    trailMat.uniforms.uTx.value.set(1 / 256, 1 / th);
    trailMat.uniforms.uAsp.value = compMat.uniforms.uAsp.value = W / H;
    layout();
    return contours();
  }
  /** Window resizes, coalesced to one per frame. */
  let resizeRaf = 0;
  const onResize = () => {
    if (!resizeRaf)
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        void resize();
      });
  };

  // ---- input ----
  const target = new T.Vector2(-1, -1),
    pos = new T.Vector2(-1, -1),
    prev = new T.Vector2(-1, -1),
    tilt = new T.Vector2(),
    tiltT = new T.Vector2();
  let lastInput = performance.now(),
    stamping = false,
    pulse = 0,
    armed = true,
    idlePhase: { phase: 'sweep' | 'hold' | 'dissolve' | 'cut'; t0: number } | null = null,
    /** The idle sequence as last told to the page (`v3:idle` on the host): the proof drum's loop waits it out. */
    idleOut = false,
    /** hp > 0: the hand-off has begun (see `away`). */
    away = false,
    /** An upper bound on the trail buffer: 1 at a stamp, then max(b·decay − sub, 0) per pass (the blur never raises it). */
    trailMax = 0;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const toUV = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height] as const;
  };
  function inputAt(e: PointerEvent, jump = false) {
    const [u, v] = toUV(e);
    target.set(u, v);
    if (jump || pos.x < 0) {
      pos.set(u, v);
      prev.set(u, v);
    }
    lastInput = performance.now();
    stamping = true;
    armed = true;
    idlePhase = null;
    if (e.pointerType === 'mouse') tiltT.set((u - 0.5) * 2, (v - 0.5) * 2);
  }
  // A tap (not a mouse) toggles a full reveal (§7.1): a short press that barely moved. The mockup had this only on its
  // dev "#all" control; the spec puts it on the mark itself.
  let full = 0,
    fullTo = 0,
    fullFrom = 0,
    fullT0 = 0,
    down: { x: number; y: number; t: number } | null = null;
  const setFull = (v: number) => {
    if (v === fullTo) return;
    fullFrom = full;
    fullTo = v;
    fullT0 = performance.now();
    cv.dataset.full = String(v);
  };
  const onMove = (e: PointerEvent) => inputAt(e);
  const onDown = (e: PointerEvent) => {
    inputAt(e, true);
    pulse = 1;
    down = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = (e: PointerEvent) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && performance.now() - down.t < 300) setFull(fullTo ? 0 : 1);
    down = null;
  };
  const onCancel = () => (down = null);
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      stamping = false;
      tiltT.set(0, 0);
    }
  };
  const onKey = () => {
    lastInput = performance.now();
    armed = true;
  };
  cv.addEventListener('pointermove', onMove); // touch: horizontal drags paint (touch-action: pan-y), vertical drags scroll
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', onCancel);
  cv.addEventListener('pointerleave', onLeave);
  addEventListener('keydown', onKey);

  // ---- loop ----
  let visible = true,
    paused = false,
    stopped = false,
    running = false,
    raf = 0,
    last = performance.now(),
    introT0 = -1,
    poseKey = '',
    first = false;
  const firstFns: (() => void)[] = [];
  function frame(now: number) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    // `dt` (clamped) smooths motion; `step` (real elapsed time, in 60 fps frames) drives every decay and fade, so the
    // trail clears in the same time at any frame rate. At 60 fps step is 1 and the constants are the per-frame ones.
    const dt = Math.min((now - last) / 1000, 0.1),
      step = Math.max(0, (now - last) / 1000) * 60;
    last = now;
    // intro: the canvas clip opens (CSS, 0.8 s), and the mark settles from a quarter turn over 1.4 s
    if (introT0 < 0) {
      introT0 = now;
      lastInput = now + 1400;
    }
    const settle = 1 - OUT(Math.min(1, (now - introT0) / 1400));
    // idle: after 2.5 s without input, one diagonal sweep (0.85 s), a 0.8 s hold, then a dissolve; re-armed only by input
    let stamp = stamping,
      decay = Math.pow(0.965, step),
      sub = 0.004 * step;
    // Leaving the hero cuts a sweep or its hold to a quick dissolve: the reveal never rides the flight (polish U3).
    if (away && idlePhase && (idlePhase.phase === 'sweep' || idlePhase.phase === 'hold')) idlePhase = { phase: 'cut', t0: now };
    if (armed && !away && !idlePhase && now - lastInput > 2500) {
      idlePhase = { phase: 'sweep', t0: now };
      armed = false;
    }
    // A pointer resting on the mark stops painting once the hand-off begins, and its trail dissolves as a cut sweep's
    // does (~250 ms): the dark lozenge never rides the mark to the logo (S1).
    if (away && !idlePhase) {
      stamp = false;
      decay = Math.pow(0.94, step);
      sub = 0.01 * step;
    }
    if (idlePhase?.phase === 'cut') {
      // ~250 ms to clear the mask's 0.35 edge (0.94 per frame, less 0.01), the rest fading under it
      stamp = false;
      decay = Math.pow(0.94, step);
      sub = 0.01 * step;
      if (now - idlePhase.t0 > 600) idlePhase = null;
    } else if (idlePhase) {
      const t = (now - idlePhase.t0) / 1000;
      if (t < 0.85) {
        const k = OUT(t / 0.85);
        target.lerpVectors(sweep[0], sweep[1], k);
        if (t < dt * 1.5) {
          pos.copy(sweep[0]);
          prev.copy(sweep[0]);
        }
        stamp = true;
        decay = 1;
        sub = 0;
        idlePhase.phase = 'sweep';
      } else if (t < 1.65) {
        idlePhase.phase = 'hold';
        stamp = false;
        decay = 1;
        sub = 0;
      } else if (t < 3.2) {
        idlePhase.phase = 'dissolve';
        stamp = false;
        decay = Math.pow(0.955, step);
        sub = 0.0025 * step;
      } else idlePhase = null;
    }
    if ((idlePhase !== null) !== idleOut) {
      idleOut = idlePhase !== null;
      host.dispatchEvent(new CustomEvent('v3:idle', { bubbles: true, detail: idleOut }));
    }
    prev.copy(pos);
    if (idlePhase && idlePhase.phase === 'sweep') pos.copy(target);
    else pos.lerp(target, 1 - Math.exp(-dt * 14));
    const sp = prev.distanceTo(pos) / Math.max(dt, 1e-3);
    const tu = trailMat.uniforms;
    tu.uA.value.copy(prev);
    tu.uB.value.copy(pos);
    // on phones the trail scales with the phone-scale code (U96)
    tu.uR.value = (narrow ? 0.06 : 0.075) + pulse * 0.04 + (idlePhase ? (narrow ? 0.03 : 0.045) : 0);
    tu.uK.value = 1 + Math.min(sp * 2.8, 3.5);
    const ink = stamp || pulse > 0;
    tu.uS.value = ink ? 1 : 0;
    tu.uDecay.value = decay;
    tu.uSub.value = sub;
    pulse = Math.max(0, pulse - (step / 60) * 3);
    if (now - lastInput > 120) stamping = false;
    if (full !== fullTo) {
      const k = Math.min(1, (now - fullT0) / 850);
      full = fullFrom + (fullTo - fullFrom) * OUT(k);
      compMat.uniforms.uFull.value = full;
    }
    // tilt toward the cursor (desktop), damped
    tilt.lerp(coarse ? tiltT.set(0, 0) : tiltT, 1 - Math.exp(-dt * 5));
    applyPose(-tilt.y * 0.14, tilt.x * 0.18, settle);
    const key = `${group.rotation.x.toFixed(5)},${group.rotation.y.toFixed(5)}`,
      poseMoved = key !== poseKey;
    poseKey = key;
    // The trail runs until it is provably empty (its bound reaches 0) or through the idle sequence; a fixed timeout
    // could freeze it with ink still on it when frames are slow.
    const trailLive = ink || trailMax > 0 || idlePhase !== null;
    if (trailLive) {
      trailMax = ink ? 1 : Math.max(trailMax * decay - sub, 0);
      quad.material = trailMat;
      tu.uPrev.value = trail[0].texture;
      renderer.setRenderTarget(trail[1]);
      renderer.render(qScene, quadCam);
      trail.reverse();
    }
    const draw = poseMoved || dirty;
    if (draw) {
      renderer.shadowMap.needsUpdate = true;
      ribbon.material = bone;
      plane.material = ghostMat;
      scene.background = groundC;
      renderer.setRenderTarget(rtA);
      renderer.render(scene, camera);
      ribbon.material = obsidian;
      plane.material = obsMat;
      scene.background = obsC;
      shadowPlane.visible = false;
      renderer.setRenderTarget(rtB);
      renderer.render(scene, camera);
      ribbon.material = bone;
      plane.material = ghostMat;
      shadowPlane.visible = true;
      dirty = false;
    }
    if (draw || trailLive || full > 0) {
      renderer.setRenderTarget(null);
      quad.material = compMat;
      compMat.uniforms.uBase.value = rtA.texture;
      compMat.uniforms.uRev.value = rtB.texture;
      compMat.uniforms.uTrail.value = trail[0].texture;
      renderer.render(qScene, quadCam);
    }
    if (!first) {
      first = true;
      if (V3_TEST) progs.first = renderer.info.programs!.length;
      // the next frame is the first one on screen
      requestAnimationFrame(() => {
        if (stopped) return;
        cv.classList.add('in');
        for (const fn of firstFns.splice(0)) fn();
      });
    }
  }
  const run = () => {
    const on = ready && !stopped && !paused && visible && !document.hidden && cv.clientWidth > 0;
    if (on && pendingResize) void resize();
    if (on && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!on && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
  const io = new IntersectionObserver((es) => {
    visible = es[es.length - 1].isIntersecting;
    run();
  });
  // The host, not the canvas: the canvas is clipped to nothing until its first frame, and a clipped target never intersects.
  io.observe(host);
  document.addEventListener('visibilitychange', run);
  addEventListener('resize', onResize);

  /**
   * The slow part, off the first frame's path and cut into idle slices: the font, the ribbon one glyph at a time,
   * `compileAsync` for every program the loop uses (both scene passes, the shadow depth pass, the silhouette and the two
   * screen passes), then the contour field. The first frame comes after all of it.
   */
  (async () => {
    const font = await opts.font;
    if (stopped) return;
    codeFontName = font;
    setCode(glyphs.codeBreak ?? null);
    const slice = slicer();
    const parts: Part[] = [];
    let gi = 0;
    for (const g of glyphs.glyphs) {
      await slice();
      if (stopped) return;
      const shapes = shapesOf(g);
      if (shapes.length) parts.push(glyphPart(shapes, gi++));
    }
    await slice();
    if (stopped) return;
    ribbon.geometry.dispose();
    ribbon.geometry = ribbonOf(parts);
    // Compile every program the loop uses, in the state it draws in: three's program key holds the target's colour
    // space (any render target is linear, the screen is sRGB) and the scene's lights and shadows. The key is taken
    // synchronously inside compile(), so the target is bound only around that call, never across the await.
    const compileTo = (target: T.WebGLRenderTarget | null, s: T.Object3D, cam: T.Camera, lit?: T.Scene) => {
      renderer.setRenderTarget(target);
      const p = renderer.compileAsync(s, cam, lit);
      renderer.setRenderTarget(null);
      return p;
    };
    // the two scene passes (rtA, rtB) and the silhouette (its own target, in contours()); all linear targets
    await compileTo(rtA, scene, camera);
    ribbon.material = obsidian;
    plane.material = obsMat;
    await compileTo(rtB, scene, camera);
    ribbon.material = white;
    await compileTo(rtA, scene, camera);
    ribbon.material = bone;
    plane.material = ghostMat;
    // The shadow pass's depth program, through the ribbon's own depth material (three never compiles it ahead): into a
    // linear target, with the scene's sun and shadow as the lights, and the side three gives a caster's depth material
    // under PCF (a FrontSide caster draws its back faces).
    depthMat.side = T.BackSide;
    const pre = new T.Scene();
    pre.add(new T.Mesh(ribbon.geometry, depthMat));
    await compileTo(rtA, pre, sun.shadow.camera, scene);
    // the composite draws to the screen, the trail into its own linear target
    quad.material = compMat;
    await compileTo(null, qScene, quadCam);
    quad.material = trailMat;
    await compileTo(trail[1], qScene, quadCam);
    if (stopped) return;
    ready = true;
    if (V3_TEST) {
      progs.ready = renderer.info.programs!.length;
      readyKeys = keysNow();
    }
    await resize();
    if (stopped) return;
    run();
  })().catch((err) => {
    if (!stopped) console.error('[v3] reveal failed to start', err);
  });

  return {
    box() {
      const r = cv.getBoundingClientRect(),
        k = W > 1 ? r.width / W : 1;
      return { cx: r.left + markBox.cx * k, cy: r.top + markBox.cy * k, w: markBox.w * k, h: markBox.h * k };
    },
    pause() {
      paused = true;
      run();
    },
    resume() {
      paused = false;
      run();
    },
    away(on) {
      away = on;
    },
    residue(k) {
      const a = ghost * (1 - k);
      if (ghostMat.uniforms.uA.value === a) return;
      ghostMat.uniforms.uA.value = a;
      (shadowPlane.material as T.ShadowMaterial).opacity = SHADOW_A * (1 - k);
      compMat.uniforms.uRes.value = 1 - k;
      dirty = true;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      running = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', run);
      removeEventListener('resize', onResize);
      cancelAnimationFrame(resizeRaf);
      removeEventListener('keydown', onKey);
      cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerdown', onDown);
      cv.removeEventListener('pointerup', onUp);
      cv.removeEventListener('pointercancel', onCancel);
      cv.removeEventListener('pointerleave', onLeave);
      firstFns.length = 0;
      ribbon.geometry.dispose();
      shadowPlane.geometry.dispose();
      plane.geometry.dispose();
      quad.geometry.dispose();
      [bone, obsidian, ghostMat, obsMat, trailMat, compMat, shadowPlane.material].forEach((m) => m.dispose());
      [rtA, rtB, ...trail].forEach((t) => t.dispose());
      [env, distTex, codeU.uCode.value].forEach((t) => t.dispose());
      sun.shadow.dispose();
      depthMat.dispose();
      white.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      cv.remove();
    },
    onFirstFrame(fn) {
      if (first && cv.classList.contains('in')) fn();
      else firstFns.push(fn);
    },
  };
}
