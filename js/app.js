/* ============================================================================
   Electrical and Electronic Circuits — Virtual Breadboard & Simulation Lab
   Vanilla JS Engine: Physics Models + Interactive SVG Breadboard + Oscilloscope
   ============================================================================ */

(() => {
  "use strict";

  // -------------------- STATE & DEFAULTS --------------------
  const DEFAULTS = {
    0: {
      mode: "positive", // 'positive' (clips + half) | 'negative' (clips - half)
      amp: 6.0,         // Input peak voltage (V)
      vbias: 0.0,       // Bias voltage (-5 to +5 V)
      vdrop: 0.7,       // Diode drop: 0.7 (Si) or 0.0 (Ideal)
      freq: 1.0         // Display frequency multiplier
    },
    1: {
      vin: 10.0,        // Supply voltage (0 to 15 V)
      vz: 5.1,          // Zener voltage (V)
      rs: 1000,         // Series resistor (Ohms)
      rl: 2000,         // Load resistor (Ohms)
      rz: 10            // Realistic Zener dynamic resistance (Ohms)
    },
    2: {
      vinMv: 40,        // Input peak AC amplitude (mV)
      rc: 3300,         // Collector resistor (Ohms)
      re: 1000,         // Emitter resistor (Ohms)
      rl: 10000,        // Load resistor after coupling cap (Ohms)
      emitterMode: "re",// 're' | 'cs' (Current Source)
      bypassCe: true,   // Emitter bypass cap when using Current Source
      probe: "both",    // 'both' | 'collector' | 'output'
      freqHz: 1000      // Signal frequency (Hz)
    },
    3: {
      stages: 3,        // Number of mirror stages N (1 to 20)
      iref: 2.0,        // Reference current (mA)
      beta: 100,        // BJT current gain
      deviceView: "both",// 'both' | 'bjt' | 'mosfet'
      plotMetric: "current" // 'current' | 'error'
    }
  };

  let activeExp = 0;
  let viewMode = "breadboard"; // 'breadboard' | 'schematic'
  let isPlaying = true;
  let animPhase = 0;
  let lastFrame = 0;
  let probeXNorm = null; // 0..1 when user hovers/touches oscilloscope

  const state = {
    0: { ...DEFAULTS[0] },
    1: { ...DEFAULTS[1] },
    2: { ...DEFAULTS[2] },
    3: { ...DEFAULTS[3] }
  };

  const checkedSteps = { 0: {}, 1: {}, 2: {}, 3: {} };
  const logs = { 0: [], 1: [], 2: [], 3: [] };

  // -------------------- EXPERIMENT METADATA --------------------
  const EXPERIMENTS = [
    {
      tag: "Experiment 01",
      title: "Series Clipper",
      subtitle: "Investigate positive and negative clipping with and without external DC bias.",
      hint: "Tap the DIODE on the board to flip Positive ↔ Negative clipping, or tap the BIAS BATTERY to flip/zero Vbias!",
      scopeMode: "Time Domain (ms)",
      formula: "Pos: Vout = Vbias (Vin ≥ Vbias-Vγ) | Neg: Vout = Vbias (Vin ≤ Vbias+Vγ)",
      presets: [
        { label: "Unbiased Positive", apply: () => Object.assign(state[0], { mode: "positive", vbias: 0, amp: 6 }) },
        { label: "Unbiased Negative", apply: () => Object.assign(state[0], { mode: "negative", vbias: 0, amp: 6 }) },
        { label: "Positive +2V Bias", apply: () => Object.assign(state[0], { mode: "positive", vbias: 2.0, amp: 6 }) },
        { label: "Flip Bias (-2V)", apply: () => Object.assign(state[0], { vbias: -Math.abs(state[0].vbias || 2.0) }) },
        { label: "Flip Diode", apply: () => { state[0].mode = state[0].mode === "positive" ? "negative" : "positive"; } }
      ],
      steps: [
        "Set Vbias = 0 V in Positive Clipper mode and observe the flat clipping of the positive half-cycle.",
        "Tap the diode (or click Flip Diode) to switch to Negative Clipper mode and compare the output waveform.",
        "Add an external positive bias voltage (e.g., Vbias = +2.0 V) and read the new clipping threshold with the probe.",
        "Flip Vbias polarity to -2.0 V and observe how the clipping level shifts downward.",
        "Switch between Silicon (0.7 V) and Ideal (0 V) diode models and log 3 observations."
      ],
      qa: [
        {
          q: "What happens to the output waveform when you use a diode in series for positive clipping?",
          a: "In a <strong>series positive clipper</strong> (cathode facing Vin, anode facing Vout), the diode is reverse-biased during the positive half-cycle (when Vin > Vbias - 0.7V). Because the diode acts as an open circuit, no current flows through R_L and the output is clipped flat at Vbias (0V when unbiased). The negative half-cycle passes through."
        },
        {
          q: "How does the waveform change for negative clipping?",
          a: "Flipping the diode orientation (anode facing Vin, cathode facing Vout) creates a <strong>series negative clipper</strong>. Now the diode conducts on the positive half-cycle (Vout = Vin - 0.7V) and blocks the negative half-cycle, clipping the bottom of the sine wave flat at Vbias."
        },
        {
          q: "When you add an external bias voltage Vbias, what is the clipping level now?",
          a: "The clipping output floor/ceiling shifts directly to <strong>Vbias</strong>. Conduction turns on/off at <strong>Vbias - Vγ</strong> (for positive clipping) or <strong>Vbias + Vγ</strong> (for negative clipping), allowing you to slice off only a chosen portion of the waveform."
        },
        {
          q: "What happens when you flip the polarity of Vbias?",
          a: "Reversing Vbias shifts the entire clipping threshold to the opposite voltage polarity (e.g. from +2V to -2V). For a positive clipper, negative Vbias clips even part of the negative half-cycle; for a negative clipper, positive Vbias clips part of the positive half-cycle."
        }
      ],
      logHeaders: ["Mode", "Vin Peak (V)", "Vbias (V)", "Diode Vγ (V)", "Clip Level (V)", "Vout Max (V)", "Vout Min (V)"]
    },
    {
      tag: "Experiment 02",
      title: "Zener Shunt Regulator Design",
      subtitle: "Study series & load resistor ranges (Rs, Rl) and voltage conditions (Vth < Vz vs Vth > Vz).",
      hint: "Tap the ZENER DIODE on the board to toggle Vin between Under-Voltage (4V < Vz) and Regulated (12V > Vz)!",
      scopeMode: "DC Transfer Sweep (Vin: 0–15V)",
      formula: "Vth = Vin · Rl / (Rs + Rl) | Regulates iff Vth ≥ Vz",
      presets: [
        { label: "Vin < Vz (OFF)", apply: () => Object.assign(state[1], { vin: 4.0, rs: 1000, rl: 2000 }) },
        { label: "Regulated (10V)", apply: () => Object.assign(state[1], { vin: 10.0, rs: 1000, rl: 2000 }) },
        { label: "Rs = 500 Ω", apply: () => Object.assign(state[1], { rs: 500 }) },
        { label: "Rs = 2 kΩ", apply: () => Object.assign(state[1], { rs: 2000 }) },
        { label: "Heavy Load (Rl=1kΩ)", apply: () => Object.assign(state[1], { rl: 1000 }) },
        { label: "Light Load (Rl=5kΩ)", apply: () => Object.assign(state[1], { rl: 5000 }) }
      ],
      steps: [
        "Observe the full 0–15V Vin sweep curve and locate the knee point where Vout flattens near Vz.",
        "Set Vin = 4V (Vin < Vz) and confirm Vth < Vz: the Zener is OFF and Vout follows the voltage divider.",
        "Increase Vin above Vz (e.g., 10V–14V) and note how Vout stays flat near 5.1V while Iz absorbs excess current.",
        "Test Rs = 500Ω, 1kΩ, and 2kΩ—observe how larger Rs delays regulation and weakens load capability.",
        "Test Rl = 1kΩ, 2kΩ, and 5kΩ—record the minimum load resistance Rl(min) required to stay regulated."
      ],
      qa: [
        {
          q: "For a given Zener voltage Vz, how do you choose Rs so that the diode operates correctly?",
          a: "Rs must be small enough to supply both the load current and minimum Zener knee current at minimum Vin: <strong>Rs(max) = Rl · (Vin/Vz - 1)</strong>. At the same time, Rs must be large enough at maximum Vin (and no-load) so Zener power <strong>Pz = Vz · Iz</strong> does not exceed its maximum rating."
        },
        {
          q: "What range of load resistance Rl keeps the output regulated?",
          a: "The Zener stays in breakdown as long as <strong>Vth ≥ Vz</strong>, which gives the minimum allowable load resistance: <strong>Rl(min) = (Vz · Rs) / (Vin - Vz)</strong>. Any Rl ≥ Rl(min) keeps the output regulated (provided Zener current stays within its max power rating at very large Rl)."
        },
        {
          q: "What happens when Vth < Vz vs Vth > Vz?",
          a: "When <strong>Vth < Vz</strong>, the Zener diode is OFF (open circuit), so the circuit behaves like a plain resistor divider: <strong>Vout = Vin · Rl / (Rs + Rl)</strong>. When <strong>Vth > Vz</strong>, the Zener enters reverse breakdown, clamping Vout near Vz and shunting excess current Iz to ground."
        }
      ],
      logHeaders: ["Vin (V)", "Vz (V)", "Rs (Ω)", "Rl (Ω)", "Vth (V)", "Vout (V)", "Iz (mA)", "State"]
    },
    {
      tag: "Experiment 03",
      title: "CE Amplifier with Coupling Capacitors",
      subtitle: "Compare Collector (AC + DC) vs Output after Coupling Capacitor (AC only), and swap RE with a Current Source.",
      hint: "Tap the EMITTER BLOCK on the board to swap RE ↔ Current Source, or tap Probe A / Probe B to isolate nodes!",
      scopeMode: "Dual-Channel Scope (AC+DC vs AC)",
      formula: "With RE: Av ≈ -Rc||Rl / (re+RE) | Current Source + CE: Av ≈ -gm(Rc||Rl)",
      presets: [
        { label: "Standard RE Mode", apply: () => Object.assign(state[2], { emitterMode: "re", probe: "both", vinMv: 40 }) },
        { label: "Current Source + CE", apply: () => Object.assign(state[2], { emitterMode: "cs", bypassCe: true, probe: "both", vinMv: 25 }) },
        { label: "Current Source (No CE)", apply: () => Object.assign(state[2], { emitterMode: "cs", bypassCe: false, probe: "both", vinMv: 40 }) },
        { label: "Before Cap Only (A)", apply: () => Object.assign(state[2], { probe: "collector" }) },
        { label: "After Cap Only (B)", apply: () => Object.assign(state[2], { probe: "output" }) }
      ],
      steps: [
        "In Standard RE mode, inspect Probe A (Collector before C2): note the inverted AC sine riding on a DC voltage (~7V).",
        "Inspect Probe B (Output after C2): confirm the DC offset is blocked, leaving a pure AC sine wave centered at 0V.",
        "Tap the emitter block to replace RE with a Constant Current Source (with bypass cap CE) and watch the gain increase dramatically.",
        "Toggle Bypass Cap CE OFF in Current Source mode to see how an unbypassed high-impedance current source causes heavy degeneration.",
        "Increase input signal Vin in high-gain mode until waveform clipping occurs at Vcc or saturation (0.2V)."
      ],
      qa: [
        {
          q: "What components are present at the collector node before the coupling capacitor?",
          a: "The collector node carries <strong>both DC and AC components</strong>: an amplified, 180°-phase-inverted AC sine wave riding on top of the DC quiescent bias voltage <strong>Vc(DC) = Vcc - Ic · Rc</strong>."
        },
        {
          q: "What remains after the output coupling capacitor C2?",
          a: "A capacitor blocks DC (infinite impedance at 0 Hz) and passes AC signals above its cutoff frequency <strong>fc = 1 / (2π Rl C2)</strong>. Therefore, after C2 only the <strong>pure AC amplified sine wave centered at 0 V</strong> remains."
        },
        {
          q: "How does replacing RE with a current source affect gain and stability?",
          a: "A constant current source locks the DC bias current <strong>Ic = IEE</strong> independently of β and temperature variations, giving <strong>superior DC Q-point stability</strong>. For AC signals, when paired with a bypass path (CE), emitter degeneration is eliminated and voltage gain jumps from <strong>-Rc/RE</strong> to <strong>-gm(Rc||Rl)</strong>. Without an AC bypass path, the current source's huge incremental resistance (ro) strongly degenerates the AC gain toward zero."
        }
      ],
      logHeaders: ["Emitter Mode", "Bypass CE", "Vin (mV)", "Ic (mA)", "Vc DC (V)", "Gain |Av|", "Vout Pk (V)"]
    },
    {
      tag: "Experiment 04",
      title: "Current Mirror Comparison (BJT vs MOSFET)",
      subtitle: "Scale the number of mirroring stages N and compare systematic current error in BJT vs MOSFET mirrors.",
      hint: "Tap the TRANSISTOR ARRAY on the board to switch BJT / MOSFET / Dual View, or drag N from 3 to 15!",
      scopeMode: "Scaling Curve (Output vs Stages N)",
      formula: "BJT: Iout = Iref / (1 + (N+1)/β) | MOSFET: Iout = Iref (Ig = 0)",
      presets: [
        { label: "N = 3 Stages", apply: () => Object.assign(state[3], { stages: 3, deviceView: "both", beta: 100 }) },
        { label: "N = 15 Stages", apply: () => Object.assign(state[3], { stages: 15, deviceView: "both", beta: 100 }) },
        { label: "Low β = 50 (High Error)", apply: () => Object.assign(state[3], { stages: 15, beta: 50, deviceView: "both" }) },
        { label: "Plot % Error vs N", apply: () => Object.assign(state[3], { plotMetric: "error" }) },
        { label: "Plot Current vs N", apply: () => Object.assign(state[3], { plotMetric: "current" }) }
      ],
      steps: [
        "Set N = 3 with β = 100 and compare Iout(BJT) vs Iout(MOSFET) in the live telemetry cards.",
        "Increase mirror stages to N = 15 and observe how BJT current droops while MOSFET stays flat at Iref.",
        "Switch the plotter metric to '% Error vs N' to visualize the growing systematic error in BJT mirrors.",
        "Lower β from 100 to 50 and note how lower current gain worsens base-current theft across N stages.",
        "Log readings for N = 1, 3, 10, and 15 to compare both devices in your CSV report."
      ],
      qa: [
        {
          q: "How does the error change when you increase the number of stages N in a BJT current mirror?",
          a: "In a BJT mirror, the reference current Iref must supply the collector current plus the base currents of the reference transistor and all N output transistors: <strong>Iref = Ic + (N + 1)Ib</strong>. Thus <strong>Iout = Iref / (1 + (N+1)/β)</strong>. As N grows (e.g., from 3 to 15), base current steals a larger fraction of Iref, causing systematic error to climb rapidly."
        },
        {
          q: "Does a MOSFET current mirror behave differently as N increases?",
          a: "Yes! MOSFET gates are insulated by a silicon dioxide (SiO₂) layer, so DC gate current is essentially <strong>zero (Ig ≈ 0)</strong>. Adding 3, 15, or even 50 parallel output stages draws no DC current from Iref, so ideally <strong>Iout = Iref</strong> with 0% scaling error."
        },
        {
          q: "Why do MOSFET mirrors scale better than simple BJT mirrors?",
          a: "Because BJT devices are current-controlled (requiring finite base current Ib = Ic/β per transistor), whereas MOSFETs are voltage-controlled (zero steady-state gate current). Note that in real IC design, MOSFET mirrors still experience minor mismatch from channel-length modulation (λ) and Vth variation, but they do not suffer from N-dependent base-current droop."
        }
      ],
      logHeaders: ["Stages N", "Iref (mA)", "BJT β", "BJT Iout (mA)", "BJT Err (%)", "MOS Iout (mA)", "MOS Err (%)"]
    }
  ];

  // -------------------- DOM REFERENCES --------------------
  const dom = {
    guideToggleBtn: document.getElementById("guideToggleBtn"),
    guidePanel: document.getElementById("guidePanel"),
    resetExpBtn: document.getElementById("resetExpBtn"),
    expTabs: document.querySelectorAll(".exp-tab"),
    expTag: document.getElementById("expTag"),
    expTitle: document.getElementById("expTitle"),
    expSubtitle: document.getElementById("expSubtitle"),
    presetBar: document.getElementById("presetBar"),
    viewBreadboardBtn: document.getElementById("viewBreadboardBtn"),
    viewSchematicBtn: document.getElementById("viewSchematicBtn"),
    boardHint: document.getElementById("boardHint"),
    boardStage: document.getElementById("boardStage"),
    circuitLed: document.getElementById("circuitLed"),
    statusStrip: document.getElementById("statusStrip"),
    controlsContainer: document.getElementById("controlsContainer"),
    logReadingBtn: document.getElementById("logReadingBtn"),
    scopeModeBadge: document.getElementById("scopeModeBadge"),
    scopeLegend: document.getElementById("scopeLegend"),
    scopeWrap: document.getElementById("scopeWrap"),
    scopeCanvas: document.getElementById("scopeCanvas"),
    probeTooltip: document.getElementById("probeTooltip"),
    playPauseBtn: document.getElementById("playPauseBtn"),
    formulaChip: document.getElementById("formulaChip"),
    metricsGrid: document.getElementById("metricsGrid"),
    studyTabs: document.querySelectorAll(".study-tab"),
    studyPanels: document.querySelectorAll(".study-panel"),
    progressLabel: document.getElementById("progressLabel"),
    progressFill: document.getElementById("progressFill"),
    checklistEl: document.getElementById("checklistEl"),
    qaContainer: document.getElementById("qaContainer"),
    logCount: document.getElementById("logCount"),
    obsHead: document.getElementById("obsHead"),
    obsBody: document.getElementById("obsBody"),
    clearLogsBtn: document.getElementById("clearLogsBtn"),
    exportCsvBtn: document.getElementById("exportCsvBtn")
  };

  // -------------------- PHYSICS COMPUTATIONS --------------------
  function computeClipper(vinVal) {
    const s = state[0];
    if (s.mode === "positive") {
      // Cathode toward Vin, anode toward Vout -> conducts on negative side (vin < vbias - vdrop)
      if (vinVal < s.vbias - s.vdrop) {
        return { vout: vinVal + s.vdrop, conducting: true };
      }
      return { vout: s.vbias, conducting: false };
    } else {
      // Anode toward Vin, cathode toward Vout -> conducts on positive side (vin > vbias + vdrop)
      if (vinVal > s.vbias + s.vdrop) {
        return { vout: vinVal - s.vdrop, conducting: true };
      }
      return { vout: s.vbias, conducting: false };
    }
  }

  function computeZener(vinOverride) {
    const s = state[1];
    const vin = vinOverride !== undefined ? vinOverride : s.vin;
    const vth = vin * (s.rl / (s.rs + s.rl));
    const rth = (s.rs * s.rl) / (s.rs + s.rl);
    const regulating = vth >= s.vz;
    let vout, iz, il, isrc;

    if (!regulating) {
      vout = vth;
      iz = 0;
      il = vout / s.rl;
      isrc = il;
    } else {
      iz = (vth - s.vz) / (rth + s.rz);
      vout = s.vz + iz * s.rz;
      il = vout / s.rl;
      isrc = (vin - vout) / s.rs;
    }

    const pzMw = vout * iz * 1000;
    const rlMin = vin > s.vz ? (s.vz * s.rs) / (vin - s.vz) : Infinity;
    const rsMax = vin > s.vz ? s.rl * (vin / s.vz - 1) : 0;
    const vinKnee = s.vz * (1 + s.rs / s.rl);

    return {
      vin,
      vth,
      vout,
      izMa: iz * 1000,
      ilMa: il * 1000,
      isMa: isrc * 1000,
      pzMw,
      regulating,
      overPower: pzMw > 500,
      rlMin,
      rsMax,
      vinKnee
    };
  }

  function computeCEAmp() {
    const s = state[2];
    const vcc = 12.0;
    const vt = 0.026;
    const ic = s.emitterMode === "re" ? (1.5 / s.re) : 0.0015; // 1.5mA reference in CS mode
    const reSmall = vt / ic;
    const gm = ic / vt;
    const rAcLoad = (s.rc * s.rl) / (s.rc + s.rl);

    let av;
    if (s.emitterMode === "re") {
      av = -rAcLoad / (reSmall + s.re);
    } else {
      // Current source with high r_o = 100kOhm; bypassed by CE -> full gm*R_acLoad
      av = s.bypassCe ? -(gm * rAcLoad) : -rAcLoad / (reSmall + 100000);
    }

    const vcDc = Math.max(0.2, vcc - ic * s.rc);
    // Coupling capacitor C2 = 10 uF high-pass rolloff
    const c2 = 10e-6;
    const fc = 1 / (2 * Math.PI * s.rl * c2);
    const ratio = s.freqHz / fc;
    const hpGain = ratio / Math.sqrt(1 + ratio * ratio);

    const vinPk = s.vinMv / 1000;
    const idealSwing = Math.abs(av) * vinPk;
    const headroomHigh = vcc - vcDc;
    const headroomLow = vcDc - 0.2;
    const clipped = idealSwing > Math.min(headroomHigh, headroomLow);
    const voutPk = Math.min(idealSwing, Math.min(headroomHigh, headroomLow)) * hpGain;

    return { vcc, icMa: ic * 1000, vcDc, av, fc, hpGain, vinPk, voutPk, clipped };
  }

  function computeMirror(nOverride) {
    const s = state[3];
    const n = nOverride !== undefined ? nOverride : s.stages;
    const bjtIout = s.iref / (1 + (n + 1) / s.beta);
    const bjtErr = ((s.iref - bjtIout) / s.iref) * 100;
    const mosIout = s.iref;
    const mosErr = 0;
    const ibTotalUa = ((s.iref - bjtIout) * 1000); // Total base current stolen (uA)
    return { n, bjtIout, bjtErr, mosIout, mosErr, ibTotalUa };
  }

  // -------------------- UI RENDERERS --------------------
  function renderExperimentChrome() {
    const meta = EXPERIMENTS[activeExp];
    dom.expTag.textContent = meta.tag;
    dom.expTitle.textContent = meta.title;
    dom.expSubtitle.textContent = meta.subtitle;
    dom.boardHint.textContent = "Interactive Tip: " + meta.hint;
    dom.scopeModeBadge.textContent = meta.scopeMode;
    dom.formulaChip.textContent = meta.formula;

    // Presets
    dom.presetBar.innerHTML = "";
    meta.presets.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        p.apply();
        renderControls();
        updateAll();
      });
      dom.presetBar.appendChild(btn);
    });

    // Play/Pause button relevance
    if (activeExp === 0 || activeExp === 2) {
      dom.playPauseBtn.classList.remove("hidden");
      dom.playPauseBtn.textContent = isPlaying ? "Pause Wave" : "Play Wave";
    } else {
      dom.playPauseBtn.classList.add("hidden");
    }

    renderControls();
    renderChecklist();
    renderQA();
    renderLogTable();
    updateAll();
  }

  function makeSlider(label, min, max, step, value, unit, onInput) {
    const wrap = document.createElement("div");
    wrap.className = "ctrl-item";
    const head = document.createElement("div");
    head.className = "ctrl-head";
    const lbl = document.createElement("label");
    lbl.className = "ctrl-label";
    lbl.textContent = label;
    const valSpan = document.createElement("span");
    valSpan.className = "ctrl-val";
    valSpan.textContent = `${value}${unit}`;
    head.append(lbl, valSpan);

    const input = document.createElement("input");
    input.type = "range";
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    input.addEventListener("input", () => {
      const num = parseFloat(input.value);
      valSpan.textContent = `${num}${unit}`;
      onInput(num);
      updateAll();
    });

    wrap.append(head, input);
    return wrap;
  }

  function makeToggle(label, options, currentVal, onSelect, fullSpan = false) {
    const wrap = document.createElement("div");
    wrap.className = "ctrl-item" + (fullSpan ? " full-span" : "");
    const head = document.createElement("div");
    head.className = "ctrl-head";
    const lbl = document.createElement("span");
    lbl.className = "ctrl-label";
    lbl.textContent = label;
    head.appendChild(lbl);

    const grp = document.createElement("div");
    grp.className = "toggle-group";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toggle-pill" + (opt.value === currentVal ? (opt.coral ? " active-coral" : " active") : "");
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        onSelect(opt.value);
        renderControls();
        updateAll();
      });
      grp.appendChild(btn);
    });

    wrap.append(head, grp);
    return wrap;
  }

  function renderControls() {
    const c = dom.controlsContainer;
    c.innerHTML = "";

    if (activeExp === 0) {
      const s = state[0];
      c.appendChild(makeToggle("Clipper Orientation", [
        { label: "Positive Clipper", value: "positive" },
        { label: "Negative Clipper", value: "negative", coral: true }
      ], s.mode, (v) => { s.mode = v; }, true));

      c.appendChild(makeSlider("Input Amplitude (Vm)", 2, 12, 0.5, s.amp, " V", (v) => { s.amp = v; }));
      c.appendChild(makeSlider("Bias Voltage (Vbias)", -5, 5, 0.5, s.vbias, " V", (v) => { s.vbias = v; }));

      c.appendChild(makeToggle("Diode Model", [
        { label: "Silicon (0.7 V)", value: 0.7 },
        { label: "Ideal (0 V)", value: 0.0 }
      ], s.vdrop, (v) => { s.vdrop = v; }, true));
    } else if (activeExp === 1) {
      const s = state[1];
      c.appendChild(makeSlider("Input Voltage (Vin)", 0, 15, 0.2, s.vin, " V", (v) => { s.vin = v; }));
      c.appendChild(makeSlider("Zener Voltage (Vz)", 3.3, 10.0, 0.1, s.vz, " V", (v) => { s.vz = v; }));
      c.appendChild(makeSlider("Series Resistor (Rs)", 200, 3000, 100, s.rs, " Ω", (v) => { s.rs = v; }));
      c.appendChild(makeSlider("Load Resistor (Rl)", 200, 6000, 100, s.rl, " Ω", (v) => { s.rl = v; }));
    } else if (activeExp === 2) {
      const s = state[2];
      c.appendChild(makeToggle("Emitter Configuration", [
        { label: "Resistor RE", value: "re" },
        { label: "Current Source (IEE)", value: "cs" }
      ], s.emitterMode, (v) => { s.emitterMode = v; }, true));

      if (s.emitterMode === "cs") {
        c.appendChild(makeToggle("Emitter AC Bypass (CE)", [
          { label: "CE Connected (High Gain)", value: true },
          { label: "CE Open (Degenerated)", value: false, coral: true }
        ], s.bypassCe, (v) => { s.bypassCe = v; }, true));
      } else {
        c.appendChild(makeSlider("Emitter Resistor (RE)", 300, 2200, 100, s.re, " Ω", (v) => { s.re = v; }));
      }

      c.appendChild(makeSlider("Input Signal (Vin peak)", 10, 150, 5, s.vinMv, " mV", (v) => { s.vinMv = v; }));
      c.appendChild(makeSlider("Collector Resistor (Rc)", 1000, 5600, 100, s.rc, " Ω", (v) => { s.rc = v; }));

      c.appendChild(makeToggle("Oscilloscope Probes", [
        { label: "Both Nodes", value: "both" },
        { label: "Collector (AC+DC)", value: "collector" },
        { label: "After Cap (AC Only)", value: "output" }
      ], s.probe, (v) => { s.probe = v; }, true));
    } else if (activeExp === 3) {
      const s = state[3];
      c.appendChild(makeSlider("Mirror Stages (N)", 1, 20, 1, s.stages, "", (v) => { s.stages = v; }));
      c.appendChild(makeSlider("Reference Current (Iref)", 0.5, 5.0, 0.5, s.iref, " mA", (v) => { s.iref = v; }));
      c.appendChild(makeSlider("BJT Current Gain (β)", 25, 250, 5, s.beta, "", (v) => { s.beta = v; }));

      c.appendChild(makeToggle("Plot Y-Axis", [
        { label: "Output Current (mA)", value: "current" },
        { label: "Error (%)", value: "error", coral: true }
      ], s.plotMetric, (v) => { s.plotMetric = v; }));

      c.appendChild(makeToggle("Compare Devices", [
        { label: "BJT + MOSFET", value: "both" },
        { label: "BJT Only", value: "bjt", coral: true },
        { label: "MOSFET Only", value: "mosfet" }
      ], s.deviceView, (v) => { s.deviceView = v; }, true));
    }
  }

  // -------------------- INTERACTIVE BREADBOARD & SCHEMATIC SVG --------------------
  function breadboardBackdropSVG() {
    let holes = "";
    for (let x = 55; x <= 545; x += 24) {
      // Top & bottom rail holes
      holes += `<circle cx="${x}" cy="24" r="3" fill="#1b2135"/>`;
      holes += `<circle cx="${x}" cy="40" r="3" fill="#1b2135"/>`;
      holes += `<circle cx="${x}" cy="230" r="3" fill="#1b2135"/>`;
      holes += `<circle cx="${x}" cy="246" r="3" fill="#1b2135"/>`;
      // Main tie strips
      for (const y of [76, 94, 112, 158, 176, 194]) {
        holes += `<circle cx="${x}" cy="${y}" r="3" fill="#1b2135" opacity="0.65"/>`;
      }
    }
    return `
      <rect x="14" y="10" width="572" height="250" rx="14" fill="#e8ecf4" stroke="#9aa6c4" stroke-width="2"/>
      <line x1="36" y1="18" x2="564" y2="18" stroke="#ff4d6d" stroke-width="2.5"/>
      <line x1="36" y1="46" x2="564" y2="46" stroke="#2f80ed" stroke-width="2.5"/>
      <line x1="36" y1="224" x2="564" y2="224" stroke="#ff4d6d" stroke-width="2.5"/>
      <line x1="36" y1="252" x2="564" y2="252" stroke="#2f80ed" stroke-width="2.5"/>
      <text x="22" y="28" fill="#ff4d6d" font-size="13" font-weight="900">+</text>
      <text x="23" y="45" fill="#2f80ed" font-size="14" font-weight="900">−</text>
      <text x="22" y="234" fill="#ff4d6d" font-size="13" font-weight="900">+</text>
      <text x="23" y="250" fill="#2f80ed" font-size="14" font-weight="900">−</text>
      <rect x="30" y="128" width="540" height="16" rx="4" fill="#cfd7e6"/>
      ${holes}
    `;
  }

  function schematicBackdropSVG() {
    return `
      <defs>
        <pattern id="schemGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(124,102,255,0.14)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="600" height="270" rx="12" fill="#0b0f1e"/>
      <rect x="0" y="0" width="600" height="270" rx="12" fill="url(#schemGrid)"/>
    `;
  }

  function renderBoard() {
    const isBB = viewMode === "breadboard";
    const bg = isBB ? breadboardBackdropSVG() : schematicBackdropSVG();
    const wireCol = isBB ? "#7c66ff" : "#00e5c3";
    const textCol = isBB ? "#12162b" : "#f8fafc";
    let content = "";

    if (activeExp === 0) {
      const s = state[0];
      const pos = s.mode === "positive";
      // Wires
      content += `
        <path d="M 92 176 L 92 94 L 210 94" fill="none" stroke="#00c4a7" stroke-width="4" stroke-linecap="round"/>
        <path d="M 295 94 L 405 94 L 405 114" fill="none" stroke="${wireCol}" stroke-width="4" stroke-linecap="round" class="current-flow"/>
        <path d="M 405 170 L 405 190" fill="none" stroke="${wireCol}" stroke-width="4"/>
        <path d="M 92 194 L 92 246 L 405 246 L 405 224" fill="none" stroke="#2f80ed" stroke-width="3.5"/>
        <!-- AC Source -->
        <circle cx="92" cy="148" r="24" fill="#181d38" stroke="#00e5c3" stroke-width="3"/>
        <path d="M 80 148 Q 86 135 92 148 T 104 148" fill="none" stroke="#00e5c3" stroke-width="2.5"/>
        <rect x="44" y="182" width="96" height="22" rx="6" fill="#12162b"/>
        <text x="92" y="197" text-anchor="middle" fill="#00e5c3" font-size="11" font-weight="700">Vin: ${s.amp.toFixed(1)}Vpk</text>

        <!-- Interactive Diode -->
        <g class="svg-clickable" data-action="flipDiode">
          <rect x="206" y="64" width="94" height="60" rx="12" fill="rgba(124,102,255,0.18)" stroke="#7c66ff" stroke-width="2" stroke-dasharray="4 3"/>
          ${pos
            ? `<polygon points="274,78 274,110 236,94" fill="#ff4d6d" stroke="#ffffff" stroke-width="1.5"/>
               <line x1="234" y1="78" x2="234" y2="110" stroke="#ffffff" stroke-width="4"/>`
            : `<polygon points="232,78 232,110 270,94" fill="#00e5c3" stroke="#ffffff" stroke-width="1.5"/>
               <line x1="272" y1="78" x2="272" y2="110" stroke="#ffffff" stroke-width="4"/>`
          }
          <rect x="205" y="128" width="96" height="20" rx="6" fill="#12162b"/>
          <text x="253" y="142" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="700">TAP: ${pos ? "Pos Clip" : "Neg Clip"}</text>
        </g>

        <!-- Load Resistor -->
        <rect x="387" y="114" width="36" height="56" rx="8" fill="#ffb703" stroke="#12162b" stroke-width="2"/>
        <line x1="392" y1="126" x2="418" y2="126" stroke="#7c3aed" stroke-width="3"/>
        <line x1="392" y1="138" x2="418" y2="138" stroke="#12162b" stroke-width="3"/>
        <line x1="392" y1="150" x2="418" y2="150" stroke="#ff4d6d" stroke-width="3"/>
        <text x="434" y="146" fill="${textCol}" font-size="12" font-weight="800">R_L (10kΩ)</text>

        <!-- Interactive Bias Battery -->
        <g class="svg-clickable" data-action="cycleBias">
          <rect x="355" y="182" width="100" height="44" rx="10" fill="#181d38" stroke="#ffb703" stroke-width="2" stroke-dasharray="4 3"/>
          <text x="405" y="201" text-anchor="middle" fill="#ffb703" font-size="11.5" font-weight="800">Vbias: ${s.vbias >= 0 ? "+" : ""}${s.vbias.toFixed(1)}V</text>
          <text x="405" y="217" text-anchor="middle" fill="#a6b1d0" font-size="9.5">TAP TO FLIP</text>
        </g>

        <!-- Vout Probe -->
        <circle cx="405" cy="94" r="7" fill="#ff4d6d" stroke="#ffffff" stroke-width="2"/>
        <rect x="448" y="76" width="120" height="36" rx="9" fill="#181d38" stroke="#ff4d6d" stroke-width="1.8"/>
        <text x="508" y="92" text-anchor="middle" fill="#ff4d6d" font-size="11" font-weight="800">PROBE: Vout</text>
        <text x="508" y="106" text-anchor="middle" fill="#ffffff" font-size="10.5">Clip @ ${s.vbias >= 0 ? "+" : ""}${s.vbias.toFixed(1)}V</text>
      `;
    } else if (activeExp === 1) {
      const z = computeZener();
      const s = state[1];
      const regCol = z.regulating ? "#00e5c3" : "#ff4d6d";
      content += `
        <!-- Power & Main Loop -->
        <path d="M 86 152 L 86 84 L 180 84" fill="none" stroke="#ffb703" stroke-width="4"/>
        <path d="M 272 84 L 468 84 L 468 112" fill="none" stroke="${regCol}" stroke-width="4" class="${z.regulating ? "current-flow" : "current-flow-slow"}"/>
        <path d="M 340 84 L 340 218" fill="none" stroke="${regCol}" stroke-width="3.5" class="${z.regulating ? "current-flow" : ""}"/>
        <path d="M 86 188 L 86 238 L 468 238 L 468 186" fill="none" stroke="#2f80ed" stroke-width="3.5"/>

        <!-- DC Input Source -->
        <rect x="44" y="132" width="84" height="56" rx="12" fill="#181d38" stroke="#ffb703" stroke-width="2.5"/>
        <text x="86" y="156" text-anchor="middle" fill="#ffb703" font-size="11" font-weight="800">DC SUPPLY</text>
        <text x="86" y="175" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="800">${s.vin.toFixed(1)} V</text>

        <!-- Series Resistor Rs -->
        <rect x="180" y="66" width="92" height="36" rx="8" fill="#7c66ff" stroke="#ffffff" stroke-width="1.5"/>
        <text x="226" y="88" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="800">Rs = ${s.rs}Ω</text>

        <!-- Interactive Zener Diode -->
        <g class="svg-clickable" data-action="toggleZenerTest">
          <rect x="292" y="108" width="96" height="92" rx="12" fill="${z.regulating ? "rgba(0,229,195,0.16)" : "rgba(255,77,109,0.14)"}" stroke="${regCol}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <polygon points="322,168 358,168 340,136" fill="${regCol}" stroke="#ffffff" stroke-width="1.5"/>
          <path d="M 320 132 L 326 136 L 354 136 L 360 140" fill="none" stroke="#ffffff" stroke-width="3.5"/>
          <text x="340" y="187" text-anchor="middle" fill="${isBB ? "#12162b" : "#ffffff"}" font-size="10.5" font-weight="800">Vz=${s.vz.toFixed(1)}V (${z.regulating ? "ON" : "OFF"})</text>
        </g>

        <!-- Load Resistor Rl -->
        <rect x="436" y="112" width="64" height="74" rx="10" fill="#ffb703" stroke="#12162b" stroke-width="2"/>
        <text x="468" y="145" text-anchor="middle" fill="#12162b" font-size="11.5" font-weight="900">Rl</text>
        <text x="468" y="162" text-anchor="middle" fill="#12162b" font-size="11" font-weight="800">${s.rl}Ω</text>

        <!-- Live Node Badge -->
        <rect x="430" y="34" width="144" height="36" rx="9" fill="#181d38" stroke="${regCol}" stroke-width="2"/>
        <text x="502" y="50" text-anchor="middle" fill="${regCol}" font-size="10.5" font-weight="800">Vout = ${z.vout.toFixed(2)} V</text>
        <text x="502" y="63" text-anchor="middle" fill="#a6b1d0" font-size="10">Vth=${z.vth.toFixed(2)}V | Iz=${z.izMa.toFixed(1)}mA</text>
      `;
    } else if (activeExp === 2) {
      const s = state[2];
      const amp = computeCEAmp();
      const isCS = s.emitterMode === "cs";
      content += `
        <!-- Rails -->
        <line x1="180" y1="32" x2="360" y2="32" stroke="#ff4d6d" stroke-width="3.5"/>
        <text x="270" y="25" text-anchor="middle" fill="#ff4d6d" font-size="11.5" font-weight="800">+Vcc = 12.0V</text>
        <!-- Signal In -> C1 -> Base -->
        <path d="M 74 148 L 138 148" stroke="#00e5c3" stroke-width="3.5" class="current-flow"/>
        <line x1="140" y1="132" x2="140" y2="164" stroke="#ffb703" stroke-width="4"/>
        <line x1="150" y1="132" x2="150" y2="164" stroke="#ffb703" stroke-width="4"/>
        <text x="145" y="122" text-anchor="middle" fill="${textCol}" font-size="10.5" font-weight="800">C1</text>
        <path d="M 152 148 L 245 148" stroke="#00e5c3" stroke-width="3.5"/>

        <!-- Input Badge -->
        <circle cx="62" cy="148" r="22" fill="#181d38" stroke="#00e5c3" stroke-width="2.5"/>
        <text x="62" y="152" text-anchor="middle" fill="#00e5c3" font-size="10.5" font-weight="800">${s.vinMv}mV</text>

        <!-- Rc from Vcc to Collector -->
        <path d="M 292 32 L 292 52" stroke="#ff4d6d" stroke-width="3.5"/>
        <rect x="266" y="52" width="52" height="36" rx="7" fill="#7c66ff" stroke="#fff" stroke-width="1.5"/>
        <text x="292" y="74" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="800">Rc ${(s.rc/1000).toFixed(1)}k</text>
        <path d="M 292 88 L 292 126" stroke="#ff4d6d" stroke-width="3.5" class="current-flow"/>

        <!-- NPN BJT Symbol -->
        <circle cx="276" cy="148" r="28" fill="#181d38" stroke="#9d8cff" stroke-width="2.5"/>
        <line x1="264" y1="132" x2="264" y2="164" stroke="#ffffff" stroke-width="3.5"/>
        <line x1="264" y1="142" x2="292" y2="126" stroke="#ffffff" stroke-width="2.5"/>
        <line x1="264" y1="154" x2="292" y2="170" stroke="#ffffff" stroke-width="2.5"/>
        <polygon points="288,167 279,169 284,160" fill="#00e5c3"/>

        <!-- Interactive Emitter Block (RE vs Current Source) -->
        <g class="svg-clickable" data-action="toggleEmitter">
          <rect x="234" y="182" width="116" height="58" rx="11" fill="${isCS ? "rgba(0,229,195,0.18)" : "rgba(255,183,3,0.18)"}" stroke="${isCS ? "#00e5c3" : "#ffb703"}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <text x="292" y="205" text-anchor="middle" fill="${isBB ? "#12162b" : "#ffffff"}" font-size="11" font-weight="800">${isCS ? "CURRENT SRC" : "RE = " + s.re + "Ω"}</text>
          <text x="292" y="220" text-anchor="middle" fill="${isCS ? "#00e5c3" : "#ffb703"}" font-size="10" font-weight="700">${isCS ? (s.bypassCe ? "1.5mA + CE" : "1.5mA (No CE)") : "TAP TO SWAP"}</text>
          <text x="292" y="233" text-anchor="middle" fill="${textCol}" font-size="9">TAP TO TOGGLE</text>
        </g>

        <!-- Collector Node A -> Coupling Cap C2 -> Node B -->
        <path d="M 292 106 L 418 106" stroke="#ff4d6d" stroke-width="3.5"/>
        <line x1="420" y1="88" x2="420" y2="124" stroke="#ffb703" stroke-width="4.5"/>
        <line x1="431" y1="88" x2="431" y2="124" stroke="#ffb703" stroke-width="4.5"/>
        <text x="425" y="78" text-anchor="middle" fill="${textCol}" font-size="11" font-weight="800">C2 (10µF)</text>
        <path d="M 433 106 L 520 106 L 520 225" stroke="#00e5c3" stroke-width="3.5" class="current-flow"/>
        <rect x="502" y="138" width="36" height="54" rx="7" fill="#181d38" stroke="#00e5c3" stroke-width="2"/>
        <text x="520" y="169" text-anchor="middle" fill="#00e5c3" font-size="10" font-weight="800">RL</text>

        <!-- Clickable Probe A -->
        <g class="svg-clickable" data-action="probeCollector">
          <circle cx="358" cy="106" r="8" fill="#ff4d6d" stroke="#ffffff" stroke-width="2"/>
          <rect x="318" y="48" width="90" height="36" rx="8" fill="#181d38" stroke="#ff4d6d" stroke-width="1.8"/>
          <text x="363" y="64" text-anchor="middle" fill="#ff4d6d" font-size="10" font-weight="800">NODE A (AC+DC)</text>
          <text x="363" y="77" text-anchor="middle" fill="#ffffff" font-size="10">DC: ${amp.vcDc.toFixed(1)}V</text>
        </g>

        <!-- Clickable Probe B -->
        <g class="svg-clickable" data-action="probeOutput">
          <circle cx="484" cy="106" r="8" fill="#00e5c3" stroke="#ffffff" stroke-width="2"/>
          <rect x="466" y="48" width="114" height="36" rx="8" fill="#181d38" stroke="#00e5c3" stroke-width="1.8"/>
          <text x="523" y="64" text-anchor="middle" fill="#00e5c3" font-size="10" font-weight="800">NODE B (AC ONLY)</text>
          <text x="523" y="77" text-anchor="middle" fill="#ffffff" font-size="10">DC: 0.0V | Av:${amp.av.toFixed(1)}</text>
        </g>
      `;
    } else {
      const s = state[3];
      const m = computeMirror();
      const showStages = Math.min(s.stages, 5);
      let stageSvg = "";
      for (let i = 0; i < showStages; i++) {
        const x = 235 + i * 68;
        const label = i === 4 && s.stages > 5 ? `Q${s.stages}` : `Q${i + 1}`;
        stageSvg += `
          <line x1="${x}" y1="68" x2="${x}" y2="122" stroke="#00e5c3" stroke-width="3" class="current-flow"/>
          <rect x="${x - 22}" y="122" width="44" height="56" rx="10" fill="#181d38" stroke="${s.deviceView === "bjt" ? "#ff4d6d" : "#00e5c3"}" stroke-width="2"/>
          <text x="${x}" y="148" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="800">${label}</text>
          <text x="${x}" y="165" text-anchor="middle" fill="#a6b1d0" font-size="9">${s.deviceView === "mosfet" ? "MOS" : "Out"}</text>
          <line x1="${x}" y1="178" x2="${x}" y2="228" stroke="#2f80ed" stroke-width="3"/>
        `;
      }

      content += `
        <!-- Reference Current Source -->
        <rect x="46" y="50" width="96" height="44" rx="10" fill="#181d38" stroke="#ffb703" stroke-width="2.2"/>
        <text x="94" y="69" text-anchor="middle" fill="#ffb703" font-size="10.5" font-weight="800">Iref SOURCE</text>
        <text x="94" y="84" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="800">${s.iref.toFixed(1)} mA</text>
        <line x1="94" y1="94" x2="94" y2="122" stroke="#ffb703" stroke-width="3.5" class="current-flow"/>

        <!-- Diode-Connected Reference Transistor -->
        <rect x="64" y="122" width="60" height="56" rx="10" fill="#7c66ff" stroke="#ffffff" stroke-width="2"/>
        <text x="94" y="148" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="800">Q_ref</text>
        <text x="94" y="164" text-anchor="middle" fill="#e9e4ff" font-size="9.5">Diode-tied</text>
        <line x1="94" y1="178" x2="94" y2="228" stroke="#2f80ed" stroke-width="3.5"/>

        <!-- Shared Base / Gate Bus -->
        <line x1="124" y1="150" x2="${235 + (showStages - 1) * 68}" y2="150" stroke="${s.deviceView === "mosfet" ? "#00e5c3" : "#ff4d6d"}" stroke-width="4" class="${s.deviceView === "mosfet" ? "" : "current-flow"}"/>
        <rect x="132" y="190" width="168" height="24" rx="6" fill="#181d38" stroke="${s.deviceView === "mosfet" ? "#00e5c3" : "#ff4d6d"}" stroke-width="1.5"/>
        <text x="216" y="206" text-anchor="middle" fill="${s.deviceView === "mosfet" ? "#00e5c3" : "#ff4d6d"}" font-size="10.5" font-weight="700">
          ${s.deviceView === "mosfet" ? "Gate Bus: Ig = 0 µA" : `Base Bus steals ${m.ibTotalUa.toFixed(0)} µA`}
        </text>

        <!-- Ground Rail -->
        <line x1="70" y1="228" x2="550" y2="228" stroke="#2f80ed" stroke-width="3.5"/>

        <!-- Clickable Mirror Array -->
        <g class="svg-clickable" data-action="cycleMirrorView">
          ${stageSvg}
          <rect x="330" y="22" width="234" height="34" rx="9" fill="#181d38" stroke="#7c66ff" stroke-width="2"/>
          <text x="447" y="43" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800">
            N = ${s.stages} Stages | BJT Err: ${m.bjtErr.toFixed(1)}% | MOS: 0%
          </text>
        </g>
      `;
    }

    dom.boardStage.innerHTML = `<svg viewBox="0 0 600 270" role="img" aria-label="Interactive circuit diagram">${bg}${content}</svg>`;

    // Attach click listeners on interactive SVG components
    dom.boardStage.querySelectorAll("[data-action]").forEach((el) => {
      el.addEventListener("click", () => handleBoardAction(el.dataset.action));
    });
  }

  function handleBoardAction(action) {
    if (action === "flipDiode") {
      state[0].mode = state[0].mode === "positive" ? "negative" : "positive";
    } else if (action === "cycleBias") {
      if (state[0].vbias === 0) state[0].vbias = 2.0;
      else if (state[0].vbias > 0) state[0].vbias = -state[0].vbias;
      else state[0].vbias = 0;
    } else if (action === "toggleZenerTest") {
      state[1].vin = state[1].vin < state[1].vz + 1 ? 12.0 : 4.0;
    } else if (action === "toggleEmitter") {
      state[2].emitterMode = state[2].emitterMode === "re" ? "cs" : "re";
    } else if (action === "probeCollector") {
      state[2].probe = state[2].probe === "collector" ? "both" : "collector";
    } else if (action === "probeOutput") {
      state[2].probe = state[2].probe === "output" ? "both" : "output";
    } else if (action === "cycleMirrorView") {
      const order = ["both", "bjt", "mosfet"];
      const idx = order.indexOf(state[3].deviceView);
      state[3].deviceView = order[(idx + 1) % order.length];
    }
    renderControls();
    updateAll();
  }

  // -------------------- TELEMETRY & STATUS --------------------
  function renderMetricsAndStatus() {
    let items = [];
    let statusText = "";
    let statusClass = "";
    let ledWarn = false;

    if (activeExp === 0) {
      const s = state[0];
      const maxOut = computeClipper(s.amp).vout;
      const minOut = computeClipper(-s.amp).vout;
      const thresh = s.mode === "positive" ? (s.vbias - s.vdrop) : (s.vbias + s.vdrop);
      items = [
        { k: "Clipper Mode", v: s.mode === "positive" ? "Positive" : "Negative", cls: "purple" },
        { k: "Clipping Level", v: `${s.vbias >= 0 ? "+" : ""}${s.vbias.toFixed(2)} V`, cls: "amber" },
        { k: "Diode Turn-On", v: `${thresh >= 0 ? "+" : ""}${thresh.toFixed(2)} V`, cls: "teal" },
        { k: "Input Peak (±)", v: `±${s.amp.toFixed(1)} V`, cls: "" },
        { k: "Vout Maximum", v: `${maxOut.toFixed(2)} V`, cls: "coral" },
        { k: "Vout Minimum", v: `${minOut.toFixed(2)} V`, cls: "coral" }
      ];
      statusText = s.mode === "positive"
        ? `Positive Clipper active: Output is clamped flat at ${s.vbias.toFixed(1)}V whenever Vin ≥ ${(s.vbias - s.vdrop).toFixed(1)}V.`
        : `Negative Clipper active: Output is clamped flat at ${s.vbias.toFixed(1)}V whenever Vin ≤ ${(s.vbias + s.vdrop).toFixed(1)}V.`;
    } else if (activeExp === 1) {
      const z = computeZener();
      const s = state[1];
      ledWarn = !z.regulating || z.overPower;
      items = [
        { k: "Output Vout", v: `${z.vout.toFixed(2)} V`, cls: z.regulating ? "teal" : "coral" },
        { k: "Thevenin Vth", v: `${z.vth.toFixed(2)} V`, cls: "purple" },
        { k: "Zener Current Iz", v: `${z.izMa.toFixed(2)} mA`, cls: z.regulating ? "teal" : "amber" },
        { k: "Load Current Il", v: `${z.ilMa.toFixed(2)} mA`, cls: "" },
        { k: "Min Rl for Reg.", v: isFinite(z.rlMin) ? `${Math.round(z.rlMin)} Ω` : "N/A (Vin≤Vz)", cls: "amber" },
        { k: "Zener Power Pz", v: `${z.pzMw.toFixed(1)} mW`, cls: z.overPower ? "coral" : "" }
      ];
      if (!z.regulating) {
        statusClass = "warn";
        statusText = `UNREGULATED (Vth = ${z.vth.toFixed(2)}V < Vz = ${s.vz.toFixed(1)}V): Zener is OFF. Increase Vin above ${z.vinKnee.toFixed(2)}V or increase Rl / reduce Rs.`;
      } else if (z.overPower) {
        statusClass = "warn";
        statusText = `WARNING: High Zener Power (${z.pzMw.toFixed(0)} mW > 500 mW)! Increase Rs to protect the Zener diode.`;
      } else {
        statusText = `REGULATING (Vth = ${z.vth.toFixed(2)}V ≥ Vz = ${s.vz.toFixed(1)}V): Vout is held steady at ${z.vout.toFixed(2)}V.`;
      }
    } else if (activeExp === 2) {
      const amp = computeCEAmp();
      const s = state[2];
      ledWarn = amp.clipped;
      items = [
        { k: "DC Bias Ic", v: `${amp.icMa.toFixed(2)} mA`, cls: "purple" },
        { k: "Collector DC", v: `${amp.vcDc.toFixed(2)} V`, cls: "amber" },
        { k: "Voltage Gain Av", v: `${amp.av.toFixed(1)} V/V`, cls: "teal" },
        { k: "After Cap DC", v: "0.00 V", cls: "teal" },
        { k: "After Cap AC Pk", v: `${amp.voutPk.toFixed(2)} V`, cls: amp.clipped ? "coral" : "" },
        { k: "High-Pass fc", v: `${amp.fc.toFixed(1)} Hz`, cls: "" }
      ];
      if (amp.clipped) {
        statusClass = "warn";
        statusText = `CLIPPING DETECTED: High gain (${amp.av.toFixed(1)}) is driving the collector into Vcc/saturation rails! Reduce Vin.`;
      } else if (s.emitterMode === "cs" && !s.bypassCe) {
        statusClass = "amber";
        statusText = `Current Source without CE: DC bias is rock-solid (${amp.icMa.toFixed(2)}mA), but high AC emitter impedance heavily suppresses AC gain!`;
      } else {
        statusText = `Probe A shows AC riding on ${amp.vcDc.toFixed(2)}V DC; Probe B (after C2) isolates pure AC centered at 0V (180° inverted).`;
      }
    } else {
      const m = computeMirror();
      const s = state[3];
      ledWarn = m.bjtErr > 10;
      items = [
        { k: "Mirror Stages N", v: `${s.stages}`, cls: "purple" },
        { k: "Target Iref", v: `${s.iref.toFixed(2)} mA`, cls: "amber" },
        { k: "BJT Iout", v: `${m.bjtIout.toFixed(3)} mA`, cls: "coral" },
        { k: "BJT Error", v: `${m.bjtErr.toFixed(2)} %`, cls: "coral" },
        { k: "MOSFET Iout", v: `${m.mosIout.toFixed(3)} mA`, cls: "teal" },
        { k: "MOSFET Error", v: "0.00 %", cls: "teal" }
      ];
      statusClass = m.bjtErr > 10 ? "warn" : "";
      statusText = `At N = ${s.stages} (β = ${s.beta}): BJT base currents steal ${m.ibTotalUa.toFixed(1)} µA (${m.bjtErr.toFixed(2)}% error), while MOSFET draws 0 µA gate current.`;
    }

    dom.circuitLed.className = "status-led" + (ledWarn ? " warn" : "");
    dom.statusStrip.className = "status-strip" + (statusClass ? " " + statusClass : "");
    dom.statusStrip.textContent = statusText;

    dom.metricsGrid.innerHTML = items.map((it) => `
      <div class="metric-box">
        <div class="metric-k">${it.k}</div>
        <div class="metric-v ${it.cls}">${it.v}</div>
      </div>
    `).join("");

    renderLegend();
  }

  function renderLegend() {
    let entries = [];
    if (activeExp === 0) {
      entries = [
        { color: "#00e5c3", label: "Input Sine Vin(t)" },
        { color: "#ff4d6d", label: "Clipped Output Vout(t)" },
        { color: "#ffb703", label: "Bias Threshold (Vbias)" }
      ];
    } else if (activeExp === 1) {
      entries = [
        { color: "#00e5c3", label: "Vout vs Vin Sweep" },
        { color: "#ffb703", label: "Target Zener Voltage Vz" },
        { color: "#7c66ff", label: "Current Operating Point" }
      ];
    } else if (activeExp === 2) {
      entries = [
        { color: "#ff4d6d", label: "Node A: Collector (AC + DC)" },
        { color: "#00e5c3", label: "Node B: After Cap C2 (AC Only)" },
        { color: "#9d8cff", label: "Input Vin (x20 scale)" }
      ];
    } else {
      entries = [
        { color: "#00e5c3", label: "MOSFET Mirror (Flat / Ideal)" },
        { color: "#ff4d6d", label: "BJT Mirror (Base Current Droop)" },
        { color: "#ffb703", label: "Selected N Marker" }
      ];
    }

    dom.scopeLegend.innerHTML = entries.map((e) => `
      <span class="legend-item">
        <span class="legend-swatch" style="background:${e.color}"></span>
        ${e.label}
      </span>
    `).join("");
  }

  // -------------------- OSCILLOSCOPE / PLOTTER (HiDPI CANVAS) --------------------
  function resizeCanvas() {
    const rect = dom.scopeWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    dom.scopeCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    dom.scopeCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  function drawScope() {
    const canvas = dom.scopeCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    if (w < 10 || h < 10) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const pad = { top: 22, right: 20, bottom: 32, left: 48 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;

    // Background Grid
    ctx.strokeStyle = "rgba(157, 140, 255, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const gx = pad.left + (pw * i) / 8;
      ctx.beginPath(); ctx.moveTo(gx, pad.top); ctx.lineTo(gx, pad.top + ph); ctx.stroke();
    }
    for (let j = 0; j <= 6; j++) {
      const gy = pad.top + (ph * j) / 6;
      ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(pad.left + pw, gy); ctx.stroke();
    }

    const toX = (norm) => pad.left + norm * pw;
    const drawYAxisLabels = (yMin, yMax, unit) => {
      ctx.fillStyle = "#8a96bd";
      ctx.font = "11px monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let j = 0; j <= 4; j++) {
        const val = yMax - ((yMax - yMin) * j) / 4;
        const y = pad.top + (ph * j) / 4;
        ctx.fillText(`${val.toFixed(1)}${unit}`, pad.left - 6, y);
      }
    };

    const drawXAxisLabels = (labels) => {
      ctx.fillStyle = "#8a96bd";
      ctx.font = "11px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      labels.forEach((lbl, idx) => {
        const x = pad.left + (pw * idx) / (labels.length - 1);
        ctx.fillText(lbl, x, pad.top + ph + 8);
      });
    };

    let probeText = "";

    // -------- EXP 1: SERIES CLIPPER --------
    if (activeExp === 0) {
      const s = state[0];
      const yMax = Math.max(12, Math.ceil(s.amp + 2));
      const yMin = -yMax;
      const toY = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * ph;

      drawYAxisLabels(yMin, yMax, "V");
      drawXAxisLabels(["0 ms", "0.5 ms", "1.0 ms", "1.5 ms", "2.0 ms"]);

      // Zero line
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath(); ctx.moveTo(pad.left, toY(0)); ctx.lineTo(pad.left + pw, toY(0)); ctx.stroke();

      // Vbias dashed line
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(pad.left, toY(s.vbias)); ctx.lineTo(pad.left + pw, toY(s.vbias)); ctx.stroke();
      ctx.setLineDash([]);

      // Input Sine
      ctx.strokeStyle = "#00e5c3";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const t = i / 220;
        const vin = s.amp * Math.sin(2 * Math.PI * 2 * t + animPhase);
        const x = toX(t), y = toY(vin);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Clipped Output
      ctx.strokeStyle = "#ff4d6d";
      ctx.lineWidth = 3;
      ctx.shadowColor = "rgba(255,77,109,0.5)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const t = i / 220;
        const vin = s.amp * Math.sin(2 * Math.PI * 2 * t + animPhase);
        const vout = computeClipper(vin).vout;
        const x = toX(t), y = toY(vout);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (probeXNorm !== null) {
        const vin = s.amp * Math.sin(2 * Math.PI * 2 * probeXNorm + animPhase);
        const vout = computeClipper(vin).vout;
        const px = toX(probeXNorm);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + ph); ctx.stroke();
        ctx.setLineDash([]);
        probeText = `t=${(probeXNorm * 2).toFixed(2)}ms | Vin=${vin.toFixed(2)}V | Vout=${vout.toFixed(2)}V`;
      }
    }

    // -------- EXP 2: ZENER REGULATOR SWEEP --------
    else if (activeExp === 1) {
      const s = state[1];
      const yMin = 0, yMax = 12;
      const toY = (v) => pad.top + ((yMax - Math.min(yMax, v)) / (yMax - yMin)) * ph;

      drawYAxisLabels(yMin, yMax, "V");
      drawXAxisLabels(["0V", "3.75V", "7.5V", "11.25V", "15V"]);

      // Highlight Regulated Region
      const zCur = computeZener();
      const kneeNorm = Math.min(1, zCur.vinKnee / 15);
      if (kneeNorm < 1) {
        ctx.fillStyle = "rgba(0, 229, 195, 0.08)";
        ctx.fillRect(toX(kneeNorm), pad.top, pw * (1 - kneeNorm), ph);
      }

      // Target Vz Line
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(pad.left, toY(s.vz)); ctx.lineTo(pad.left + pw, toY(s.vz)); ctx.stroke();
      ctx.setLineDash([]);

      // Vout vs Vin Curve (0..15V)
      ctx.strokeStyle = "#00e5c3";
      ctx.lineWidth = 3;
      ctx.shadowColor = "rgba(0,229,195,0.45)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i <= 150; i++) {
        const vin = (i / 150) * 15;
        const vout = computeZener(vin).vout;
        const x = toX(i / 150), y = toY(vout);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Operating Point Dot
      const opX = toX(s.vin / 15);
      const opY = toY(zCur.vout);
      ctx.fillStyle = "#7c66ff";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(opX, opY, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      if (probeXNorm !== null) {
        const vinP = probeXNorm * 15;
        const zp = computeZener(vinP);
        const px = toX(probeXNorm);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + ph); ctx.stroke();
        ctx.setLineDash([]);
        probeText = `Vin=${vinP.toFixed(1)}V | Vout=${zp.vout.toFixed(2)}V | Iz=${zp.izMa.toFixed(1)}mA (${zp.regulating ? "REG" : "OFF"})`;
      }
    }

    // -------- EXP 3: CE AMPLIFIER --------
    else if (activeExp === 2) {
      const s = state[2];
      const amp = computeCEAmp();
      const yMin = -6, yMax = 14;
      const toY = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * ph;

      drawYAxisLabels(yMin, yMax, "V");
      drawXAxisLabels(["0 ms", "0.5 ms", "1.0 ms", "1.5 ms", "2.0 ms"]);

      // 0V axis & DC offset line
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.beginPath(); ctx.moveTo(pad.left, toY(0)); ctx.lineTo(pad.left + pw, toY(0)); ctx.stroke();

      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(255, 77, 109, 0.5)";
      ctx.beginPath(); ctx.moveTo(pad.left, toY(amp.vcDc)); ctx.lineTo(pad.left + pw, toY(amp.vcDc)); ctx.stroke();
      ctx.setLineDash([]);

      const sampleCE = (tNorm) => {
        const vin = amp.vinPk * Math.sin(2 * Math.PI * 2 * tNorm + animPhase);
        const vcRaw = amp.vcDc + amp.av * vin;
        const vc = Math.max(0.2, Math.min(amp.vcc, vcRaw));
        const voutAc = (vc - amp.vcDc) * amp.hpGain;
        return { vin, vc, voutAc };
      };

      // Scaled Input (x20)
      ctx.strokeStyle = "rgba(157, 140, 255, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const t = i / 220;
        const x = toX(t), y = toY(sampleCE(t).vin * 20);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Node A: Collector (AC + DC)
      if (s.probe === "both" || s.probe === "collector") {
        ctx.strokeStyle = "#ff4d6d";
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i <= 220; i++) {
          const t = i / 220;
          const x = toX(t), y = toY(sampleCE(t).vc);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Node B: After Cap (Pure AC)
      if (s.probe === "both" || s.probe === "output") {
        ctx.strokeStyle = "#00e5c3";
        ctx.lineWidth = 2.8;
        ctx.shadowColor = "rgba(0,229,195,0.4)";
        ctx.shadowBlur = 7;
        ctx.beginPath();
        for (let i = 0; i <= 220; i++) {
          const t = i / 220;
          const x = toX(t), y = toY(sampleCE(t).voutAc);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      if (probeXNorm !== null) {
        const pt = sampleCE(probeXNorm);
        const px = toX(probeXNorm);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + ph); ctx.stroke();
        ctx.setLineDash([]);
        probeText = `Collector(A)=${pt.vc.toFixed(2)}V | AfterCap(B)=${pt.voutAc.toFixed(2)}V`;
      }
    }

    // -------- EXP 4: CURRENT MIRROR SCALING --------
    else {
      const s = state[3];
      const isErr = s.plotMetric === "error";
      const yMin = 0;
      const yMax = isErr ? Math.max(25, Math.ceil(computeMirror(20).bjtErr + 5)) : s.iref * 1.25;
      const toY = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * ph;

      drawYAxisLabels(yMin, yMax, isErr ? "%" : "mA");
      drawXAxisLabels(["N=1", "N=5", "N=10", "N=15", "N=20"]);

      // MOSFET Line
      if (s.deviceView === "both" || s.deviceView === "mosfet") {
        ctx.strokeStyle = "#00e5c3";
        ctx.lineWidth = 3;
        ctx.shadowColor = "rgba(0,229,195,0.45)";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        for (let n = 1; n <= 20; n++) {
          const m = computeMirror(n);
          const x = toX((n - 1) / 19);
          const y = toY(isErr ? m.mosErr : m.mosIout);
          if (n === 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // BJT Curve
      if (s.deviceView === "both" || s.deviceView === "bjt") {
        ctx.strokeStyle = "#ff4d6d";
        ctx.lineWidth = 3;
        ctx.shadowColor = "rgba(255,77,109,0.45)";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        for (let n = 1; n <= 20; n++) {
          const m = computeMirror(n);
          const x = toX((n - 1) / 19);
          const y = toY(isErr ? m.bjtErr : m.bjtIout);
          if (n === 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Current N vertical highlight
      const curX = toX((s.stages - 1) / 19);
      const curM = computeMirror(s.stages);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(curX, pad.top); ctx.lineTo(curX, pad.top + ph); ctx.stroke();
      ctx.setLineDash([]);

      // Dots at selected N
      if (s.deviceView !== "bjt") {
        ctx.fillStyle = "#00e5c3";
        ctx.beginPath(); ctx.arc(curX, toY(isErr ? curM.mosErr : curM.mosIout), 6, 0, Math.PI * 2); ctx.fill();
      }
      if (s.deviceView !== "mosfet") {
        ctx.fillStyle = "#ff4d6d";
        ctx.beginPath(); ctx.arc(curX, toY(isErr ? curM.bjtErr : curM.bjtIout), 6, 0, Math.PI * 2); ctx.fill();
      }

      if (probeXNorm !== null) {
        const nProbe = Math.max(1, Math.min(20, Math.round(1 + probeXNorm * 19)));
        const mp = computeMirror(nProbe);
        probeText = `N=${nProbe} | BJT=${mp.bjtIout.toFixed(2)}mA (${mp.bjtErr.toFixed(1)}% err) | MOS=${mp.mosIout.toFixed(2)}mA`;
      }
    }

    if (probeText) {
      dom.probeTooltip.textContent = probeText;
      dom.probeTooltip.classList.remove("hidden");
    } else {
      dom.probeTooltip.classList.add("hidden");
    }

    ctx.restore();
  }

  // -------------------- CHECKLIST, Q&A, LOGS --------------------
  function renderChecklist() {
    const steps = EXPERIMENTS[activeExp].steps;
    const doneMap = checkedSteps[activeExp];
    dom.checklistEl.innerHTML = "";

    let doneCount = 0;
    steps.forEach((txt, idx) => {
      const isDone = !!doneMap[idx];
      if (isDone) doneCount++;
      const li = document.createElement("li");
      li.className = "check-item" + (isDone ? " done" : "");
      li.innerHTML = `<input type="checkbox" ${isDone ? "checked" : ""} /><span>${txt}</span>`;
      const cb = li.querySelector("input");
      li.addEventListener("click", (e) => {
        if (e.target !== cb) cb.checked = !cb.checked;
        doneMap[idx] = cb.checked;
        renderChecklist();
      });
      dom.checklistEl.appendChild(li);
    });

    dom.progressLabel.textContent = `${doneCount} of ${steps.length} steps completed`;
    dom.progressFill.style.width = `${(doneCount / steps.length) * 100}%`;
  }

  function renderQA() {
    const qas = EXPERIMENTS[activeExp].qa;
    dom.qaContainer.innerHTML = qas.map((item, i) => `
      <details class="qa-item" ${i === 0 ? "open" : ""}>
        <summary>${item.q}</summary>
        <div class="qa-body">${item.a}</div>
      </details>
    `).join("");
  }

  function logCurrentReading() {
    let row = [];
    if (activeExp === 0) {
      const s = state[0];
      row = [
        s.mode === "positive" ? "Positive" : "Negative",
        s.amp.toFixed(1),
        s.vbias.toFixed(1),
        s.vdrop.toFixed(1),
        s.vbias.toFixed(1),
        computeClipper(s.amp).vout.toFixed(2),
        computeClipper(-s.amp).vout.toFixed(2)
      ];
    } else if (activeExp === 1) {
      const s = state[1];
      const z = computeZener();
      row = [
        s.vin.toFixed(1), s.vz.toFixed(1), s.rs, s.rl,
        z.vth.toFixed(2), z.vout.toFixed(2), z.izMa.toFixed(2),
        z.regulating ? "Regulating" : "Diode OFF"
      ];
    } else if (activeExp === 2) {
      const s = state[2];
      const a = computeCEAmp();
      row = [
        s.emitterMode === "re" ? `RE (${s.re}Ω)` : "Current Source",
        s.emitterMode === "cs" ? (s.bypassCe ? "ON" : "OFF") : "N/A",
        s.vinMv, a.icMa.toFixed(2), a.vcDc.toFixed(2),
        Math.abs(a.av).toFixed(2), a.voutPk.toFixed(2)
      ];
    } else {
      const s = state[3];
      const m = computeMirror();
      row = [
        s.stages, s.iref.toFixed(2), s.beta,
        m.bjtIout.toFixed(3), m.bjtErr.toFixed(2),
        m.mosIout.toFixed(3), "0.00"
      ];
    }

    logs[activeExp].push(row);
    renderLogTable();
    // Subtle button confirmation
    const orig = dom.logReadingBtn.textContent;
    dom.logReadingBtn.textContent = "Logged!";
    setTimeout(() => { dom.logReadingBtn.textContent = orig; }, 700);
  }

  function renderLogTable() {
    const headers = EXPERIMENTS[activeExp].logHeaders;
    const rows = logs[activeExp];
    dom.logCount.textContent = rows.length;
    dom.obsHead.innerHTML = `<tr><th>#</th>${headers.map((h) => `<th>${h}</th>`).join("")}</tr>`;
    if (rows.length === 0) {
      dom.obsBody.innerHTML = `<tr><td class="empty-row" colspan="${headers.length + 1}">No readings logged yet. Adjust sliders and tap "+ Log Reading".</td></tr>`;
    } else {
      dom.obsBody.innerHTML = rows.map((r, i) => `
        <tr><td>${i + 1}</td>${r.map((cell) => `<td>${cell}</td>`).join("")}</tr>
      `).join("");
    }
  }

  function exportCSV() {
    const headers = ["#", ...EXPERIMENTS[activeExp].logHeaders];
    const rows = logs[activeExp];
    if (rows.length === 0) {
      alert("Log at least one reading first!");
      return;
    }
    const csvLines = [
      headers.join(","),
      ...rows.map((r, i) => [i + 1, ...r].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    ];
    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EEC_Exp0${activeExp + 1}_Observations.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // -------------------- MASTER UPDATE & ANIMATION LOOP --------------------
  function updateAll() {
    renderBoard();
    renderMetricsAndStatus();
    drawScope();
  }

  function animate(ts) {
    if (!lastFrame) lastFrame = ts;
    const dt = (ts - lastFrame) / 1000;
    lastFrame = ts;

    if (isPlaying && (activeExp === 0 || activeExp === 2)) {
      animPhase -= dt * 2.6;
      drawScope();
    }
    requestAnimationFrame(animate);
  }

  // -------------------- EVENT WIRING --------------------
  dom.guideToggleBtn.addEventListener("click", () => {
    const hidden = dom.guidePanel.classList.toggle("hidden");
    dom.guideToggleBtn.setAttribute("aria-expanded", String(!hidden));
  });

  dom.resetExpBtn.addEventListener("click", () => {
    state[activeExp] = { ...DEFAULTS[activeExp] };
    renderControls();
    updateAll();
  });

  dom.expTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      dom.expTabs.forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      activeExp = parseInt(tab.dataset.exp, 10);
      probeXNorm = null;
      renderExperimentChrome();
    });
  });

  dom.viewBreadboardBtn.addEventListener("click", () => {
    viewMode = "breadboard";
    dom.viewBreadboardBtn.classList.add("active");
    dom.viewSchematicBtn.classList.remove("active");
    renderBoard();
  });

  dom.viewSchematicBtn.addEventListener("click", () => {
    viewMode = "schematic";
    dom.viewSchematicBtn.classList.add("active");
    dom.viewBreadboardBtn.classList.remove("active");
    renderBoard();
  });

  dom.playPauseBtn.addEventListener("click", () => {
    isPlaying = !isPlaying;
    dom.playPauseBtn.textContent = isPlaying ? "Pause Wave" : "Play Wave";
  });

  dom.logReadingBtn.addEventListener("click", logCurrentReading);
  dom.clearLogsBtn.addEventListener("click", () => { logs[activeExp] = []; renderLogTable(); });
  dom.exportCsvBtn.addEventListener("click", exportCSV);

  dom.studyTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      dom.studyTabs.forEach((t) => t.classList.remove("active"));
      dom.studyPanels.forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById("panel-" + tab.dataset.study).classList.add("active");
    });
  });

  // Pointer/Touch Probe on Oscilloscope
  const handleProbeMove = (e) => {
    const rect = dom.scopeCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = 48, padRight = 20;
    const norm = (x - padLeft) / (rect.width - padLeft - padRight);
    probeXNorm = Math.max(0, Math.min(1, norm));
    drawScope();
  };

  dom.scopeCanvas.addEventListener("pointerdown", handleProbeMove);
  dom.scopeCanvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" || e.buttons > 0) handleProbeMove(e);
  });
  dom.scopeCanvas.addEventListener("pointerleave", () => {
    probeXNorm = null;
    drawScope();
  });

  // Responsive HiDPI Resize
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      resizeCanvas();
      drawScope();
    }).observe(dom.scopeWrap);
  }
  window.addEventListener("resize", () => {
    resizeCanvas();
    drawScope();
  });

  // -------------------- INIT --------------------
  resizeCanvas();
  renderExperimentChrome();
  requestAnimationFrame(animate);
})();
