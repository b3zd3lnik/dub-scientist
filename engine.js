// ============================================
// DUB SCIENTIST — Audio Engine
// Web Audio API synthesized dub reggae engine
// ============================================

class DubEngine {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.bpm = 140;
    this.currentStep = 0;
    this.stepInterval = null;
    this.pattern = 'one-drop';
    
    // Channel volumes & mutes
    this.channels = {
      kick:    { volume: 0.8,  muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      snare:   { volume: 0.75, muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      hihat:   { volume: 0.6,  muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      rimshot: { volume: 0.55, muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      bass:    { volume: 0.85, muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      organ:   { volume: 0.5,  muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      guitar:  { volume: 0.55, muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
      horn:    { volume: 0.45, muted: false, delaySend: 0, reverbSend: 0, vuLevel: 0 },
    };
    
    // Effect params
    this.delayParams = { time: 0.375, feedback: 0.45, filter: 1000, wet: 0.5 };
    this.reverbParams = { decay: 2.5, damping: 3000, wet: 0.4 };
    this.hpfParams = { freq: 20, resonance: 0.5 };
    
    // Patterns: 16 steps, each array index = step number
    this.patterns = this._createPatterns();
    
    // Bass note sequences
    this.bassNotes = {
      'one-drop':  [55, 55, 0, 55, 0, 55, 55, 0, 55, 55, 0, 55, 0, 55, 55, 0],
      'steppers':  [55, 0, 55, 55, 0, 55, 0, 55, 55, 0, 55, 55, 0, 55, 0, 55],
      'rockers':   [55, 55, 0, 0, 55, 0, 55, 55, 55, 55, 0, 0, 55, 0, 55, 0],
    };
    
    // Analyser data
    this.analyserData = new Uint8Array(128);
  }
  
  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    
    // Master output
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.8;
    
    // Master compressor
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.15;
    
    // High-pass filter on master
    this.masterHPF = this.ctx.createBiquadFilter();
    this.masterHPF.type = 'highpass';
    this.masterHPF.frequency.value = 20;
    this.masterHPF.Q.value = 0.5;
    
    // Analyser
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.7;
    
    // === DELAY EFFECT ===
    this.delayNode = this.ctx.createDelay(2.0);
    this.delayNode.delayTime.value = this.delayParams.time;
    
    this.delayFeedback = this.ctx.createGain();
    this.delayFeedback.gain.value = this.delayParams.feedback;
    
    this.delayFilter = this.ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = this.delayParams.filter;
    this.delayFilter.Q.value = 0.5;
    
    // High-pass in delay feedback to cut mud (like analog tape)
    this.delayHPF = this.ctx.createBiquadFilter();
    this.delayHPF.type = 'highpass';
    this.delayHPF.frequency.value = 300;
    this.delayHPF.Q.value = 0.3;
    
    this.delayWet = this.ctx.createGain();
    this.delayWet.gain.value = this.delayParams.wet;
    
    this.delaySend = this.ctx.createGain();
    this.delaySend.gain.value = 1.0;
    
    // Delay routing: send -> delay -> filter -> HPF -> feedback -> delay
    this.delaySend.connect(this.delayNode);
    this.delayNode.connect(this.delayFilter);
    this.delayFilter.connect(this.delayHPF);
    this.delayHPF.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode); // feedback loop
    this.delayHPF.connect(this.delayWet);
    this.delayWet.connect(this.masterGain);
    
    // === REVERB EFFECT (convolution) ===
    this.reverbConvolver = this.ctx.createConvolver();
    this.reverbConvolver.buffer = this._createReverbIR(this.reverbParams.decay, this.reverbParams.damping);
    
    this.reverbWet = this.ctx.createGain();
    this.reverbWet.gain.value = this.reverbParams.wet;
    
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 1.0;
    
    // Reverb routing
    this.reverbSend.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbWet);
    this.reverbWet.connect(this.masterGain);
    
    // === Per-channel gain nodes + send gains ===
    this.channelNodes = {};
    for (const name of Object.keys(this.channels)) {
      const gain = this.ctx.createGain();
      gain.gain.value = this.channels[name].volume;
      
      const dlySend = this.ctx.createGain();
      dlySend.gain.value = 0;
      
      const rvbSend = this.ctx.createGain();
      rvbSend.gain.value = 0;
      
      gain.connect(this.masterGain); // dry
      gain.connect(dlySend);
      gain.connect(rvbSend);
      dlySend.connect(this.delaySend);
      rvbSend.connect(this.reverbSend);
      
      this.channelNodes[name] = { gain, dlySend, rvbSend };
    }
    
    // Master chain
    this.masterGain.connect(this.masterHPF);
    this.masterHPF.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }
  
  _createReverbIR(decay, damping) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * decay;
    const buffer = this.ctx.createBuffer(2, length, sampleRate);
    
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        // Exponential decay with some randomness for spring character
        let sample = (Math.random() * 2 - 1) * Math.exp(-3.0 * t / decay);
        // Add some spring-like resonance peaks
        sample += Math.sin(2 * Math.PI * 120 * t) * 0.02 * Math.exp(-6 * t / decay);
        sample += Math.sin(2 * Math.PI * 340 * t) * 0.015 * Math.exp(-8 * t / decay);
        // Low-pass character — reduce high freq content over time
        const dampFactor = Math.exp(-t * (sampleRate / damping) * 0.001);
        data[i] = sample * dampFactor;
      }
    }
    return buffer;
  }
  
  _createPatterns() {
    // Each instrument has a 16-step pattern (true/false)
    // Classic reggae patterns
    return {
      'one-drop': {
        kick:    [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0],
        snare:   [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0],
        hihat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        rimshot: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        bass:    [1,0,0,1, 0,0,1,0, 1,0,0,1, 0,0,1,0],
        organ:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        guitar:  [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        horn:    [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,1],
      },
      'steppers': {
        kick:    [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
        snare:   [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hihat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
        rimshot: [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,1,0],
        bass:    [1,0,0,1, 0,1,0,0, 1,0,0,1, 0,1,0,0],
        organ:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        guitar:  [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        horn:    [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
      },
      'rockers': {
        kick:    [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0],
        snare:   [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
        hihat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
        rimshot: [0,0,0,1, 0,0,0,0, 0,0,0,1, 0,0,0,0],
        bass:    [1,1,0,0, 1,0,1,1, 1,1,0,0, 1,0,1,0],
        organ:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        guitar:  [0,1,0,0, 0,1,0,0, 0,1,0,0, 0,1,0,0],
        horn:    [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0],
      }
    };
  }
  
  // === SOUND SYNTHESIS ===
  
  playKick(time) {
    if (this.channels.kick.muted) return;
    const ch = this.channelNodes.kick;
    
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.12);
    
    gain.gain.setValueAtTime(1.0, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
    
    osc.connect(gain);
    gain.connect(ch.gain);
    
    osc.start(time);
    osc.stop(time + 0.4);
    
    this.channels.kick.vuLevel = 0.9;
  }
  
  playSnare(time) {
    if (this.channels.snare.muted) return;
    const ch = this.channelNodes.snare;
    
    // Body
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(200, time);
    osc.frequency.exponentialRampToValueAtTime(120, time + 0.08);
    oscGain.gain.setValueAtTime(0.6, time);
    oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    osc.connect(oscGain);
    oscGain.connect(ch.gain);
    osc.start(time);
    osc.stop(time + 0.2);
    
    // Noise
    const bufferSize = this.ctx.sampleRate * 0.2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 3000;
    
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.5, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(ch.gain);
    noise.start(time);
    noise.stop(time + 0.2);
    
    this.channels.snare.vuLevel = 0.85;
  }
  
  playHihat(time) {
    if (this.channels.hihat.muted) return;
    const ch = this.channelNodes.hihat;
    
    const bufferSize = this.ctx.sampleRate * 0.08;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1);
    }
    
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
    
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ch.gain);
    source.start(time);
    source.stop(time + 0.08);
    
    this.channels.hihat.vuLevel = 0.5;
  }
  
  playRimshot(time) {
    if (this.channels.rimshot.muted) return;
    const ch = this.channelNodes.rimshot;
    
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, time);
    osc.frequency.exponentialRampToValueAtTime(400, time + 0.02);
    
    gain.gain.setValueAtTime(0.6, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
    
    osc.connect(gain);
    gain.connect(ch.gain);
    osc.start(time);
    osc.stop(time + 0.06);
    
    this.channels.rimshot.vuLevel = 0.6;
  }
  
  playBass(time, step) {
    if (this.channels.bass.muted) return;
    const ch = this.channelNodes.bass;
    const notes = this.bassNotes[this.pattern];
    const freq = notes[step];
    if (!freq) return;
    
    // Deep sub bass with slight detuning for warmth
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 1.002, time); // slight detune
    
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, time);
    filter.frequency.exponentialRampToValueAtTime(150, time + 0.15);
    filter.Q.value = 2;
    
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.setValueAtTime(0.7, time + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
    
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ch.gain);
    
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.3);
    osc2.stop(time + 0.3);
    
    this.channels.bass.vuLevel = 0.95;
  }
  
  playOrgan(time) {
    if (this.channels.organ.muted) return;
    const ch = this.channelNodes.organ;
    
    // Organ bubble — characteristic reggae off-beat organ stab
    const chords = [
      [262, 330, 392],   // C major
    ];
    const chord = chords[0];
    
    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.15, time);
    masterGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    
    chord.forEach(freq => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.33;
      
      osc.connect(oscGain);
      oscGain.connect(masterGain);
      osc.start(time);
      osc.stop(time + 0.1);
    });
    
    masterGain.connect(ch.gain);
    this.channels.organ.vuLevel = 0.45;
  }
  
  playGuitar(time) {
    if (this.channels.guitar.muted) return;
    const ch = this.channelNodes.guitar;
    
    // Guitar chop — short, muted chord stab
    const freqs = [330, 415, 494]; // E minor-ish
    
    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.2, time);
    masterGain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1200;
    filter.Q.value = 1.5;
    
    freqs.forEach(freq => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.2;
      
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(time);
      osc.stop(time + 0.08);
    });
    
    filter.connect(masterGain);
    masterGain.connect(ch.gain);
    this.channels.guitar.vuLevel = 0.5;
  }
  
  playHorn(time) {
    if (this.channels.horn.muted) return;
    const ch = this.channelNodes.horn;
    
    // Brass stab
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(440, time);
    
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, time);
    filter.frequency.exponentialRampToValueAtTime(600, time + 0.3);
    filter.Q.value = 3;
    
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.35, time + 0.03);
    gain.gain.setValueAtTime(0.35, time + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
    
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ch.gain);
    osc.start(time);
    osc.stop(time + 0.4);
    
    this.channels.horn.vuLevel = 0.7;
  }
  
  // === STEP SEQUENCER ===
  
  triggerStep(step) {
    const t = this.ctx.currentTime;
    const pat = this.patterns[this.pattern];
    
    if (pat.kick[step])    this.playKick(t);
    if (pat.snare[step])   this.playSnare(t);
    if (pat.hihat[step])   this.playHihat(t);
    if (pat.rimshot[step]) this.playRimshot(t);
    if (pat.bass[step])    this.playBass(t, step);
    if (pat.organ[step])   this.playOrgan(t);
    if (pat.guitar[step])  this.playGuitar(t);
    if (pat.horn[step])    this.playHorn(t);
  }
  
  start() {
    if (this.isPlaying) return;
    if (!this.ctx) return;
    
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    
    this.isPlaying = true;
    this.currentStep = 0;
    
    const stepTime = () => (60 / this.bpm) / 4 * 1000; // 16th notes
    
    const tick = () => {
      if (!this.isPlaying) return;
      
      this.triggerStep(this.currentStep);
      
      if (this.onStep) this.onStep(this.currentStep);
      
      this.currentStep = (this.currentStep + 1) % 16;
      
      this.stepTimeout = setTimeout(tick, stepTime());
    };
    
    tick();
  }
  
  stop() {
    this.isPlaying = false;
    if (this.stepTimeout) {
      clearTimeout(this.stepTimeout);
    }
    this.currentStep = 0;
    
    // Reset VU levels
    for (const ch of Object.values(this.channels)) {
      ch.vuLevel = 0;
    }
  }
  
  setBPM(bpm) {
    this.bpm = Math.max(60, Math.min(180, bpm));
  }
  
  setPattern(name) {
    if (this.patterns[name]) {
      this.pattern = name;
    }
  }
  
  toggleStep(instrument, step) {
    if (this.patterns[this.pattern][instrument]) {
      this.patterns[this.pattern][instrument][step] = 
        this.patterns[this.pattern][instrument][step] ? 0 : 1;
    }
  }
  
  setChannelVolume(name, value) {
    if (this.channels[name] && this.channelNodes[name]) {
      this.channels[name].volume = value;
      this.channelNodes[name].gain.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setChannelMute(name, muted) {
    if (this.channels[name]) {
      this.channels[name].muted = muted;
    }
  }
  
  setDelaySend(channel, value) {
    if (this.channels[channel] && this.channelNodes[channel]) {
      this.channels[channel].delaySend = value;
      this.channelNodes[channel].dlySend.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setReverbSend(channel, value) {
    if (this.channels[channel] && this.channelNodes[channel]) {
      this.channels[channel].reverbSend = value;
      this.channelNodes[channel].rvbSend.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setDelayTime(value) {
    this.delayParams.time = value;
    if (this.delayNode) {
      this.delayNode.delayTime.setTargetAtTime(value, this.ctx.currentTime, 0.05);
    }
  }
  
  setDelayFeedback(value) {
    this.delayParams.feedback = Math.min(value, 0.92); // safety limit
    if (this.delayFeedback) {
      this.delayFeedback.gain.setTargetAtTime(this.delayParams.feedback, this.ctx.currentTime, 0.02);
    }
  }
  
  setDelayFilter(value) {
    this.delayParams.filter = value;
    if (this.delayFilter) {
      this.delayFilter.frequency.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setDelayWet(value) {
    this.delayParams.wet = value;
    if (this.delayWet) {
      this.delayWet.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setReverbDecay(value) {
    this.reverbParams.decay = value;
    if (this.reverbConvolver && this.ctx) {
      this.reverbConvolver.buffer = this._createReverbIR(value, this.reverbParams.damping);
    }
  }
  
  setReverbDamping(value) {
    this.reverbParams.damping = value;
    if (this.reverbConvolver && this.ctx) {
      this.reverbConvolver.buffer = this._createReverbIR(this.reverbParams.decay, value);
    }
  }
  
  setReverbWet(value) {
    this.reverbParams.wet = value;
    if (this.reverbWet) {
      this.reverbWet.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setHPFFreq(value) {
    this.hpfParams.freq = value;
    if (this.masterHPF) {
      this.masterHPF.frequency.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }
  
  setHPFResonance(value) {
    this.hpfParams.resonance = value;
    if (this.masterHPF) {
      this.masterHPF.Q.setTargetAtTime(value * 20, this.ctx.currentTime, 0.02);
    }
  }
  
  getAnalyserData() {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.analyserData);
    }
    return this.analyserData;
  }
  
  decayVU() {
    for (const ch of Object.values(this.channels)) {
      ch.vuLevel *= 0.88;
      if (ch.vuLevel < 0.01) ch.vuLevel = 0;
    }
  }
}
