import { useEffect, useRef } from "react";

/*
 * Ambient background: a slow-drifting network of wallet nodes. Every so often
 * a signal pulse travels along a link and hops on to neighbours, leaving a
 * sonar ring where it lands. Colours come from the signal palette in
 * tailwind.config.js (sig-smart, sig-whale, sig-anomaly).
 *
 * Purely decorative: fixed behind the content, no pointer events, paused when
 * the tab is hidden or the canvas is offscreen, and a single still frame when
 * the user prefers reduced motion.
 *
 * Text-aware: free-standing text (page titles, subtitles, section labels, the
 * demo banner, the footer) gets a soft "quiet zone" where the network is
 * mostly erased, so it stays bright in empty areas and faint behind words.
 * Text inside glass cards already sits on an 82% opaque panel.
 */

const NODE_RGB = "0,255,136";
const SIGNALS = [
  { rgb: "0,255,136", weight: 0.5 },   // Smart Money In
  { rgb: "56,189,248", weight: 0.33 }, // Whale Move
  { rgb: "251,191,36", weight: 0.17 }, // Anomaly
];

// Free-standing text that sits straight on the background.
const TEXT_SELECTOR = [
  "main h1", "main h2", "main h3", "main p", "main label", "main [role='alert']",
  "footer span", "[role='status'] p",
].join(",");
// Text inside these already has its own opaque backdrop.
const BACKED_SELECTOR = ".glass-card, .glass-panel, [role='dialog']";
// Feathered erase around each text box: [padding px, erase alpha]. Inside the
// box about 10% of the network is left (0.65 * 0.65 * 0.25).
const QUIET_LAYERS = [[22, 0.35], [11, 0.35], [3, 0.75]];

const rand = (a, b) => a + Math.random() * (b - a);

function pickSignal() {
  let r = Math.random();
  for (let i = 0; i < SIGNALS.length; i++) {
    r -= SIGNALS[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

// Pre-rendered glow so pulses do not need shadowBlur every frame.
function makeGlow(rgb) {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.18, `rgba(${rgb},0.75)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.18)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function makeNode(w, h) {
  const speed = rand(5, 13); // px per second
  const angle = rand(0, Math.PI * 2);
  return {
    x: rand(0, w),
    y: rand(0, h),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: rand(0.9, 2.1),
    phase: rand(0, Math.PI * 2),
    neighbours: [],
  };
}

export default function SignalNetwork() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return undefined;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const glows = SIGNALS.map((s) => makeGlow(s.rgb));

    let w = 0;
    let h = 0;
    let nodes = [];
    let pulses = [];
    let rings = [];
    let linkDist = 150;
    let frameMs = 1000 / 60;
    let maxPulses = 8;
    let spawnIn = 0.4;
    let clock = 0;
    let raf = 0;
    let last = 0;
    let running = false;
    let onScreen = true;
    let textEls = [];
    let zones = [];
    let elsDirty = true;
    let zonesDirty = true;
    let zonesAt = 0;
    const root = canvas.parentElement || document.body;
    const range = document.createRange();

    function targetCount() {
      const area = w * h;
      return w < 640
        ? Math.round(Math.min(40, Math.max(20, area / 11000)))
        : Math.round(Math.min(95, Math.max(28, area / 14000)));
    }

    function resize() {
      const nw = canvas.clientWidth || window.innerWidth;
      const nh = canvas.clientHeight || window.innerHeight;
      if (!nw || !nh) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(nw * dpr);
      canvas.height = Math.round(nh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keep existing nodes where they were (scaled), then add or drop to fit.
      if (w && h) {
        const sx = nw / w;
        const sy = nh / h;
        for (const n of nodes) { n.x *= sx; n.y *= sy; }
      }
      w = nw;
      h = nh;
      const small = w < 640;
      linkDist = small ? 108 : 150;
      frameMs = small ? 1000 / 30 : 1000 / 60;
      const count = targetCount();
      maxPulses = Math.max(6, Math.round(count / 4));
      while (nodes.length < count) nodes.push(makeNode(w, h));
      if (nodes.length > count) {
        nodes.length = count;
        pulses = [];
        rings = [];
      }
      link();
    }

    function link() {
      const d2max = linkDist * linkDist;
      for (const n of nodes) n.neighbours.length = 0;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          if (dx * dx + dy * dy < d2max) {
            a.neighbours.push(j);
            b.neighbours.push(i);
          }
        }
      }
    }

    function spawnPulse(from, type, hops, exclude = -1) {
      const options = nodes[from].neighbours.filter((j) => j !== exclude);
      if (!options.length) return;
      const to = options[(Math.random() * options.length) | 0];
      pulses.push({ from, to, t: 0, type, hops, speed: rand(95, 150) });
    }

    function step(dt) {
      clock += dt;
      const m = 12;
      for (const n of nodes) {
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        if (n.x < -m) { n.x = -m; n.vx = Math.abs(n.vx); }
        else if (n.x > w + m) { n.x = w + m; n.vx = -Math.abs(n.vx); }
        if (n.y < -m) { n.y = -m; n.vy = Math.abs(n.vy); }
        else if (n.y > h + m) { n.y = h + m; n.vy = -Math.abs(n.vy); }
      }
      link();

      spawnIn -= dt;
      if (spawnIn <= 0 && pulses.length < maxPulses && nodes.length) {
        spawnPulse((Math.random() * nodes.length) | 0, pickSignal(), 0);
        spawnIn = rand(0.15, 0.5);
      }

      const arrived = [];
      for (const p of pulses) {
        const a = nodes[p.from];
        const b = nodes[p.to];
        if (!a || !b) { p.t = 2; continue; }
        const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        p.t += (p.speed * dt) / dist;
        if (p.t >= 1) arrived.push(p);
      }
      pulses = pulses.filter((p) => p.t < 1);
      for (const p of arrived) {
        if (!nodes[p.to]) continue;
        rings.push({ node: p.to, age: 0, type: p.type });
        // Signals propagate: most hop on once or twice before fading out.
        if (p.hops < 3 && Math.random() < 0.6) spawnPulse(p.to, p.type, p.hops + 1, p.from);
      }

      for (const r of rings) r.age += dt;
      rings = rings.filter((r) => r.age < 1.6 && nodes[r.node]);
    }

    function draw(still = false) {
      ctx.clearRect(0, 0, w, h);

      // Links
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (const j of a.neighbours) {
          if (j <= i) continue;
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const alpha = (1 - d / linkDist) * 0.22;
          if (alpha <= 0.004) continue;
          ctx.strokeStyle = `rgba(${NODE_RGB},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Nodes
      for (const n of nodes) {
        const twinkle = still ? 1 : 0.7 + 0.3 * Math.sin(clock * 0.9 + n.phase);
        ctx.fillStyle = `rgba(${NODE_RGB},${(0.65 * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sonar rings where a signal landed
      for (const r of rings) {
        const n = nodes[r.node];
        const k = r.age / 1.6;
        ctx.strokeStyle = `rgba(${SIGNALS[r.type].rgb},${((1 - k) * 0.6).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 3 + k * 32, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pulses: lit link, short trail and a glowing head
      for (const p of pulses) {
        const a = nodes[p.from];
        const b = nodes[p.to];
        const rgb = SIGNALS[p.type].rgb;
        const hx = a.x + (b.x - a.x) * p.t;
        const hy = a.y + (b.y - a.y) * p.t;
        const tt = Math.max(0, p.t - 0.35);
        const tx = a.x + (b.x - a.x) * tt;
        const ty = a.y + (b.y - a.y) * tt;

        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${rgb},0.24)`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        const trail = ctx.createLinearGradient(tx, ty, hx, hy);
        trail.addColorStop(0, `rgba(${rgb},0)`);
        trail.addColorStop(1, `rgba(${rgb},0.85)`);
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.drawImage(glows[p.type], hx - 12, hy - 12, 24, 24);
      }

      // One still frame: a few lit nodes, nothing moving.
      if (still) {
        const lit = Math.min(4, nodes.length);
        for (let i = 0; i < lit; i++) {
          const n = nodes[(i * 7919) % nodes.length];
          ctx.drawImage(glows[i % SIGNALS.length], n.x - 8, n.y - 8, 16, 16);
        }
      }

      quietText();
    }

    // Free-standing text elements, re-collected when the page content changes.
    function collectText() {
      textEls = Array.from(root.querySelectorAll(TEXT_SELECTOR))
        .filter((el) => !el.closest(BACKED_SELECTOR))
        .slice(0, 40);
      elsDirty = false;
    }

    // Viewport boxes of that text (the canvas is fixed, so they line up).
    function refreshZones() {
      if (elsDirty) collectText();
      zones = [];
      for (const el of textEls) {
        if (!el.isConnected) { elsDirty = true; continue; }
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < -40 || r.top > h + 40) continue;
        zones.push(r.left, r.top, r.width, r.height);
      }
      zonesDirty = false;
      zonesAt = clock;
    }

    function quietText() {
      if (!zones.length) return;
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      for (let i = 0; i < zones.length; i += 4) {
        const x = zones[i];
        const y = zones[i + 1];
        const zw = zones[i + 2];
        const zh = zones[i + 3];
        for (const [pad, a] of QUIET_LAYERS) {
          ctx.globalAlpha = a;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x - pad, y - pad, zw + pad * 2, zh + pad * 2, pad + 4);
          else ctx.rect(x - pad, y - pad, zw + pad * 2, zh + pad * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function drawStill() {
      pulses = [];
      rings = [];
      refreshZones();
      draw(true);
    }

    function tick(now) {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      const elapsed = now - last;
      if (elapsed < frameMs - 2) return;
      last = now;
      step(Math.min(elapsed, 100) / 1000);
      // Text moves when the page scrolls or changes; otherwise a few checks a
      // second are enough to follow entrance animations.
      if (zonesDirty || clock - zonesAt > 0.25) refreshZones();
      draw();
    }

    function shouldRun() {
      return !motionQuery.matches && onScreen && !document.hidden;
    }

    function start() {
      if (running || !shouldRun()) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function sync() {
      if (motionQuery.matches) { stop(); drawStill(); return; }
      if (shouldRun()) start(); else stop();
    }

    // Resizing the canvas clears it, so repaint straight away (no blank frame
    // when a phone's address bar shows or hides).
    function onResize() {
      resize();
      if (motionQuery.matches) drawStill();
      else { refreshZones(); draw(); }
    }

    // Keep the quiet zones under the text. While animating, the next frame
    // picks this up; a still frame (reduced motion) is repainted right away.
    function onContentMove(contentChanged) {
      zonesDirty = true;
      if (contentChanged) elsDirty = true;
      if (motionQuery.matches) drawStill();
    }
    const onScroll = () => onContentMove(false);
    const mo = "MutationObserver" in window
      ? new MutationObserver(() => onContentMove(true))
      : null;

    resize();
    if (motionQuery.matches) drawStill(); else { refreshZones(); draw(); }
    canvas.style.opacity = "1";
    sync();

    const io = "IntersectionObserver" in window
      ? new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1].isIntersecting;
          sync();
        })
      : null;
    io?.observe(canvas);
    mo?.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", sync);
    motionQuery.addEventListener?.("change", sync);

    return () => {
      stop();
      io?.disconnect();
      mo?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", sync);
      motionQuery.removeEventListener?.("change", sync);
    };
  }, []);

  return <canvas ref={ref} className="signal-network" aria-hidden="true" />;
}
