/* reveals.js - how one look gives way to the next. The engine behind the R key's world
   switch on heyrav.in, with every number it uses open to change.

   Reveals.make(name, o, k) gives { dur, clip(p), draw(c, p, dt, now), vars?(p), soft?(p) }:
     o   the scene: { x, y } where it starts, r the distance to the farthest corner, W, H,
         tone { chips, ink, paper, accent } of the arriving look, g the glitch's three colours,
         under the leaving page's paper, mono a monospace stack, rnd a seeded random
     k   any of the reveal's settings (Reveals.params[name]); the rest keep their defaults
   clip(p) is a CSS clip-path for the arriving page at progress p (0..1); Reveals.path turns
   it into path data for a canvas. draw paints over the change. vars gives transforms for the
   two pages (--w-new-t, --w-old-t) and soft(p) a soft circular edge [x, y, from, to]. */
(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const io = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const out = p => 1 - Math.pow(1 - p, 3);
  const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  /* a ragged edge round a circle: a sum of sines in the angle, roughly -1..1 */
  const wobble = (rnd, k0, k1, fall) => {
    const h = []; let n = 0;
    for (let k = k0; k <= k1; k++) { const a = Math.pow(k, -fall); h.push([k, rnd() * TAU, rnd() * 2 - 1, a]); n += a; }
    return (a, t = 0) => { let v = 0; for (const [k, ph, w, amp] of h) v += amp * Math.sin(k * a + ph + w * t); return v / n * 1.6; };
  };
  const f = v => v.toFixed(1);
  const NONE = 'circle(0px at 0px 0px)';
  const poly = pts => 'polygon(' + pts.map(q => f(q[0]) + 'px ' + f(q[1]) + 'px').join(',') + ')';
  const loop = pts => 'M' + pts.map(q => f(q[0]) + ' ' + f(q[1])).join('L') + 'Z';
  const trace = (c, pts) => { c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); };
  const alpha = (hex, a) => { const m = /^#?(..)(..)(..)$/.exec(hex || ''); return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(255,255,255,${a})`; };
  const lum = h => { const m = /^#?(..)(..)(..)$/.exec(h || ''); if (!m) return null; return [1, 2, 3].map(i => { const v = parseInt(m[i], 16) / 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); if (x == null || y == null) return 1; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const GL = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz0123456789{}[]<>=+-*/&|;:#$%';

  /* every setting, with the value the site uses */
  const params = {
    pulli:   { dur: 1500, grid: 34, bend: .12, lobes: 3, easeIn: 1, spread: .6, open: .28, dot: 2.2 },
    glitch:  { dur: 760, jolt: 1, near: .25, code: 1, slivers: 1 },
    ripple:  { dur: 1400, rings: 26, soft: .16, push: .012, wash: 1, trail: 2.4 },
    pulse:   { dur: 620, rings: 3, gap: .1, width: 2.5 },
    portal:  { dur: 1400, rag: .17, fine: .06, glitter: 1, rim: .9 },
    ink:     { dur: 1150, reach: 1.75, lobes: .16, pace: .55, drops: 14 },
    dither:  { dur: 760, cell: 16, steps: 13, bayer: .2 },
    weave:   { dur: 1300, band: 30, span: .5 },
    tide:    { dur: 1300, swell: 140, chop: 1, bubbles: 5 },
    curtain: { dur: 1400, wave: 34, rays: 6 },
    circle:  { dur: 700 },
    hybrid:  { bursts: 4, jolt: 3, bands: .16, lag: .05 },
  };
  const opts = (name, k) => Object.assign({}, params[name], k || {});

  const FX = {
    /* the hero's ripple: a train of crests leaves the start behind one bright contact ring;
       green, cyan and magenta wash through the wake and die out, and the new page comes in
       under a soft edge, pushed a touch outward */
    ripple({ x, y, r, W, H }, K) {
      const far = r * 1.12, SOFT = Math.max(60, r * K.soft), Kk = K.rings / r, TRAIL = K.trail / r;
      const AUR = ['rgba(141,232,172,', 'rgba(150,236,240,', 'rgba(236,170,250,'];
      const front = p => far * io(p) + SOFT;
      const soft = p => { const F = front(p); return [x, y, Math.max(0, F - SOFT), F]; };
      return {
        dur: K.dur, soft,
        clip: p => p <= 0 ? NONE : 'inset(-40px)',
        vars(p) {
          const [, , e, F] = soft(p);
          return { '--w-mask': `radial-gradient(circle at ${f(x)}px ${f(y)}px, #000 ${f(e)}px, transparent ${f(F)}px)`,
            '--w-new-t': `scale(${(1 + K.push * (1 - io(p))).toFixed(4)})`, '--w-old-t': `scale(${(1 - K.push / 2 * Math.sin(Math.PI * p)).toFixed(4)})` };
        },
        draw(c, p) {
          const F = front(p) - SOFT * .5, fade = clamp(1 - (p - .75) / .25); if (F <= 0 || !fade) return;
          if (K.wash > 0) {
            const w0 = Math.max(0, F - r * .45), g = c.createRadialGradient(x, y, w0, x, y, F + SOFT * .4), a = fade * K.wash;
            g.addColorStop(0, AUR[2] + '0)'); g.addColorStop(.45, AUR[2] + (.22 * a) + ')'); g.addColorStop(.75, AUR[1] + (.3 * a) + ')'); g.addColorStop(.92, AUR[0] + (.34 * a) + ')'); g.addColorStop(1, AUR[0] + '0)');
            c.fillStyle = g; c.fillRect(0, 0, W, H);
          }
          const sp = TAU / Kk * .5;
          for (let rr = F - (F * .35) % sp - sp * .3; rr > 0 && F - rr < r * .95; rr -= sp) {
            const a = Math.exp(-(F - rr) * TRAIL) * .55 * fade;
            c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 2; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.stroke();
            c.strokeStyle = `rgba(20,40,50,${a * .25})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, rr + 3, 0, TAU); c.stroke();
          }
          c.strokeStyle = `rgba(255,255,255,${.9 * fade})`; c.lineWidth = 3; c.beginPath(); c.arc(x, y, F, 0, TAU); c.stroke();
          c.strokeStyle = AUR[1] + (.6 * fade) + ')'; c.lineWidth = 9; c.beginPath(); c.arc(x, y, F + 5, 0, TAU); c.stroke();
        },
      };
    },

    /* the hero word's glitch, page wide: bands of the new page tear in and out in steps, the
       pages jolt apart, colour fringes run along the tears and code flickers through */
    glitch({ y, W, H, tone, rnd, g, mono }, K) {
      const AT = [0, .1, .21, .33, .46, .58, .7, .82, .92], COVER = [.14, .34, .2, .56, .42, .74, .9, 1, 1];
      const k = (Math.min(1, W / 1280) * .6 + .4) * K.jolt, J = [[-16, 11], [9, -7], [-6, 13], [12, -9], [-5, 5], [7, -4], [-3, 2], [0, 0], [0, 0]];
      const glyphs = n => Array.from({ length: n }, () => GL[(rnd() * GL.length) | 0]).join('');
      const plan = AT.map((_, i) => {
        const bands = [];
        if (COVER[i] >= 1) bands.push([0, H]);
        else for (let Y = 0; Y < H;) { const h = 6 + Math.pow(rnd(), 2) * 96, near = Math.abs(Y + h / 2 - y) < 140; if (rnd() < COVER[i] + (near ? K.near : 0)) bands.push([Y, h]); Y += h; }
        const slivers = Array.from({ length: COVER[i] >= 1 ? 0 : Math.round((4 + ((rnd() * 5) | 0)) * K.slivers) }, () => [rnd() * W * .6, rnd() * H, W * (.15 + rnd() * .6), 1 + rnd() * 3, g[(rnd() * 3) | 0]]);
        const code = Array.from({ length: i < 5 ? Math.round((5 + ((rnd() * 6) | 0)) * K.code) : 0 }, () => [rnd() * W, rnd() * H, glyphs(6 + ((rnd() * 22) | 0))]);
        return { bands, slivers, code, dx: J[i].map(v => v * k) };
      });
      const step = p => { let i = 0; while (i + 1 < AT.length && p >= AT[i + 1]) i++; return i; };
      return {
        dur: K.dur,
        vars: p => { const d = plan[step(p)].dx; return { '--w-new-t': `translateX(${f(d[0])}px)`, '--w-old-t': `translateX(${f(d[1])}px)` }; },
        clip(p) {
          if (p <= 0) return NONE; const st = plan[step(p)];
          if (st.bands.length === 1 && st.bands[0][1] >= H) return 'inset(-40px)';
          let s = ''; for (const [Y, h] of st.bands) s += `M-40 ${f(Y)}H${W + 40}v${f(h)}H-40z`;
          return s ? `path("${s}")` : NONE;
        },
        draw(c, p) {
          const st = plan[step(p)], [nx, ox] = st.dx;
          if (ox > 0) { c.fillStyle = g[1]; c.fillRect(0, 0, ox, H); } else if (ox < 0) { c.fillStyle = g[0]; c.fillRect(W + ox, 0, -ox, H); }
          for (const [Y, h] of st.bands) { if (h >= H) continue;
            c.fillStyle = g[0]; c.fillRect(nx - 4, Y - 1, W + 8, 2);
            c.fillStyle = g[1]; c.fillRect(nx + 3, Y + h - 1, W, 2);
          }
          c.globalAlpha = .75;
          for (const [sx, sy, sw, sh, col] of st.slivers) { c.fillStyle = col; c.fillRect(sx, sy, sw, sh); }
          c.globalAlpha = .7; c.fillStyle = tone.ink; c.font = `13px ${mono}`;
          for (const [cx, cy, t] of st.code) c.fillText(t, cx, cy);
          c.globalAlpha = 1;
        },
      };
    },

    /* the quiet one: the key's pulse. Rings in the arriving colours ripple out and the new
       page follows the first of them */
    pulse({ x, y, r, tone }, K) {
      const R = p => r * 1.04 * out(p), cols = tone.chips;
      return {
        dur: K.dur,
        clip: p => p <= 0 ? NONE : `circle(${f(R(p))}px at ${f(x)}px ${f(y)}px)`,
        draw(c, p) {
          for (let i = 0; i < K.rings; i++) {
            const q = clamp((p - i * K.gap) / (1 - K.gap)); if (!q || q >= 1) continue;
            const rr = r * 1.04 * out(q) * (1 + i * .035), a = (1 - q) * .75, col = cols[i % 3];
            c.strokeStyle = alpha(/^#[0-9a-f]{6}$/i.test(col) ? col : tone.accent, a); c.lineWidth = K.width * (1 - q) + .5;
            c.beginPath(); c.arc(x, y, rr, 0, TAU); c.stroke();
          }
        },
      };
    },

    /* a ragged rift: the new page shows through a dark rim full of glitter */
    portal({ x, y, r, W, H, tone, rnd }, K) {
      const R1 = r * 1.42, big = wobble(rnd, 2, 7, 1), fine = wobble(rnd, 9, 46, .55), N = 220;
      const rad = (a, p) => Math.max(0, R1 * io(p) * (1 + K.rag * big(a, p * 3) + K.fine * fine(a, p * 5)));
      const pts = p => { const o = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, d = rad(a, p); o.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); } return o; };
      const motes = [], cols = ['#ffffff', '#ffffff', '#fff4d6', tone.chips[2], tone.accent];
      return {
        dur: K.dur,
        clip: p => p <= 0 ? NONE : poly(pts(p)),
        draw(c, p, dt) {
          const R = R1 * io(p), P = pts(p), dim = clamp(1 - (p - .5) / .45) * K.rim / .9;
          if (dim > 0 && R > 2) {
            c.save(); trace(c, P); c.clip();
            const gr = c.createRadialGradient(x, y, R * .4, x, y, R * 1.12);
            gr.addColorStop(0, 'rgba(5,6,12,0)'); gr.addColorStop(.6, `rgba(5,6,12,${Math.min(1, .9 * dim)})`); gr.addColorStop(1, `rgba(5,6,12,${Math.min(1, .97 * dim)})`);
            c.fillStyle = gr; c.fillRect(0, 0, W, H); c.restore();
          }
          c.globalCompositeOperation = 'lighter';
          const born = p < .9 ? Math.round(Math.min(110, 18 + R * .14) * dt * 60 * K.glitter) : 0;
          for (let i = 0; i < born; i++) {
            const a = rnd() * TAU, inner = rnd() < .35, d = rad(a, p) * (inner ? .55 + rnd() * .35 : .88 + rnd() * .16);
            motes.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * (8 + rnd() * 40), vy: Math.sin(a) * (8 + rnd() * 40), age: 0, life: .35 + rnd() * .7,
              s: .5 + Math.pow(rnd(), 3) * 2.6, col: cols[(rnd() * cols.length) | 0], star: rnd() < .022, tw: 6 + rnd() * 14 });
          }
          for (let i = motes.length - 1; i >= 0; i--) {
            const m = motes[i]; m.age += dt; if (m.age > m.life) { motes.splice(i, 1); continue; }
            m.x += m.vx * dt; m.y += m.vy * dt;
            const k = (1 - m.age / m.life) * (.55 + .45 * Math.sin(m.age * m.tw));
            c.fillStyle = alpha(m.col.length === 7 ? m.col : '#ffffff', k);
            if (m.star) {
              const L = 14 + m.s * 16;
              for (const [dx, dy, l] of [[1, 0, L], [0, 1, L * .8]]) {
                const gr = c.createLinearGradient(m.x - dx * l, m.y - dy * l, m.x + dx * l, m.y + dy * l);
                gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, `rgba(255,255,255,${k})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
                c.fillStyle = gr; c.fillRect(m.x - dx * l - dy * .6, m.y - dy * l - dx * .6, dx * 2 * l + dy * 1.2, dy * 2 * l + dx * 1.2);
              }
              c.fillStyle = `rgba(255,255,255,${k})`; c.beginPath(); c.arc(m.x, m.y, m.s * 1.1, 0, TAU); c.fill();
            } else if (m.s < 1.3) c.fillRect(m.x, m.y, m.s, m.s);
            else { c.beginPath(); c.arc(m.x, m.y, m.s * .7, 0, TAU); c.fill(); }
          }
          if (p < .22) {
            const k = 1 - p / .22, rr = 30 + 260 * p, gr = c.createRadialGradient(x, y, 0, x, y, rr);
            gr.addColorStop(0, `rgba(255,255,255,${.95 * k})`); gr.addColorStop(.25, `rgba(255,246,220,${.5 * k})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = gr; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
          }
          c.globalCompositeOperation = 'source-over';
        },
      };
    },

    /* a blot of ink: lobes run at their own pace, drops land ahead of the edge */
    ink({ x, y, r, tone, rnd }, K) {
      const R1 = r * K.reach, lobe = wobble(rnd, 2, 6, .8), finger = wobble(rnd, 7, 30, .5), pace = wobble(rnd, 1, 5, 1), N = 180;
      const rad = (a, p) => { const sm = p * p * (3 - 2 * p), q = Math.pow(sm, Math.max(.45, 1 + K.pace * pace(a))); return R1 * q * (1 - K.lobes * 1.25 + K.lobes * lobe(a) + .05 * finger(a, p * 2)); };
      const pts = p => { const o = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, d = rad(a, p); o.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); } return o; };
      const drops = Array.from({ length: K.drops }, () => ({ a: rnd() * TAU, k: 1.08 + rnd() * .3, at: .05 + rnd() * .45, s: 3 + rnd() * 11 }));
      const dropPts = (d, p) => { const g = clamp((p - d.at) / .18); if (!g) return null; const c0 = rad(d.a, d.at + .12) * d.k, cx = x + Math.cos(d.a) * c0, cy = y + Math.sin(d.a) * c0, s = d.s * out(g) * (1 + p);
        return Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i / 10 * TAU) * s, cy + Math.sin(i / 10 * TAU) * s]); };
      return {
        dur: K.dur,
        clip: p => { if (p <= 0) return NONE; let s = loop(pts(p)); for (const d of drops) { const q = dropPts(d, p); if (q) s += loop(q); } return `path("${s}")`; },
        draw(c, p) {
          const k = clamp(1 - (p - .7) / .3); if (!k) return;
          const P = pts(p); trace(c, P);
          c.lineJoin = 'round'; c.strokeStyle = alpha(tone.ink, .07 * k); c.lineWidth = 12; c.stroke();
          c.strokeStyle = alpha(tone.ink, .2 * k); c.lineWidth = 2.2; c.stroke();
          for (const d of drops) { const q = dropPts(d, p); if (q) { trace(c, q); c.strokeStyle = alpha(tone.ink, .25 * k); c.lineWidth = 1.5; c.stroke(); } }
        },
      };
    },

    /* the page flips cell by cell outward, in steps, a wave of the new colours at the front */
    dither({ x, y, r, W, H, tone }, K) {
      const S = K.cell, cols = Math.ceil(W / S), rows = Math.ceil(H / S), BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      const thr = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) thr[j * cols + i] = Math.hypot((i + .5) * S - x, (j + .5) * S - y) / r * (1 - K.bayer) + BAY[(j & 3) * 4 + (i & 3)] / 16 * K.bayer;
      const STEPS = K.steps, q = p => Math.floor(p * STEPS) / STEPS * 1.03;
      return {
        dur: K.dur, grid: Math.max(2, Math.round(S / 4)),
        clip(p) {
          const t = q(p); if (t <= 0) return NONE; let s = '';
          for (let j = 0; j < rows; j++) for (let i = 0; i < cols;) {
            if (thr[j * cols + i] < t) { let k = i; while (k < cols && thr[j * cols + k] < t) k++; s += `M${i * S} ${j * S}h${(k - i) * S}v${S}h${(i - k) * S}z`; i = k; } else i++;
          }
          return s ? `path("${s}")` : NONE;
        },
        draw(c, p) {
          const t = q(p), band = 1.4 / STEPS, pal = tone.chips, foot = Math.max(1, Math.round(S * .19));
          for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
            const v = thr[j * cols + i]; if (v < t && v > t - band) { c.fillStyle = pal[(i * 7 + j * 13) % 3]; c.fillRect(i * S, j * S, S, S); c.fillStyle = 'rgba(20,24,61,.9)'; c.fillRect(i * S, j * S + S - foot, S, foot); }
          }
        },
      };
    },

    /* the dots come first. A lattice of pulli is laid out from the start, then each dot
       opens into a diamond (the kolam's own grid, turned 45°) until the diamonds meet. When a
       dot is reached: its distance, bent by a mix of sines so the front undulates, then
       eased in, so the wave leaves slowly and gathers pace as it spreads */
    pulli({ x, y, r, W, H, tone, rnd, under }, K) {
      const G = K.grid, cols = Math.ceil(W / G) + 1, rows = Math.ceil(H / G) + 1, dots = [];
      const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU], A = K.bend, L = K.lobes;
      const reach = (px, py) => {
        const d = Math.hypot(px - x, py - y) / (r + G), a = Math.atan2(py - y, px - x);
        const w = .5 * Math.sin(L * a + d * 7 + ph[0]) + .3 * Math.sin((L + 2) * a - d * 11 + ph[1]) + .2 * Math.sin(px / W * 9 + py / H * 6 + ph[2]);
        const b = clamp(d * (1 - A) + A * (.5 + .5 * w) * Math.min(1, d * 4));
        const eased = Math.acos(1 - b) / (Math.PI / 2);                   // inverse of ease-in sine
        return b + (eased - b) * K.easeIn;
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const px = i * G + (W % G) / 2, py = j * G + (H % G) / 2; dots.push([px, py, reach(px, py)]); }
      const S = K.spread, O = K.open, lead = .12;
      const lay = (d, p) => clamp((p - d * S) / .12), open = (d, p) => io(clamp((p - lead - d * S) / O));
      const flour = contrast(tone.accent, under) >= 2.2 ? tone.accent : contrast(tone.ink, under) >= 2.2 ? tone.ink : tone.paper;
      return {
        dur: K.dur,
        clip(p) {
          if (p <= lead) return NONE; let s = '';
          for (const [px, py, d] of dots) { const h = open(d, p) * G * 1.02; if (h < .5) continue; s += `M${f(px)} ${f(py - h)}l${f(h)} ${f(h)}l${f(-h)} ${f(h)}l${f(-h)} ${f(-h)}z`; }
          return s ? `path("${s}")` : NONE;
        },
        draw(c, p) {
          const k = clamp(1 - (p - .82) / .18); if (!k) return;
          c.fillStyle = alpha(flour, .95 * k); c.strokeStyle = alpha(flour, .8 * k); c.lineWidth = 1.4; c.beginPath();
          for (const [px, py, d] of dots) {
            const l = lay(d, p), o = open(d, p); if (!l || o >= 1) continue;
            const rr = K.dot * out(l) * (1 - o * .6); c.moveTo(px + rr, py); c.arc(px, py, rr, 0, TAU);
          }
          c.fill(); c.beginPath();
          for (const [px, py, d] of dots) {
            const o = open(d, p); if (o <= 0 || o >= .95) continue; const h = o * G * 1.02;
            c.moveTo(px, py - h); c.lineTo(px + h, py); c.lineTo(px, py + h); c.lineTo(px - h, py); c.closePath();
          }
          c.stroke();
        },
      };
    },

    /* woven in, row by row, from either side, starting at the start's row */
    weave({ y, W, H, tone }, K) {
      const B = K.band, rows = Math.ceil(H / B), span = K.span;
      const at = j => Math.abs((j + .5) * B - y) / H * (1 - span);
      const q = (j, p) => io(clamp((p - at(j)) / span));
      return {
        dur: K.dur,
        clip(p) {
          if (p <= 0) return NONE; let s = '';
          for (let j = 0; j < rows; j++) { const w = q(j, p) * W; if (w <= 0) continue; const x0 = j % 2 ? W - w : 0; s += `M${f(x0)} ${j * B}h${f(w)}v${B}h${f(-w)}z`; }
          return s ? `path("${s}")` : NONE;
        },
        draw(c, p) {
          for (let j = 0; j < rows; j++) {
            const k = q(j, p); if (k <= 0 || k >= 1) continue;
            const left = !(j % 2), lead = left ? k * W : W - k * W, cy = j * B + B / 2, tail = left ? lead - 180 : lead + 180;
            const g = c.createLinearGradient(tail, 0, lead, 0); g.addColorStop(0, alpha(tone.accent, 0)); g.addColorStop(1, alpha(tone.accent, .95));
            c.strokeStyle = g; c.lineWidth = 2.4; c.beginPath(); c.moveTo(tail, cy); c.lineTo(lead, cy); c.stroke();
            c.fillStyle = alpha(tone.accent, 1); c.fillRect(lead - 1, j * B, 2, B);
            c.fillStyle = tone.paper; c.beginPath(); c.arc(lead, cy, 3.2, 0, TAU); c.fill();
          }
        },
      };
    },

    /* water rises from below, swelling under the start, with foam and bubbles */
    tide({ x, W, H, rnd }, K) {
      const sea = (X, p) => H + 40 - io(p) * (H + 90 + K.swell) + K.chop * (16 * Math.sin(X / 95 + p * 7) + 9 * Math.sin(X / 41 - p * 11 + 1.3) + 5 * Math.sin(X / 19 + p * 17))
        - K.swell * Math.sin(Math.PI * Math.min(p * 1.3, 1)) * Math.exp(-Math.pow((X - x) / (W * .22), 2));
      const line = p => { const o = []; for (let X = -12; X <= W + 12; X += 12) o.push([X, sea(X, p)]); return o; };
      const bubbles = [];
      return {
        dur: K.dur,
        clip: p => p <= 0 ? NONE : poly(line(p).concat([[W + 12, H + 400], [-12, H + 400]])),
        draw(c, p, dt) {
          const L = line(p), k = clamp(1 - (p - .8) / .2);
          c.beginPath(); L.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]));
          c.strokeStyle = `rgba(255,255,255,${.28 * k})`; c.lineWidth = 7; c.stroke();
          c.strokeStyle = `rgba(255,255,255,${.85 * k})`; c.lineWidth = 1.8; c.stroke();
          if (p < .85) for (let i = 0; i < K.bubbles; i++) { const X = rnd() * W; bubbles.push({ x: X, y: sea(X, p) + 14 + rnd() * 120, r: 1.5 + rnd() * 4, v: 50 + rnd() * 110, age: 0, life: .5 + rnd() * .7, ph: rnd() * TAU }); }
          c.lineWidth = 1.2;
          for (let i = bubbles.length - 1; i >= 0; i--) {
            const b = bubbles[i]; b.age += dt; if (b.age > b.life) { bubbles.splice(i, 1); continue; }
            b.y -= b.v * dt; const bx = b.x + Math.sin(b.age * 9 + b.ph) * 3, a = (1 - b.age / b.life) * .7;
            c.strokeStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.arc(bx, b.y, b.r, 0, TAU); c.stroke();
          }
        },
      };
    },

    /* a curtain of light parts from the start, its two edges glowing */
    curtain({ x, W, H, tone }, K) {
      const D = p => io(p) * (Math.max(x, W - x) + 240);
      const edge = (Y, p, side) => { const d = D(p), amp = Math.min(1, d / 140) * K.wave / 34;
        return x + side * d + amp * (34 * Math.sin(Y / 150 + side * p * 4 + (side > 0 ? 1 : 0)) + 15 * Math.sin(Y / 57 - side * p * 6 + 2)); };
      const col = (side, p) => { const o = []; for (let Y = -20; Y <= H + 20; Y += 16) o.push([Math.max(side < 0 ? -1e4 : x, Math.min(side < 0 ? x : 1e4, edge(Y, p, side))), Y]); return o; };
      const lights = [tone.chips[1], tone.chips[2], '#8ff7ff'];
      return {
        dur: K.dur,
        clip: p => p <= 0 ? NONE : poly(col(1, p).concat(col(-1, p).reverse())),
        draw(c, p, dt, now) {
          const k = clamp(1 - (p - .78) / .22); if (!k) return;
          c.globalCompositeOperation = 'lighter';
          for (const side of [-1, 1]) {
            const L = col(side, p), g = c.createLinearGradient(0, 0, 0, H);
            g.addColorStop(0, alpha(lights[2], 1)); g.addColorStop(.45, alpha(lights[0], 1)); g.addColorStop(1, alpha(lights[1], 1));
            c.strokeStyle = g;
            for (const [w, a] of [[34, .1], [12, .22], [3, .85]]) { c.globalAlpha = a * k; c.lineWidth = w; c.beginPath(); L.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke(); }
            for (let n = 1; n <= K.rays; n++) {
              c.globalAlpha = k * .1 * (.5 + .5 * Math.sin(now / 90 + n * 1.7)); c.lineWidth = 2 + n;
              c.beginPath(); L.forEach((q, i) => { const X = q[0] + side * n * 9; i ? c.lineTo(X, q[1]) : c.moveTo(X, q[1]); }); c.stroke();
            }
          }
          c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        },
      };
    },

    /* the plain one: a circle from the start */
    circle({ x, y, r }, K) {
      return { dur: K.dur, clip: p => p <= 0 ? NONE : `circle(${f(r * io(p))}px at ${f(x)}px ${f(y)}px)` };
    },
  };

  /* any clip made here, as path data drawn clockwise, so unions are plain concatenation */
  function path(clip, W, H) {
    if (!clip || clip === NONE) return '';
    if (clip.startsWith('path("')) return clip.slice(6, -2);
    if (clip.startsWith('inset(')) return `M-40 -40H${W + 40}V${H + 40}H-40Z`;
    const n = clip.match(/-?[\d.]+/g).map(Number);
    if (clip.startsWith('polygon(')) { let s = ''; for (let i = 0; i < n.length; i += 2) s += (i ? 'L' : 'M') + n[i] + ' ' + n[i + 1]; return s + 'Z'; }
    if (clip.startsWith('circle(')) { const [R, cx, cy] = n; if (R <= 0) return ''; let s = ''; for (let i = 0; i < 64; i++) { const a = i / 64 * TAU; s += (i ? 'L' : 'M') + f(cx + Math.cos(a) * R) + ' ' + f(cy + Math.sin(a) * R); } return s + 'Z'; }
    return '';
  }

  /* hybrids: any reveal, hit by short glitch bursts. In each it stutters back or skips ahead,
     torn bands of the new page flash in elsewhere, both pages jolt, fringes and code flicker */
  function hybrid(base, { W, H, rnd, g, mono, tone }, k) {
    const K = opts('hybrid', k), s = Math.min(1, W / 1280) * .6 + .4, grid = base.grid || 0;
    const n = Math.max(1, Math.round(base.dur < 800 ? 1 : K.bursts));
    const BURSTS = n === 1 ? [[.3, .1]] : Array.from({ length: n }, (_, i) => [.08 + i * (.7 / n), .06 + (i % 3) * .01]);
    const plans = BURSTS.map(() => {
      const bands = []; for (let Y = 0; Y < H;) { const h = 5 + Math.pow(rnd(), 2) * 70; if (rnd() < K.bands) bands.push([Y, h]); Y += h; }
      const jolt = a => { const v = (rnd() < .5 ? -1 : 1) * (a + rnd() * a) * s; return grid ? Math.round(v / grid) * grid || grid : v; };
      return { bands, dx: [jolt(K.jolt), jolt(K.jolt * .83)], lag: (rnd() < .6 ? -1 : 1) * K.lag * (.8 + rnd() * 1.2),
        slivers: Array.from({ length: 3 + ((rnd() * 4) | 0) }, () => [rnd() * W * .6, rnd() * H, W * (.15 + rnd() * .5), 1 + rnd() * 3, g[(rnd() * 3) | 0]]),
        code: Array.from({ length: 3 + ((rnd() * 5) | 0) }, () => [rnd() * W, rnd() * H, Array.from({ length: 6 + ((rnd() * 18) | 0) }, () => GL[(rnd() * GL.length) | 0]).join('')]) };
    });
    const at = p => { const i = BURSTS.findIndex(([s0, l]) => p >= s0 && p < s0 + l); return i < 0 ? null : { pl: plans[i], flip: (p - BURSTS[i][0]) / BURSTS[i][1] < .5 ? 1 : -.6 }; };
    return {
      dur: base.dur, soft: base.soft && (p => { const b = at(p); return base.soft(b ? clamp(p + b.pl.lag) : p); }),
      clip(p) { const b = at(p); if (!b) return base.clip(p); let s = path(base.clip(clamp(p + b.pl.lag)), W, H); for (const [Y, h] of b.pl.bands) s += `M-40 ${f(Y)}H${W + 40}v${f(h)}H-40z`; return s ? `path("${s}")` : NONE; },
      vars(p) { const b = at(p), v = base.vars ? base.vars(p) : {}; if (!b) return Object.assign({ '--w-new-t': 'none', '--w-old-t': 'none' }, v);
        return Object.assign({}, v, { '--w-new-t': `translateX(${f(b.pl.dx[0] * b.flip)}px)`, '--w-old-t': `translateX(${f(b.pl.dx[1] * b.flip)}px)` }); },
      draw(c, p, dt, now) {
        const b = at(p);
        if (!b) { base.draw && base.draw(c, p, dt, now); return; }
        const nx = b.pl.dx[0] * b.flip, ox = b.pl.dx[1] * b.flip;
        c.save(); c.translate(nx, 0); base.draw && base.draw(c, clamp(p + b.pl.lag), dt, now); c.restore();
        if (ox > 0) { c.fillStyle = g[1]; c.fillRect(0, 0, ox, H); } else if (ox < 0) { c.fillStyle = g[0]; c.fillRect(W + ox, 0, -ox, H); }
        for (const [Y, h] of b.pl.bands) { c.fillStyle = g[0]; c.fillRect(nx - 4, Y - 1, W + 8, 2); c.fillStyle = g[1]; c.fillRect(nx + 3, Y + h - 1, W, 2); }
        c.globalAlpha = .75; for (const [sx, sy, sw, sh, col] of b.pl.slivers) { c.fillStyle = col; c.fillRect(sx, sy, sw, sh); }
        c.globalAlpha = .7; c.fillStyle = tone.ink; c.font = `13px ${mono}`; for (const [cx, cy, t] of b.pl.code) c.fillText(t, cx, cy);
        c.globalAlpha = 1;
      },
    };
  }

  function make(name, o, k, glitch) {
    if (!FX[name]) return null;
    const fx = FX[name](o, opts(name, k));
    return glitch && name !== 'glitch' ? hybrid(fx, o, glitch === true ? null : glitch) : fx;
  }

  window.Reveals = { make, hybrid, path, params, names: Object.keys(FX), NONE, rng, contrast, clamp, io };
})();
