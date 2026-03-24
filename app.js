// ============================================
// DUB SCIENTIST — App Controller
// Connects UI to the audio engine
// ============================================

const engine = new DubEngine();
let isInitialized = false;
let animFrame = null;

// === SERVICE WORKER REGISTRATION ===
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js');
      console.log('[PWA] Service Worker registered:', registration.scope);

      // Handle updates
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            // New version available
            console.log('[PWA] New version available');
          }
        });
      });
    } catch (error) {
      console.log('[PWA] Service Worker registration failed:', error);
    }
  });
}

// === INIT ===
async function initApp() {
  if (isInitialized) return;
  await engine.init();
  isInitialized = true;
  buildSequencer();
  initKnobs();
  startVisuals();
}

// === TRANSPORT ===
const btnPlay = document.getElementById('btnPlay');
const btnStop = document.getElementById('btnStop');
const bpmSlider = document.getElementById('bpmSlider');
const bpmValue = document.getElementById('bpmValue');
const bpmDisplay = document.getElementById('bpmDisplay');
const statusDot = document.getElementById('statusDot');

btnPlay.addEventListener('click', async () => {
  await initApp();
  if (engine.isPlaying) {
    engine.stop();
    btnPlay.classList.remove('active');
    statusDot.classList.remove('playing');
    return;
  }
  engine.start();
  btnPlay.classList.add('active');
  statusDot.classList.add('playing');
});

btnStop.addEventListener('click', () => {
  engine.stop();
  btnPlay.classList.remove('active');
  statusDot.classList.remove('playing');
  updateSequencerStep(-1);
});

bpmSlider.addEventListener('input', (e) => {
  const bpm = parseInt(e.target.value);
  engine.setBPM(bpm);
  bpmValue.textContent = bpm;
  bpmDisplay.textContent = bpm + ' BPM';
});

// Pattern buttons
document.querySelectorAll('.btn-pattern').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.btn-pattern').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setPattern(btn.dataset.pattern);
    buildSequencer(); // rebuild grid for new pattern
  });
});

// === CHANNEL FADERS ===
document.querySelectorAll('.channel').forEach(ch => {
  const name = ch.dataset.channel;
  const fader = ch.querySelector('.fader');
  const muteBtn = ch.querySelector('.btn-mute');
  
  if (fader) {
    fader.addEventListener('input', async (e) => {
      await initApp();
      engine.setChannelVolume(name, parseInt(e.target.value) / 100);
    });
  }
  
  if (muteBtn) {
    muteBtn.addEventListener('click', async () => {
      await initApp();
      const muted = !engine.channels[name].muted;
      engine.setChannelMute(name, muted);
      muteBtn.classList.toggle('active', muted);
    });
  }
});

// === KNOB SYSTEM ===
const knobState = {};

function initKnobs() {
  document.querySelectorAll('.knob').forEach(knob => {
    const param = knob.dataset.param;
    const channel = knob.dataset.channel;
    const id = channel ? `${param}-${channel}` : param;
    
    // Set initial rotation based on defaults
    let initialValue = 0;
    switch(param) {
      case 'delay-time': initialValue = 0.375; break;
      case 'delay-feedback': initialValue = 0.45; break;
      case 'delay-filter': initialValue = 0.5; break;
      case 'delay-wet': initialValue = 0.5; break;
      case 'reverb-decay': initialValue = 0.4; break;
      case 'reverb-damping': initialValue = 0.5; break;
      case 'reverb-wet': initialValue = 0.4; break;
      case 'hpf-freq': initialValue = 0; break;
      case 'hpf-res': initialValue = 0.25; break;
      default: initialValue = 0;
    }
    
    knobState[id] = { value: initialValue, startY: 0, startValue: 0 };
    updateKnobRotation(knob, initialValue);
    
    // Mouse drag
    knob.addEventListener('mousedown', (e) => {
      e.preventDefault();
      knobState[id].startY = e.clientY;
      knobState[id].startValue = knobState[id].value;
      
      const onMove = (e2) => {
        const delta = (knobState[id].startY - e2.clientY) / 150;
        const newVal = Math.max(0, Math.min(1, knobState[id].startValue + delta));
        knobState[id].value = newVal;
        updateKnobRotation(knob, newVal);
        applyKnobValue(param, channel, newVal);
      };
      
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    
    // Touch drag
    knob.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      knobState[id].startY = touch.clientY;
      knobState[id].startValue = knobState[id].value;
      
      const onMove = (e2) => {
        const touch2 = e2.touches[0];
        const delta = (knobState[id].startY - touch2.clientY) / 150;
        const newVal = Math.max(0, Math.min(1, knobState[id].startValue + delta));
        knobState[id].value = newVal;
        updateKnobRotation(knob, newVal);
        applyKnobValue(param, channel, newVal);
      };
      
      const onEnd = () => {
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
      };
      
      document.addEventListener('touchmove', onMove);
      document.addEventListener('touchend', onEnd);
    });
  });
}

function updateKnobRotation(knob, value) {
  const degrees = -135 + (value * 270); // -135 to +135
  const indicator = knob.querySelector('.knob-indicator');
  if (indicator) {
    indicator.style.transform = `translateX(-50%) rotate(${degrees}deg)`;
  }
}

function applyKnobValue(param, channel, value) {
  if (!isInitialized) return;
  
  switch(param) {
    case 'delay-send':
      engine.setDelaySend(channel, value);
      break;
    case 'reverb-send':
      engine.setReverbSend(channel, value);
      break;
    case 'delay-time':
      // Map 0-1 to 0.05-1.0 seconds
      engine.setDelayTime(0.05 + value * 0.95);
      break;
    case 'delay-feedback':
      // Map 0-1 to 0-0.9
      engine.setDelayFeedback(value * 0.9);
      break;
    case 'delay-filter':
      // Map 0-1 to 200-8000 Hz (log scale)
      engine.setDelayFilter(200 * Math.pow(40, value));
      break;
    case 'delay-wet':
      engine.setDelayWet(value);
      break;
    case 'reverb-decay':
      // Map 0-1 to 0.3-6.0 seconds
      engine.setReverbDecay(0.3 + value * 5.7);
      break;
    case 'reverb-damping':
      // Map 0-1 to 500-10000 Hz
      engine.setReverbDamping(500 + value * 9500);
      break;
    case 'reverb-wet':
      engine.setReverbWet(value);
      break;
    case 'hpf-freq':
      // Map 0-1 to 20-5000 Hz (log scale)
      engine.setHPFFreq(20 * Math.pow(250, value));
      break;
    case 'hpf-res':
      engine.setHPFResonance(value);
      break;
  }
}

// === STEP SEQUENCER ===
const seqGrid = document.getElementById('seqGrid');
const stepCounter = document.getElementById('stepCounter');
const instruments = ['kick', 'snare', 'hihat', 'rimshot', 'bass', 'organ', 'guitar', 'horn'];
const instrumentLabels = {
  kick: 'KICK', snare: 'SNARE', hihat: 'HAT', rimshot: 'RIM',
  bass: 'BASS', organ: 'ORGAN', guitar: 'GTR', horn: 'HORN'
};

function buildSequencer() {
  seqGrid.innerHTML = '';
  const pat = engine.patterns[engine.pattern];
  
  instruments.forEach(inst => {
    // Label
    const label = document.createElement('div');
    label.className = 'seq-row-label';
    label.textContent = instrumentLabels[inst];
    seqGrid.appendChild(label);
    
    // Steps
    for (let i = 0; i < 16; i++) {
      const step = document.createElement('div');
      step.className = 'seq-step';
      if (pat[inst][i]) step.classList.add('active');
      if (i % 4 === 0) step.dataset.beat = '0';
      step.dataset.instrument = inst;
      step.dataset.step = i;
      
      step.addEventListener('click', async () => {
        await initApp();
        engine.toggleStep(inst, i);
        step.classList.toggle('active');
      });
      
      seqGrid.appendChild(step);
    }
  });
}

function updateSequencerStep(step) {
  // Clear all current markers
  document.querySelectorAll('.seq-step.current').forEach(el => el.classList.remove('current'));
  
  if (step >= 0) {
    // Highlight current step
    document.querySelectorAll(`.seq-step[data-step="${step}"]`).forEach(el => {
      el.classList.add('current');
    });
    stepCounter.textContent = `Step ${step + 1}/16`;
  } else {
    stepCounter.textContent = '';
  }
}

// Hook up step callback
engine.onStep = (step) => {
  updateSequencerStep(step);
};

// === ECHO CHAMBER VISUALIZATION ===
const echoCanvas = document.getElementById('echoCanvas');
const echoCtx = echoCanvas.getContext('2d');

function resizeCanvas() {
  const rect = echoCanvas.parentElement.getBoundingClientRect();
  echoCanvas.width = rect.width * window.devicePixelRatio;
  echoCanvas.height = rect.height * window.devicePixelRatio;
  echoCtx.scale(window.devicePixelRatio, window.devicePixelRatio);
}

window.addEventListener('resize', resizeCanvas);

function drawEchoChamber() {
  const w = echoCanvas.width / window.devicePixelRatio;
  const h = echoCanvas.height / window.devicePixelRatio;
  
  // Dark background with slight fade
  echoCtx.fillStyle = 'rgba(10, 10, 11, 0.15)';
  echoCtx.fillRect(0, 0, w, h);
  
  if (!isInitialized || !engine.isPlaying) return;
  
  const data = engine.getAnalyserData();
  const bufLen = data.length;
  
  // Draw frequency bars as echo ripples
  const barWidth = w / bufLen;
  
  for (let i = 0; i < bufLen; i++) {
    const val = data[i] / 255;
    const barH = val * h * 0.8;
    const x = i * barWidth;
    
    // Teal echo waves
    const alpha = val * 0.6;
    echoCtx.fillStyle = `rgba(26, 156, 143, ${alpha})`;
    echoCtx.fillRect(x, (h - barH) / 2, barWidth - 1, barH);
    
    // Amber highlights on peaks
    if (val > 0.5) {
      echoCtx.fillStyle = `rgba(226, 168, 50, ${(val - 0.5) * 0.8})`;
      echoCtx.fillRect(x, (h - barH) / 2, barWidth - 1, 2);
      echoCtx.fillRect(x, (h + barH) / 2 - 2, barWidth - 1, 2);
    }
  }
  
  // Center line
  echoCtx.strokeStyle = 'rgba(226, 168, 50, 0.08)';
  echoCtx.lineWidth = 1;
  echoCtx.beginPath();
  echoCtx.moveTo(0, h / 2);
  echoCtx.lineTo(w, h / 2);
  echoCtx.stroke();
  
  // Draw waveform overlay
  echoCtx.strokeStyle = 'rgba(226, 168, 50, 0.3)';
  echoCtx.lineWidth = 1.5;
  echoCtx.beginPath();
  
  for (let i = 0; i < bufLen; i++) {
    const val = data[i] / 255;
    const x = (i / bufLen) * w;
    const y = h / 2 + (val - 0.5) * h * 0.6;
    
    if (i === 0) echoCtx.moveTo(x, y);
    else echoCtx.lineTo(x, y);
  }
  echoCtx.stroke();
}

// === VU METERS ===
function updateVUMeters() {
  engine.decayVU();
  
  for (const [name, ch] of Object.entries(engine.channels)) {
    const el = document.getElementById('vu' + name.charAt(0).toUpperCase() + name.slice(1));
    if (el) {
      const level = ch.vuLevel * (ch.muted ? 0 : ch.volume);
      el.style.height = (level * 100) + '%';
    }
  }
}

// === EFFECT LEDs ===
function updateEffectLEDs() {
  const delayLed = document.getElementById('delayLed');
  const reverbLed = document.getElementById('reverbLed');
  const filterLed = document.getElementById('filterLed');
  
  // Check if any channel has sends active
  let delayActive = false;
  let reverbActive = false;
  
  for (const ch of Object.values(engine.channels)) {
    if (ch.delaySend > 0.05) delayActive = true;
    if (ch.reverbSend > 0.05) reverbActive = true;
  }
  
  delayLed.classList.toggle('active', delayActive);
  reverbLed.classList.toggle('active', reverbActive);
  filterLed.classList.toggle('active', engine.hpfParams.freq > 50);
}

// === ANIMATION LOOP ===
function startVisuals() {
  resizeCanvas();
  
  function loop() {
    drawEchoChamber();
    updateVUMeters();
    updateEffectLEDs();
    animFrame = requestAnimationFrame(loop);
  }
  loop();
}

// === KEYBOARD SHORTCUTS ===
document.addEventListener('keydown', async (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    await initApp();
    if (engine.isPlaying) {
      engine.stop();
      btnPlay.classList.remove('active');
      statusDot.classList.remove('playing');
    } else {
      engine.start();
      btnPlay.classList.add('active');
      statusDot.classList.add('playing');
    }
  }
});

// Build initial sequencer
buildSequencer();

// === URL PARAMETER HANDLING ===
// Handle pattern shortcuts from PWA manifest
const urlParams = new URLSearchParams(window.location.search);
const patternParam = urlParams.get('pattern');
if (patternParam && ['one-drop', 'steppers', 'rockers'].includes(patternParam)) {
  engine.setPattern(patternParam);
  document.querySelectorAll('.btn-pattern').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.pattern === patternParam);
  });
  buildSequencer();
}

// === PWA INSTALL PROMPT ===
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  // Prevent the mini-infobar from appearing on mobile
  e.preventDefault();
  // Stash the event so it can be triggered later
  deferredPrompt = e;
  console.log('[PWA] Install prompt available');
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  console.log('[PWA] App installed');
});
