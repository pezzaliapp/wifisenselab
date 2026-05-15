/* =========================================================================
 * WiFi Sense Lab — Logica frontend
 *
 * Tutto il "rilevamento" è SIMULATO: nessun segnale Wi-Fi reale viene letto.
 * I numeri sono generati con rumore controllato e cambiano in base alla modalità.
 * ========================================================================= */

(() => {
  "use strict";

  // ------- Stato globale --------------------------------------------------
  const state = {
    mode: "empty",
    paused: false,
    noise: 0.25,        // 0..1
    sensitivity: 0.55,  // 0..1
    t: 0,               // tempo in "tick" (s)
    person: {
      x: 0.5,   // 0..1 (frazione della stanza)
      y: 0.5,
      vx: 0,
      vy: 0,
      fallen: false,
      fallProgress: 0,
      breathPhase: 0,
      lastFallTime: -Infinity,
    },
    router: { x: 0.5, y: 0.12 },
    history: {
      rssi: [],
      delta: [],
      conf: [],
      stateSeries: [], // numeric encoding: 0 vuoto, 1 fermo, 2 movimento, 3 caduta
    },
    detected: { label: "—", confidence: 0, rssi: -65, varSigma: 0 },
  };

  const HISTORY_LEN = 240; // 240 campioni → 12s a 20Hz (in UI semplifichiamo a tick)
  const TARGET_FPS = 30;
  const RSSI_BASE = -55; // dBm in stanza vuota teorica
  const STATE_LABELS = {
    0: { text: "Stanza vuota", cls: "" },
    1: { text: "Presenza · fermo", cls: "" },
    2: { text: "Movimento rilevato", cls: "warn" },
    3: { text: "Possibile caduta", cls: "alert" },
  };

  // ------- Utility numeriche ---------------------------------------------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  // Pseudo-rumore con un po' di colore (somma di sinusoidi + bianco)
  function colorNoise(t, seed = 0) {
    return (
      Math.sin(t * 1.7 + seed * 0.31) * 0.4 +
      Math.sin(t * 3.3 + seed * 1.7) * 0.25 +
      Math.sin(t * 7.1 + seed * 2.9) * 0.15 +
      (Math.random() - 0.5) * 0.4
    );
  }

  // ------- Canvas room ----------------------------------------------------
  const roomCanvas = document.getElementById("roomCanvas");
  const roomCtx = roomCanvas.getContext("2d");

  function fitCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function fitAllCanvases() {
    fitCanvas(roomCanvas);
    for (const c of chartCanvases) fitCanvas(c);
  }

  // ------- Person behaviour per modalità ---------------------------------
  function updatePerson(dt) {
    const p = state.person;
    const m = state.mode;

    if (m === "empty") {
      // nessuna persona — la coordinata viene ignorata in disegno
      p.fallen = false;
      p.fallProgress = 0;
      return;
    }

    if (m === "present") {
      // Persona ferma, micro-oscillazioni
      const target = { x: 0.5, y: 0.55 };
      p.x = lerp(p.x, target.x, 0.05) + Math.sin(state.t * 1.2) * 0.0006;
      p.y = lerp(p.y, target.y, 0.05) + Math.cos(state.t * 1.1) * 0.0006;
      p.fallen = false;
      p.fallProgress = 0;
      return;
    }

    if (m === "moving") {
      // cammina lungo un percorso lemniscato
      const a = state.t * 0.6;
      const denom = 1 + Math.sin(a) * Math.sin(a);
      p.x = 0.5 + (0.32 * Math.cos(a)) / denom;
      p.y = 0.5 + (0.18 * Math.sin(a) * Math.cos(a)) / denom + 0.04;
      p.fallen = false;
      p.fallProgress = 0;
      return;
    }

    if (m === "breath") {
      // Persona seduta, oscillazione lenta (respiro ~ 15/min = 0.25 Hz)
      p.x = lerp(p.x, 0.35, 0.05);
      p.y = lerp(p.y, 0.65, 0.05);
      p.breathPhase += dt * TAU * 0.25;
      p.fallen = false;
      p.fallProgress = 0;
      return;
    }

    if (m === "fall") {
      // Cammina per ~3s, poi cade, resta a terra ~4s, si rialza, ripete
      const cycle = 7.0;
      const phase = (state.t % cycle) / cycle;
      if (phase < 0.45) {
        // cammina
        p.fallen = false;
        p.fallProgress = 0;
        const a = state.t * 0.9;
        p.x = lerp(p.x, 0.5 + Math.cos(a) * 0.25, 0.1);
        p.y = lerp(p.y, 0.55 + Math.sin(a) * 0.06, 0.1);
      } else if (phase < 0.55) {
        // caduta (transizione)
        p.fallen = true;
        p.fallProgress = clamp((phase - 0.45) / 0.1, 0, 1);
        state.person.lastFallTime = state.t;
      } else if (phase < 0.9) {
        // a terra
        p.fallen = true;
        p.fallProgress = 1;
      } else {
        // si rialza
        p.fallen = true;
        p.fallProgress = clamp(1 - (phase - 0.9) / 0.1, 0, 1);
      }
      return;
    }

    if (m === "tracking") {
      // Sequenza di waypoint in lentissima transizione
      const waypoints = [
        [0.22, 0.30],
        [0.78, 0.30],
        [0.78, 0.78],
        [0.22, 0.78],
      ];
      const period = 12;
      const f = (state.t % period) / period; // 0..1
      const seg = Math.floor(f * waypoints.length);
      const segF = (f * waypoints.length) % 1;
      const a = waypoints[seg];
      const b = waypoints[(seg + 1) % waypoints.length];
      p.x = lerp(a[0], b[0], segF);
      p.y = lerp(a[1], b[1], segF);
      p.fallen = false;
      p.fallProgress = 0;
      return;
    }
  }

  // ------- Modello del segnale -------------------------------------------
  function computeDetection() {
    const m = state.mode;
    const p = state.person;
    const t = state.t;
    const noise = state.noise;

    // Distanza normalizzata router-persona
    const dx = p.x - state.router.x;
    const dy = p.y - state.router.y;
    const dist = Math.sqrt(dx * dx + dy * dy); // 0..~1.1

    let rssiSignal = RSSI_BASE; // dBm
    let movementEnergy = 0;     // 0..1
    let regularityScore = 0;    // 0..1 (alto per respiro)
    let label = 0;

    // Path loss approssimativo (più lontana = segnale più basso quando c'è una persona)
    const pathLossPenalty = m === "empty" ? 0 : dist * 10;

    if (m === "empty") {
      rssiSignal = RSSI_BASE + colorNoise(t, 1) * 0.6 * (0.5 + noise);
      movementEnergy = 0.02 + Math.abs(colorNoise(t, 5)) * 0.04 * noise;
      label = 0;
    } else if (m === "present") {
      rssiSignal =
        RSSI_BASE - 3 - pathLossPenalty * 0.2 +
        colorNoise(t, 2) * (0.8 + noise * 0.6);
      movementEnergy = 0.10 + Math.abs(colorNoise(t, 7)) * 0.05 * (1 + noise);
      label = 1;
    } else if (m === "moving") {
      const stride = Math.sin(t * 4) * 2 + Math.sin(t * 6.7) * 1.2;
      rssiSignal = RSSI_BASE - 6 - pathLossPenalty * 0.25 + stride + colorNoise(t, 3) * (1 + noise);
      movementEnergy = 0.55 + 0.25 * Math.abs(Math.sin(t * 1.5)) + noise * 0.05;
      label = 2;
    } else if (m === "breath") {
      // respiro: oscillazione a ~0.25 Hz, ampiezza piccola e regolare
      const breath = Math.sin(p.breathPhase) * 1.2;
      rssiSignal = RSSI_BASE - 4 - pathLossPenalty * 0.2 + breath + colorNoise(t, 4) * (0.5 + noise * 0.4);
      movementEnergy = 0.18 + 0.04 * Math.abs(Math.sin(p.breathPhase));
      regularityScore = 0.85; // segnale periodico riconoscibile
      label = 1;
    } else if (m === "fall") {
      const isFalling = p.fallProgress > 0 && p.fallProgress < 1 && (state.t - p.lastFallTime) < 0.5;
      // grande impulso quando cade
      const impulse = isFalling ? -10 + Math.random() * -4 : 0;
      const ground = p.fallProgress === 1 ? -2 : 0;
      rssiSignal = RSSI_BASE - 5 - pathLossPenalty * 0.2 + impulse + ground + colorNoise(t, 6) * (0.8 + noise);
      movementEnergy = isFalling ? 0.95 : p.fallProgress === 1 ? 0.08 : 0.45;
      label = isFalling ? 3 : p.fallProgress === 1 ? 1 : 2;
    } else if (m === "tracking") {
      const motion = 1 + Math.sin(t * 2.3) * 0.4;
      rssiSignal = RSSI_BASE - 7 - pathLossPenalty * 0.3 + motion + colorNoise(t, 8) * (0.9 + noise);
      movementEnergy = 0.45 + 0.2 * Math.abs(Math.cos(t * 1.2));
      label = 2;
    }

    // Confidenza in funzione di energia + sensibilità e penalizzata dal rumore
    let confidence;
    if (label === 0) {
      confidence = clamp(1 - noise * 0.6 - movementEnergy * 0.5, 0.55, 0.96);
    } else if (label === 1) {
      const base = regularityScore > 0 ? 0.7 + regularityScore * 0.2 : 0.62;
      confidence = clamp(base + state.sensitivity * 0.1 - noise * 0.35, 0.4, 0.94);
    } else if (label === 2) {
      confidence = clamp(0.5 + movementEnergy * 0.5 + state.sensitivity * 0.15 - noise * 0.25, 0.4, 0.97);
    } else if (label === 3) {
      confidence = clamp(0.7 + state.sensitivity * 0.2 - noise * 0.2, 0.55, 0.98);
    }

    // Var σ: aproxx dev standard sulla finestra recente
    const recent = state.history.rssi.slice(-30);
    let varSigma = 0;
    if (recent.length > 4) {
      const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
      const variance = recent.reduce((s, v) => s + (v - mean) ** 2, 0) / recent.length;
      varSigma = Math.sqrt(variance);
    }

    return {
      rssi: rssiSignal,
      delta: rssiSignal - RSSI_BASE,
      conf: confidence,
      label,
      varSigma,
      movementEnergy,
    };
  }

  // ------- Disegno stanza -------------------------------------------------
  function drawRoom() {
    const ctx = roomCtx;
    const cssW = roomCanvas.clientWidth;
    const cssH = roomCanvas.clientHeight;
    if (!cssW || !cssH) return;
    ctx.clearRect(0, 0, cssW, cssH);

    // Pareti stanza con padding
    const pad = 14;
    const x0 = pad, y0 = pad;
    const x1 = cssW - pad, y1 = cssH - pad;
    const W = x1 - x0, H = y1 - y0;

    // Sfondo "pavimento" + griglia
    ctx.fillStyle = "#061a2e";
    roundRect(ctx, x0, y0, W, H, 10);
    ctx.fill();

    ctx.strokeStyle = "rgba(34, 224, 255, 0.07)";
    ctx.lineWidth = 1;
    const step = 28;
    for (let gx = x0 + step; gx < x1; gx += step) {
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y1); ctx.stroke();
    }
    for (let gy = y0 + step; gy < y1; gy += step) {
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x1, gy); ctx.stroke();
    }

    // Mobili minimal (divano in basso a dx, tavolo in alto a sx)
    drawFurniture(ctx, x0, y0, W, H);

    // Bordi stanza
    ctx.strokeStyle = "rgba(34, 224, 255, 0.35)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, x0, y0, W, H, 10);
    ctx.stroke();

    // Router
    const rx = x0 + W * state.router.x;
    const ry = y0 + H * state.router.y;
    drawRouter(ctx, rx, ry);

    // Onde radio: animazione concentrica
    const tt = state.t;
    const waveCount = 4;
    for (let i = 0; i < waveCount; i++) {
      const phase = (tt * 0.6 + i / waveCount) % 1;
      const r = phase * Math.min(W, H) * 0.85;
      const alpha = (1 - phase) * 0.55;
      ctx.beginPath();
      ctx.strokeStyle = `rgba(34, 224, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.arc(rx, ry, r, 0, TAU);
      ctx.stroke();
    }

    // Persona (se non in modalità "empty")
    if (state.mode !== "empty") {
      const px = x0 + W * state.person.x;
      const py = y0 + H * state.person.y;
      drawPerson(ctx, px, py, {
        fallen: state.person.fallen,
        fallProgress: state.person.fallProgress,
        breath: state.mode === "breath" ? Math.sin(state.person.breathPhase) : 0,
      });

      // Indicatore di disturbo: cerchio attorno alla persona
      const energy = state.detected.movementEnergy || 0;
      if (energy > 0.1) {
        ctx.beginPath();
        const er = 22 + energy * 28;
        const isAlert = state.detected.label === 3;
        ctx.strokeStyle = isAlert
          ? "rgba(255, 107, 107, 0.55)"
          : "rgba(92, 240, 194, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.arc(px, py, er, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Etichetta modalità in basso a sinistra
    ctx.font =
      "12px 'SF Mono', ui-monospace, Menlo, Consolas, monospace";
    ctx.fillStyle = "rgba(155, 179, 204, 0.7)";
    ctx.textAlign = "left";
    ctx.fillText(`modalità: ${state.mode}`, x0 + 8, y1 - 8);
    ctx.textAlign = "right";
    ctx.fillText(`t=${state.t.toFixed(1)}s`, x1 - 8, y1 - 8);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawRouter(ctx, x, y) {
    // base
    ctx.fillStyle = "#0d2640";
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1.5;
    roundRect(ctx, x - 14, y - 8, 28, 16, 4);
    ctx.fill();
    ctx.stroke();
    // antenne
    ctx.strokeStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 8);
    ctx.lineTo(x - 12, y - 18);
    ctx.moveTo(x + 8, y - 8);
    ctx.lineTo(x + 12, y - 18);
    ctx.stroke();
    // led
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, TAU);
    ctx.fill();
    // glow
    const grad = ctx.createRadialGradient(x, y, 1, x, y, 18);
    grad.addColorStop(0, "rgba(255,209,102,0.5)");
    grad.addColorStop(1, "rgba(255,209,102,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, TAU);
    ctx.fill();
  }

  function drawPerson(ctx, x, y, opts = {}) {
    const fallen = !!opts.fallen;
    const fp = opts.fallProgress || 0;
    const breath = opts.breath || 0;

    ctx.save();
    ctx.translate(x, y);
    // Inclinazione progressiva per la caduta
    const angle = fallen ? (Math.PI / 2) * fp : 0;
    ctx.rotate(angle);

    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 14, 12, 4, 0, 0, TAU);
    ctx.fill();

    // body (capsule)
    const bodyScale = 1 + breath * 0.05;
    ctx.fillStyle = "#5cf0c2";
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1;
    roundRect(ctx, -7 * bodyScale, -4, 14 * bodyScale, 18, 7);
    ctx.fill();
    ctx.stroke();

    // head
    ctx.fillStyle = "#e6f1ff";
    ctx.beginPath();
    ctx.arc(0, -10, 5.5, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawFurniture(ctx, x0, y0, W, H) {
    ctx.save();
    ctx.fillStyle = "rgba(34, 224, 255, 0.05)";
    ctx.strokeStyle = "rgba(34, 224, 255, 0.18)";
    ctx.lineWidth = 1;
    // tavolo (alto sinistra)
    roundRect(ctx, x0 + W * 0.06, y0 + H * 0.55, W * 0.18, H * 0.12, 4);
    ctx.fill(); ctx.stroke();
    // divano (basso destra)
    roundRect(ctx, x0 + W * 0.65, y0 + H * 0.72, W * 0.28, H * 0.16, 6);
    ctx.fill(); ctx.stroke();
    // pianta (alto destra)
    ctx.beginPath();
    ctx.arc(x0 + W * 0.82, y0 + H * 0.18, 10, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ------- Grafici --------------------------------------------------------
  const chartCanvases = [
    document.getElementById("chartRSSI"),
    document.getElementById("chartDelta"),
    document.getElementById("chartConf"),
    document.getElementById("chartState"),
  ];

  function drawLineChart(canvas, data, opts = {}) {
    const ctx = canvas.getContext("2d");
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);

    // sfondo griglia
    ctx.strokeStyle = "rgba(34, 224, 255, 0.05)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (data.length === 0) return;

    const min = opts.min !== undefined ? opts.min : Math.min(...data);
    const max = opts.max !== undefined ? opts.max : Math.max(...data);
    const range = max - min || 1;

    const pad = 4;
    const usableH = h - pad * 2;
    const step = w / Math.max(data.length - 1, 1);

    // riempimento
    if (opts.fill) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, opts.fill);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      data.forEach((v, i) => {
        const x = i * step;
        const y = pad + (1 - (v - min) / range) * usableH;
        ctx.lineTo(x, y);
      });
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // linea
    ctx.strokeStyle = opts.stroke || "#22e0ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = i * step;
      const y = pad + (1 - (v - min) / range) * usableH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (opts.label) {
      ctx.font = "11px 'SF Mono', ui-monospace, Menlo, monospace";
      ctx.fillStyle = "rgba(155,179,204,0.8)";
      ctx.textAlign = "right";
      ctx.fillText(opts.label, w - 6, 14);
    }
  }

  function drawStateChart(canvas, data) {
    const ctx = canvas.getContext("2d");
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);

    if (data.length === 0) return;

    const colors = {
      0: "#1b3050",
      1: "#5cf0c2",
      2: "#22e0ff",
      3: "#ff6b6b",
    };

    const step = w / Math.max(data.length, 1);
    const bandH = h - 8;
    for (let i = 0; i < data.length; i++) {
      ctx.fillStyle = colors[data[i]] || "#1b3050";
      ctx.fillRect(i * step, 4, step + 0.6, bandH);
    }

    // Legenda mini
    ctx.font = "10px 'SF Mono', ui-monospace, Menlo, monospace";
    ctx.fillStyle = "rgba(155,179,204,0.85)";
    ctx.textAlign = "right";
    ctx.fillText("vuoto · fermo · movimento · caduta", w - 6, h - 4);
  }

  // ------- Loop principale ------------------------------------------------
  let lastTs = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!state.paused) {
      state.t += dt;
      updatePerson(dt);

      // 20 Hz di campionamento simulato → push history ogni step
      const det = computeDetection();
      state.detected.label = det.label;
      state.detected.confidence = det.conf;
      state.detected.rssi = det.rssi;
      state.detected.varSigma = det.varSigma;
      state.detected.movementEnergy = det.movementEnergy;

      pushHistory(det);
      updatePanel(det);
    }

    drawRoom();
    drawLineChart(chartCanvases[0], state.history.rssi, {
      stroke: "#22e0ff",
      fill: "rgba(34,224,255,0.18)",
      min: -85, max: -40,
      label: `${state.detected.rssi.toFixed(1)} dBm`,
    });
    drawLineChart(chartCanvases[1], state.history.delta, {
      stroke: "#5cf0c2",
      fill: "rgba(92,240,194,0.18)",
      min: -20, max: 20,
      label: `Δ ${(state.detected.rssi - RSSI_BASE).toFixed(1)} dB`,
    });
    drawLineChart(chartCanvases[2], state.history.conf, {
      stroke: "#ffd166",
      fill: "rgba(255,209,102,0.18)",
      min: 0, max: 1,
      label: `${Math.round(state.detected.confidence * 100)}%`,
    });
    drawStateChart(chartCanvases[3], state.history.stateSeries);
  }

  function pushHistory(det) {
    const h = state.history;
    h.rssi.push(det.rssi);
    h.delta.push(det.rssi - RSSI_BASE);
    h.conf.push(det.conf);
    h.stateSeries.push(det.label);
    if (h.rssi.length > HISTORY_LEN) h.rssi.shift();
    if (h.delta.length > HISTORY_LEN) h.delta.shift();
    if (h.conf.length > HISTORY_LEN) h.conf.shift();
    if (h.stateSeries.length > HISTORY_LEN) h.stateSeries.shift();
  }

  function updatePanel(det) {
    const labelInfo = STATE_LABELS[det.label] || STATE_LABELS[0];
    const stateBig = document.getElementById("stateBig");
    stateBig.textContent = labelInfo.text;
    stateBig.classList.remove("alert", "warn");
    if (labelInfo.cls) stateBig.classList.add(labelInfo.cls);

    document.getElementById("meterFill").style.width =
      `${Math.round(det.conf * 100)}%`;
    document.getElementById("confValue").textContent =
      `${Math.round(det.conf * 100)}%`;
    document.getElementById("rssiVal").textContent =
      `${det.rssi.toFixed(1)} dBm`;
    document.getElementById("varVal").textContent =
      `${det.varSigma.toFixed(2)} dB`;
  }

  // ------- Eventi UI ------------------------------------------------------
  function selectMode(mode) {
    state.mode = mode;
    for (const b of document.querySelectorAll(".mode")) {
      b.setAttribute("aria-selected", b.dataset.mode === mode ? "true" : "false");
    }
    // pulisci serie per fare risaltare il cambiamento
    state.history.rssi = [];
    state.history.delta = [];
    state.history.conf = [];
    state.history.stateSeries = [];
  }

  document.querySelectorAll(".mode").forEach((b) => {
    b.addEventListener("click", () => selectMode(b.dataset.mode));
  });

  document.getElementById("noiseSlider").addEventListener("input", (e) => {
    state.noise = e.target.value / 100;
  });
  document.getElementById("sensSlider").addEventListener("input", (e) => {
    state.sensitivity = e.target.value / 100;
  });
  const pauseBtn = document.getElementById("pauseBtn");
  pauseBtn.addEventListener("click", () => {
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? "Riprendi" : "Pausa";
  });
  document.getElementById("resetBtn").addEventListener("click", () => {
    state.t = 0;
    state.history.rssi = [];
    state.history.delta = [];
    state.history.conf = [];
    state.history.stateSeries = [];
  });

  // ------- Resize handling -----------------------------------------------
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      fitAllCanvases();
    });
  });

  // ------- Online / offline indicator ------------------------------------
  function updateOnlineStatus() {
    const el = document.getElementById("online-status");
    if (!el) return;
    if (navigator.onLine) {
      el.textContent = "online";
      el.classList.remove("offline");
    } else {
      el.textContent = "offline (l'app funziona comunque)";
      el.classList.add("offline");
    }
  }
  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);

  // ------- PWA install prompt --------------------------------------------
  let deferredInstall = null;
  const installBtn = document.getElementById("installBtn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      try {
        await deferredInstall.userChoice;
      } catch (_) { /* ignora */ }
      deferredInstall = null;
      installBtn.hidden = true;
    });
  }
  window.addEventListener("appinstalled", () => {
    if (installBtn) installBtn.hidden = true;
  });

  // ------- Service Worker registration -----------------------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("sw.js")
        .catch((err) => console.warn("SW registration failed", err));
    });
  }

  // ------- Bootstrap ------------------------------------------------------
  function start() {
    fitAllCanvases();
    selectMode("empty");
    updateOnlineStatus();
    requestAnimationFrame(loop);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
