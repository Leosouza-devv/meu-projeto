import React, { createContext, useContext, useReducer, useCallback, useMemo, useRef, useEffect, memo, useState } from "react";
import { Play, Square, Thermometer, Waves, Volume2, Info, Calculator } from "lucide-react";
import "./App.css";

// ====== CONSTANTS & PHYSICS ======
const PHYSICS = {
  SPEED_OF_SOUND_BASE: 331.3,
  TEMPERATURE_COEFFICIENT: 0.606,
  DEFAULT_TEMPERATURE: 20,
  DEFAULT_LENGTH: 0.5,
  DEFAULT_VOLUME: 0.08,
  MAX_HARMONICS: 6,
  MAX_FREQUENCY: 2000,
};

const TUBE_MODES = {
  "aberto-aberto": {
    label: "Aberto – Aberto",
    description: "duas extremidades abertas",
    k: (n, L) => (n * Math.PI) / L,
    f: (n, v, L) => (n * v) / (2 * L),
    harmonicsLabel: (n) => `${n}º harmônico`,
    waveFunction: (k, x) => Math.cos(k * x),
    nodePositions: (n, L) => {
      const nodes = [];
      for (let m = 0; m < n; m++) {
        const nodePos = L * (1 + 2*m) / (2*n);
        if (nodePos > 0 && nodePos < L) {
          nodes.push(nodePos);
        }
      }
      return nodes;
    },
    antinodePositions: (n, L) => {
      const antinodes = [0, L];
      for (let m = 1; m <= n-1; m++) {
        antinodes.push(m * L / n);
      }
      return antinodes.sort((a, b) => a - b);
    }
  },
  "aberto-fechado": {
    label: "Aberto – Fechado",
    description: "Uma extremidade aberta e outra fechada",
    k: (n, L) => ((2 * n - 1) * Math.PI) / (2 * L),
    f: (n, v, L) => ((2 * n - 1) * v) / (4 * L),
    harmonicsLabel: (n) => `${2 * n - 1}º harmônico`,
    waveFunction: (k, x) => Math.cos(k * x),
    nodePositions: (n, L) => {
      const nodes = [L];
      for (let m = 1; m < n; m++) {
        const pos = (2*m - 1) * L / (2*n - 1);
        if (pos > 0 && pos < L) nodes.push(pos);
      }
      return nodes.sort((a, b) => a - b);
    },
    antinodePositions: (n, L) => {
      const antinodes = [0];
      for (let m = 1; m < n; m++) {
        const pos = m * 2*L / (2*n - 1);
        if (pos > 0 && pos < L) antinodes.push(pos);
      }
      return antinodes.sort((a, b) => a - b);
    }
  },
  "fechado-fechado": {
    label: "Fechado – Fechado",
    description: "duas extremidades fechadas",
    k: (n, L) => (n * Math.PI) / L,
    f: (n, v, L) => (n * v) / (2 * L),
    harmonicsLabel: (n) => `${n}º harmônico`,
    waveFunction: (k, x) => Math.sin(k * x),
    nodePositions: (n, L) => {
      const nodes = [0, L];
      for (let m = 1; m < n; m++) {
        nodes.push(m * L / n);
      }
      return nodes.sort((a, b) => a - b);
    },
    antinodePositions: (n, L) => {
      const antinodes = [];
      for (let m = 1; m <= n; m++) {
        antinodes.push((2*m - 1) * L / (2*n));
      }
      return antinodes;
    }
  },
};

// ====== UTILS ======
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const calculateSpeedOfSound = (temperature) => 
  PHYSICS.SPEED_OF_SOUND_BASE + PHYSICS.TEMPERATURE_COEFFICIENT * temperature;

const formatFrequency = (freq) => {
  if (freq >= 1000) {
    return `${(freq / 1000).toFixed(2)} kHz`;
  }
  return `${freq.toFixed(1)} Hz`;
};

// ====== STATE MANAGEMENT ======
const initialState = {
  tubeType: "aberto-fechado",
  length: PHYSICS.DEFAULT_LENGTH,
  temperature: PHYSICS.DEFAULT_TEMPERATURE,
  customV: 343,
  useCustomV: false,
  modeIndex: 1,
  maxModes: 6,
  volume: PHYSICS.DEFAULT_VOLUME,
  isPlaying: false,
  showFormulas: false,
  animationSpeed: 1.0,
};

const simulatorReducer = (state, action) => {
  switch (action.type) {
    case 'SET_TUBE_TYPE':
      return { ...state, tubeType: action.payload, modeIndex: 1 };
    case 'SET_LENGTH':
      return { ...state, length: clamp(action.payload, 0.05, 5) };
    case 'SET_TEMPERATURE':
      return { ...state, temperature: clamp(action.payload, -10, 50) };
    case 'SET_CUSTOM_V':
      return { ...state, customV: clamp(action.payload, 100, 1000) };
    case 'TOGGLE_CUSTOM_V':
      return { ...state, useCustomV: !state.useCustomV };
    case 'SET_MODE_INDEX':
      return { ...state, modeIndex: Math.round(clamp(action.payload, 1, state.maxModes)) };
    case 'SET_MAX_MODES':
      const newMax = Math.round(clamp(action.payload, 3, 15));
      return { 
        ...state, 
        maxModes: newMax,
        modeIndex: Math.min(state.modeIndex, newMax)
      };
    case 'SET_VOLUME':
      return { ...state, volume: clamp(action.payload, 0, 0.3) };
    case 'TOGGLE_PLAY':
      return { ...state, isPlaying: !state.isPlaying };
    case 'STOP_PLAY':
      return { ...state, isPlaying: false };
    case 'TOGGLE_FORMULAS':
      return { ...state, showFormulas: !state.showFormulas };
    case 'SET_ANIMATION_SPEED':
      return { ...state, animationSpeed: clamp(action.payload, 0.1, 3.0) };
    default:
      return state;
  }
};

const SimulatorContext = createContext();

const SimulatorProvider = ({ children }) => {
  const [state, dispatch] = useReducer(simulatorReducer, initialState);
  
  const speedOfSound = useMemo(() => {
    return state.useCustomV && state.customV > 0 
      ? state.customV 
      : calculateSpeedOfSound(state.temperature);
  }, [state.temperature, state.useCustomV, state.customV]);

  const fundamentals = useMemo(() => {
    const tubeDef = TUBE_MODES[state.tubeType];
    return Array.from({ length: state.maxModes }, (_, i) => {
      const n = i + 1;
      const frequency = tubeDef.f(n, speedOfSound, state.length);
      return { 
        n, 
        f: frequency,
        isAudible: frequency >= 20 && frequency <= 20000,
        wavelength: speedOfSound / frequency
      };
    }).filter(mode => mode.f <= PHYSICS.MAX_FREQUENCY);
  }, [state.tubeType, speedOfSound, state.length, state.maxModes]);

  const currentFrequency = useMemo(() => {
    const tubeDef = TUBE_MODES[state.tubeType];
    return tubeDef.f(state.modeIndex, speedOfSound, state.length);
  }, [state.tubeType, state.modeIndex, speedOfSound, state.length]);

  const value = {
    state,
    dispatch,
    speedOfSound,
    fundamentals,
    currentFrequency,
  };

  return (
    <SimulatorContext.Provider value={value}>
      {children}
    </SimulatorContext.Provider>
  );
};

const useSimulator = () => {
  const context = useContext(SimulatorContext);
  if (!context) {
    throw new Error('useSimulator must be used within a SimulatorProvider');
  }
  return context;
};

// ====== HOOKS ======
const useAudio = () => {
  const ctxRef = useRef(null);
  const masterGainRef = useRef(null);
  const oscRef = useRef(null);
  const partialsRef = useRef([]);

  const ensureContext = useCallback(async () => {
    if (!ctxRef.current) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      
      const master = ctx.createGain();
      master.gain.value = PHYSICS.DEFAULT_VOLUME;
      master.connect(ctx.destination);
      
      ctxRef.current = ctx;
      masterGainRef.current = master;
    }
  }, []);

  const stop = useCallback(() => {
    partialsRef.current.forEach((o) => {
      try { 
        o.stop(ctxRef.current?.currentTime || 0); 
        o.disconnect(); 
      } catch {}
    });
    partialsRef.current = [];
    
    if (oscRef.current) {
      try { 
        oscRef.current.stop(ctxRef.current?.currentTime || 0); 
        oscRef.current.disconnect(); 
      } catch {}
      oscRef.current = null;
    }
  }, []);

  const playMode = useCallback(async ({ frequency, addHarmonics = true, oddOnly = false }) => {
    await ensureContext();
    stop();

    const ctx = ctxRef.current;
    const currentTime = ctx.currentTime;

    const baseGain = ctx.createGain();
    const osc = ctx.createOscillator();
    
    baseGain.gain.setValueAtTime(0, currentTime);
    baseGain.gain.linearRampToValueAtTime(0.15, currentTime + 0.05);
    baseGain.connect(masterGainRef.current);

    osc.type = "sine";
    osc.frequency.value = frequency;
    osc.connect(baseGain);
    osc.start(currentTime);
    oscRef.current = osc;

    if (addHarmonics) {
      const maxHarmonics = Math.min(PHYSICS.MAX_HARMONICS, Math.floor(PHYSICS.MAX_FREQUENCY / frequency));
      
      for (let h = 2; h <= maxHarmonics; h++) {
        if (oddOnly && h % 2 === 0) continue;
        
        const harmonicFreq = frequency * h;
        if (harmonicFreq > PHYSICS.MAX_FREQUENCY) break;
        
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        
        o.type = "sine";
        o.frequency.value = harmonicFreq;
        
        const amplitude = 0.08 / (h * h);
        g.gain.setValueAtTime(0, currentTime);
        g.gain.linearRampToValueAtTime(amplitude, currentTime + 0.05);
        
        o.connect(g);
        g.connect(masterGainRef.current);
        o.start(currentTime);
        partialsRef.current.push(o);
      }
    }
  }, [ensureContext, stop]);

  const setMasterVolume = useCallback(async (v) => {
    await ensureContext();
    const currentTime = ctxRef.current.currentTime;
    masterGainRef.current.gain.linearRampToValueAtTime(v, currentTime + 0.1);
  }, [ensureContext]);

  return { playMode, stop, setMasterVolume };
};

// ====== COMPONENTS ======
const RetroMelody = memo(() => {
  const { state } = useSimulator();
  const audio = useAudio();
  const [isPlayingMelody, setIsPlayingMelody] = useState(false);
  const [currentNoteIndex, setCurrentNoteIndex] = useState(null);

  // Melodia baseada em escalas musicais clássicas
  const melody = [
    // Seção 1 - Tema principal saltitante e alegre
    { name: "Mi", frequency: 659.25, duration: 400, color: "melody-red" },
    { name: "Mi", frequency: 659.25, duration: 400, color: "melody-red" },
    { name: "—", frequency: 0, duration: 200, color: "melody-gray" },
    { name: "Mi", frequency: 659.25, duration: 400, color: "melody-red" },
    { name: "—", frequency: 0, duration: 200, color: "melody-gray" },
    { name: "Dó", frequency: 523.25, duration: 400, color: "melody-blue" },
    { name: "Mi", frequency: 659.25, duration: 600, color: "melody-red" },
    
    // Seção 2 - Desenvolvimento melódico
    { name: "Sol", frequency: 783.99, duration: 600, color: "melody-green" },
    { name: "—", frequency: 0, duration: 600, color: "melody-gray" },
    { name: "Sol₃", frequency: 392.00, duration: 600, color: "melody-green-light" },
    { name: "—", frequency: 0, duration: 600, color: "melody-gray" },
    
    // Seção 3 - Sequência descendente característica
    { name: "Dó", frequency: 523.25, duration: 500, color: "melody-blue" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    { name: "Sol₃", frequency: 392.00, duration: 400, color: "melody-green-light" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    { name: "Mi₃", frequency: 329.63, duration: 500, color: "melody-yellow" },
    
    // Seção 4 - Padrão de saltos alegres
    { name: "Lá₃", frequency: 440.00, duration: 400, color: "melody-purple" },
    { name: "Si₃", frequency: 493.88, duration: 400, color: "melody-indigo" },
    { name: "Si♭₃", frequency: 466.16, duration: 300, color: "melody-indigo-light" },
    { name: "Lá₃", frequency: 440.00, duration: 500, color: "melody-purple" },
    
    // Seção 5 - Clímax melódico ascendente
    { name: "Sol₃", frequency: 392.00, duration: 400, color: "melody-green-light" },
    { name: "Mi", frequency: 659.25, duration: 400, color: "melody-red" },
    { name: "Sol", frequency: 783.99, duration: 400, color: "melody-green" },
    { name: "Lá", frequency: 880.00, duration: 500, color: "melody-purple-dark" },
    { name: "Fá", frequency: 698.46, duration: 400, color: "melody-orange" },
    { name: "Sol", frequency: 783.99, duration: 500, color: "melody-green" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    
    // Seção 6 - Variação do tema principal
    { name: "Mi", frequency: 659.25, duration: 500, color: "melody-red" },
    { name: "Dó", frequency: 523.25, duration: 400, color: "melody-blue" },
    { name: "Ré", frequency: 587.33, duration: 400, color: "melody-orange-light" },
    { name: "Si₃", frequency: 493.88, duration: 500, color: "melody-indigo" },
    { name: "—", frequency: 0, duration: 400, color: "melody-gray" },
    
      // Seção 3 - Sequência descendente característica
    { name: "Dó", frequency: 523.25, duration: 500, color: "melody-blue" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    { name: "Sol₃", frequency: 392.00, duration: 400, color: "melody-green-light" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    { name: "Mi₃", frequency: 329.63, duration: 500, color: "melody-yellow" },
    
    // Seção 4 - Padrão de saltos alegres
    { name: "Lá₃", frequency: 440.00, duration: 400, color: "melody-purple" },
    { name: "Si₃", frequency: 493.88, duration: 400, color: "melody-indigo" },
    { name: "Si♭₃", frequency: 466.16, duration: 300, color: "melody-indigo-light" },
    { name: "Lá₃", frequency: 440.00, duration: 500, color: "melody-purple" },
    
    // Seção 5 - Clímax melódico ascendente
    { name: "Sol₃", frequency: 392.00, duration: 400, color: "melody-green-light" },
    { name: "Mi", frequency: 659.25, duration: 400, color: "melody-red" },
    { name: "Sol", frequency: 783.99, duration: 400, color: "melody-green" },
    { name: "Lá", frequency: 880.00, duration: 500, color: "melody-purple-dark" },
    { name: "Fá", frequency: 698.46, duration: 400, color: "melody-orange" },
    { name: "Sol", frequency: 783.99, duration: 500, color: "melody-green" },
    { name: "—", frequency: 0, duration: 300, color: "melody-gray" },
    
    // Seção 6 - Variação do tema principal
    { name: "Mi", frequency: 659.25, duration: 500, color: "melody-red" },
    { name: "Dó", frequency: 523.25, duration: 400, color: "melody-blue" },
    { name: "Ré", frequency: 587.33, duration: 400, color: "melody-orange-light" },
    { name: "Si₃", frequency: 493.88, duration: 500, color: "melody-indigo" },
  

    // Seção 7 - Final triunfante e energético
    { name: "Sol", frequency: 783.99, duration: 400, color: "melody-green" },
    { name: "Fá#", frequency: 739.99, duration: 400, color: "melody-teal" },
    { name: "Fá", frequency: 698.46, duration: 400, color: "melody-orange" },
    { name: "Ré#", frequency: 622.25, duration: 500, color: "melody-amber" },
    { name: "Mi", frequency: 659.25, duration: 800, color: "melody-red" },
    { name: "—", frequency: 0, duration: 200, color: "melody-gray" },
    { name: "Dó", frequency: 523.25, duration: 1000, color: "melody-blue-dark" }
  ];

  const playMelody = useCallback(async () => {
    if (isPlayingMelody) return;
    
    setIsPlayingMelody(true);
    
    for (let i = 0; i < melody.length; i++) {
      setCurrentNoteIndex(i);
      
      if (melody[i].frequency > 0) {
        await audio.playMode({ 
          frequency: melody[i].frequency, 
          addHarmonics: false 
        });
        await new Promise(resolve => setTimeout(resolve, melody[i].duration));
        audio.stop();
      } else {
        // Pausa
        await new Promise(resolve => setTimeout(resolve, melody[i].duration));
      }
      
      await new Promise(resolve => setTimeout(resolve, 50)); // pequena pausa entre notas
    }
    
    setCurrentNoteIndex(null);
    setIsPlayingMelody(false);
  }, [audio, isPlayingMelody, melody]);

  const stopMelody = useCallback(() => {
    audio.stop();
    setCurrentNoteIndex(null);
    setIsPlayingMelody(false);
  }, [audio]);

  return (
    <div className="card">
      <div className="card-header">
        <div style={{ width: '1.25rem', height: '1.25rem', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🎮</div>
        <h3>Melodia de Escalas Clássicas</h3>
      </div>
      
      <div className="melody-grid">
        {melody.map((note, index) => (
          <div
            key={`melody-${index}`}
            className={`melody-note ${note.color} ${
              currentNoteIndex === index ? "active" : ""
            }`}
          >
            {note.name}
            {note.frequency > 0 && (
              <div className="melody-note-frequency">
                {note.frequency.toFixed(0)}Hz
              </div>
            )}
          </div>
        ))}
      </div>
      
      <div className="controls-section">
        <button
          onClick={playMelody}
          disabled={isPlayingMelody || state.isPlaying}
          className="btn btn-amber"
        >
          <Play size={16} />
          {isPlayingMelody ? "Tocando..." : "Tocar Escalas"}
        </button>
        
        {isPlayingMelody && (
          <button
            onClick={stopMelody}
            className="btn btn-danger"
          >
            <Square size={16} />
            Parar
          </button>
        )}
      </div>
      
      <div className="melody-info">
        🎼 Melodia educativa baseada em escalas musicais clássicas!
        <br/>Duração total: ~{(melody.reduce((sum, note) => sum + note.duration, 0) / 1000).toFixed(1)} segundos
        <br/>Explore: Escala Dó Maior → Arpejos → Fá Maior → Pentatônica → Cadência Final
      </div>
    </div>
  );
});

const MusicalScale = memo(() => {
  const { state } = useSimulator();
  const audio = useAudio();
  const [isPlayingScale, setIsPlayingScale] = useState(false);
  const [currentNote, setCurrentNote] = useState(null);
  
  const notes = [
    { name: "Dó", frequency: 261.63, color: "note-do" },
    { name: "Ré", frequency: 293.66, color: "note-re" },
    { name: "Mi", frequency: 329.63, color: "note-mi" },
    { name: "Fá", frequency: 349.23, color: "note-fa" },
    { name: "Sol", frequency: 392.00, color: "note-sol" },
    { name: "Lá", frequency: 440.00, color: "note-la" },
    { name: "Si", frequency: 493.88, color: "note-si" },
    { name: "Dó", frequency: 523.25, color: "note-do-high" }
  ];

  const playScale = useCallback(async () => {
    if (isPlayingScale) return;
    
    setIsPlayingScale(true);
    
    for (let i = 0; i < notes.length; i++) {
      setCurrentNote(i);
      await audio.playMode({ 
        frequency: notes[i].frequency, 
        addHarmonics: false 
      });
      await new Promise(resolve => setTimeout(resolve, 600));
      audio.stop();
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    setCurrentNote(null);
    setIsPlayingScale(false);
  }, [audio, isPlayingScale, notes]);

  const stopScale = useCallback(() => {
    audio.stop();
    setCurrentNote(null);
    setIsPlayingScale(false);
  }, [audio]);

  return (
    <div className="card">
      <div className="card-header">
        <Volume2 size={20} style={{ color: '#8b5cf6' }} />
        <h3>Escala Musical (Dó Maior)</h3>
      </div>
      
      <div className="notes-container">
        {notes.map((note, index) => (
          <div
            key={`${note.name}-${index}`}
            className={`note-button ${note.color} ${
              currentNote === index ? "active" : ""
            }`}
          >
            {note.name}
            <div className="note-frequency">
              {note.frequency.toFixed(0)}Hz
            </div>
          </div>
        ))}
      </div>
      
      <div className="controls-section">
        <button
          onClick={playScale}
          disabled={isPlayingScale || state.isPlaying}
          className="btn btn-secondary"
        >
          <Play size={16} />
          {isPlayingScale ? "Tocando..." : "Tocar Escala"}
        </button>
        
        {isPlayingScale && (
          <button
            onClick={stopScale}
            className="btn btn-danger"
          >
            <Square size={16} />
            Parar
          </button>
        )}
      </div>
      
      <div className="scale-info">
        🎵 Esta escala demonstra as frequências das notas musicais principais. 
        Observe como cada nota tem uma frequência específica que nossos ouvidos reconhecem como sons musicais distintos.
      </div>
    </div>
  );
});

const StandingWave = memo(({ L, modeIndex, tubeType, animationSpeed = 1.0, samples = 500 }) => {
  const width = 800;
  const height = 200;
  const padding = 40;
  const [time, setTime] = useState(0);

  const tubeDef = TUBE_MODES[tubeType];
  const k = tubeDef.k(modeIndex, L);

  useEffect(() => {
    const interval = setInterval(() => {
      setTime(t => t + 0.08 * animationSpeed);
    }, 40);
    
    return () => clearInterval(interval);
  }, [animationSpeed]);

  const { points, envelopePoints, nodeXs, antiNodeXs, animatedPoints } = useMemo(() => {
    const pts = [];
    const envPts = [];
    const animPts = [];
    
    for (let i = 0; i <= samples; i++) {
      const x = (i / samples) * L;
      const spatialPart = tubeDef.waveFunction(k, x);
      const envelope = Math.abs(spatialPart);
      const animated = spatialPart * Math.cos(time);
      
      const px = padding + (i / samples) * (width - 2 * padding);
      const centerY = height / 2;
      const amplitude = (height / 2 - padding) * 0.7;
      
      const py = centerY - (spatialPart * amplitude);
      const envPy = centerY - (envelope * amplitude);
      const animPy = centerY - (animated * amplitude);
      
      pts.push([px, py]);
      envPts.push([px, envPy]);
      animPts.push([px, animPy]);
    }

    const nodes = tubeDef.nodePositions(modeIndex, L);
    const antinodes = tubeDef.antinodePositions(modeIndex, L);

    return { 
      points: pts, 
      envelopePoints: envPts,
      nodeXs: nodes,
      antiNodeXs: antinodes,
      animatedPoints: animPts
    };
  }, [L, modeIndex, tubeType, samples, k, time, tubeDef]);

  const toPx = useCallback((x) => padding + (x / L) * (width - 2 * padding), [L, padding, width]);

  const renderBoundaryConditions = () => {
    const elements = [];
    const boundaryHeight = height - 2 * padding;
    
    if (tubeType.startsWith("aberto")) {
      elements.push(
        <g key="left-open">
          <rect x={padding-12} y={padding+20} width={12} height={boundaryHeight-40} 
                fill="none" stroke="#60a5fa" strokeWidth="2" strokeDasharray="4,4" />
          <text x={padding-6} y={padding-8} textAnchor="middle" 
                fill="#2563eb" fontSize="10" fontWeight="bold">ABERTO</text>
        </g>
      );
    } else {
      elements.push(
        <g key="left-closed">
          <rect x={padding-6} y={padding} width={6} height={boundaryHeight} fill="#dc2626" />
          <text x={padding-3} y={padding-8} textAnchor="middle" 
                fill="#dc2626" fontSize="10" fontWeight="bold">FECHADO</text>
        </g>
      );
    }
    
    if (tubeType.endsWith("aberto")) {
      elements.push(
        <g key="right-open">
          <rect x={width-padding} y={padding+20} width={12} height={boundaryHeight-40} 
                fill="none" stroke="#60a5fa" strokeWidth="2" strokeDasharray="4,4" />
          <text x={width-padding+6} y={padding-8} textAnchor="middle" 
                fill="#2563eb" fontSize="10" fontWeight="bold">ABERTO</text>
        </g>
      );
    } else {
      elements.push(
        <g key="right-closed">
          <rect x={width-padding} y={padding} width={6} height={boundaryHeight} fill="#dc2626" />
          <text x={width-padding+3} y={padding-8} textAnchor="middle" 
                fill="#dc2626" fontSize="10" fontWeight="bold">FECHADO</text>
        </g>
      );
    }
    
    return elements;
  };

  return (
    <div className="wave-container">
      <svg viewBox={`0 0 ${width} ${height}`} className="wave-svg"> 
        <defs>
          <linearGradient id="tubeGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgb(248 250 252)" />
            <stop offset="100%" stopColor="rgb(226 232 240)" />
          </linearGradient>
        </defs>

        <rect 
          x={padding} 
          y={padding} 
          width={width - 2 * padding} 
          height={height - 2 * padding} 
          rx={20} 
          fill="url(#tubeGradient)"
          stroke="#94a3b8" 
          strokeWidth="2"
        />

        {renderBoundaryConditions()}

        <line 
          x1={padding} 
          x2={width - padding} 
          y1={height / 2} 
          y2={height / 2} 
          stroke="#d1d5db" 
          strokeWidth={1}
          strokeDasharray="3 3"
        />

        <g>
          <polyline
            fill="none"
            strokeWidth={2}
            strokeDasharray="8 4"
            stroke="#94a3b8"
            opacity={0.6}
            points={envelopePoints.map(p => p.join(",")).join(" ")}
          />
          <polyline
            fill="none"
            strokeWidth={2}
            strokeDasharray="8 4"
            stroke="#94a3b8"
            opacity={0.6}
            points={envelopePoints.map(([x, y]) => `${x},${height - y}`).join(" ")}
          />
        </g>

        {nodeXs.map((x, i) => (
          <g key={`node-${i}`}>
            <circle cx={toPx(x)} cy={height / 2} r={5} 
                    fill="#3b82f6" stroke="white" strokeWidth="2" />
            <text x={toPx(x)} y={height - 8} textAnchor="middle" 
                  fill="#1d4ed8" fontSize="10" fontWeight="bold">
              NÓ
            </text>
          </g>
        ))}

        {antiNodeXs.map((x, i) => (
          <g key={`antinode-${i}`}>
            <circle cx={toPx(x)} cy={height / 2} r={4} 
                    fill="#10b981" stroke="white" strokeWidth="2" opacity={0.8} />
            <text x={toPx(x)} y={height - 22} textAnchor="middle" 
                  fill="#059669" fontSize="10" fontWeight="bold">
              VENTRE
            </text>
          </g>
        ))}

        <polyline
          fill="none"
          strokeWidth={3}
          stroke="#ef4444"
          points={animatedPoints.map(p => p.join(",")).join(" ")}
          style={{ filter: 'drop-shadow(0 0 4px rgba(239, 68, 68, 0.3))' }}
        />

        <text x={padding} y={18} fill="#4b5563" fontSize="10">x = 0</text>
        <text x={width - padding} y={18} textAnchor="end" fill="#4b5563" fontSize="10">x = L</text>
        
        <g transform={`translate(${padding + 20}, ${height - 35})`} fontSize="10">
          <rect x={-15} y={-15} width={300} height={30} rx={8} 
                fill="rgba(255,255,255,0.9)" stroke="#d1d5db" />
          
          <line x1={0} y1={0} x2={20} y2={0} stroke="#ef4444" strokeWidth="3" />
          <text x={25} y={4} fill="#374151">Onda em movimento</text>
          
          <circle cx={140} cy={0} r={3} fill="#3b82f6" />
          <text x={150} y={4} fill="#374151">Nós</text>
          
          <circle cx={200} cy={0} r={3} fill="#10b981" />
          <text x={210} y={4} fill="#374151">Ventres</text>
        </g>
      </svg>
    </div>
  );
});

const ParameterControls = memo(() => {
  const { state, dispatch, speedOfSound } = useSimulator();

  return (
    <div className="card">
      <div className="card-header">
        <Calculator size={20} />
        <h3>Parâmetros do Sistema</h3>
      </div>

      <div className="parameter-controls">
        <div className="control-group">
          <label className="control-label">Tipo de tubo</label>
          <select 
            value={state.tubeType} 
            onChange={(e) => dispatch({ type: 'SET_TUBE_TYPE', payload: e.target.value })}
            className="control-select"
          >
            {Object.entries(TUBE_MODES).map(([key, mode]) => (
              <option key={key} value={key}>
                {mode.label} - {mode.description}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <div className="control-label-with-value">
            <label className="control-label">Comprimento do tubo (L)</label>
            <span className="control-value">
              {state.length.toFixed(2)} m
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={5}
            step={0.01}
            value={state.length}
            onChange={(e) => dispatch({ type: 'SET_LENGTH', payload: Number(e.target.value) })}
            className="control-range"
          />
        </div>

        <div className="control-group">
          <div className="control-label-with-value">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Thermometer size={16} style={{ color: '#f97316' }}/>
              <label className="control-label">Temperatura do ar</label>
            </div>
            <span className="control-value">
              {state.temperature}°C
            </span>
          </div>
          <input
            type="range"
            min={-10}
            max={50}
            step={1}
            value={state.temperature}
            onChange={(e) => dispatch({ type: 'SET_TEMPERATURE', payload: Number(e.target.value) })}
            className="control-range"
          />
          <div className="control-info">
            <span style={{ fontFamily: 'monospace' }}>v ≈ 331.3 + 0.606·T</span> → <strong>{speedOfSound.toFixed(1)} m/s</strong>
          </div>
        </div>

        <div className="checkbox-group">
          <div className="checkbox-label">
            <label className="control-label">Velocidade personalizada</label>
            <div className="checkbox-description">Sobrescreve o cálculo automático</div>
          </div>
          <input
            type="checkbox"
            checked={state.useCustomV}
            onChange={() => dispatch({ type: 'TOGGLE_CUSTOM_V' })}
            className="checkbox-input"
          />
        </div>

        {state.useCustomV && (
          <div className="control-group">
            <label className="control-label">Velocidade do som (m/s)</label>
            <input 
              type="number" 
              value={state.customV || ''} 
              onChange={(e) => dispatch({ type: 'SET_CUSTOM_V', payload: Number(e.target.value) })}
              placeholder="ex.: 343"
              min={100}
              max={1000}
              className="control-input"
            />
          </div>
        )}

        <div className="control-group">
          <div className="control-label-with-value">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Volume2 size={16}/>
              <label className="control-label">Volume do áudio</label>
            </div>
            <span className="control-value">
              {(state.volume * 100).toFixed(0)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.3}
            step={0.005}
            value={state.volume}
            onChange={(e) => dispatch({ type: 'SET_VOLUME', payload: Number(e.target.value) })}
            className="control-range"
          />
        </div>

        <div className="control-group">
          <div className="control-label-with-value">
            <label className="control-label">Velocidade da animação</label>
            <span className="control-value">
              {state.animationSpeed.toFixed(1)}x
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={3.0}
            step={0.1}
            value={state.animationSpeed}
            onChange={(e) => dispatch({ type: 'SET_ANIMATION_SPEED', payload: Number(e.target.value) })}
            className="control-range"
          />
        </div>
      </div>
    </div>
  );
});

const AudioControls = memo(() => {
  const { state, dispatch, currentFrequency } = useSimulator();
  
  const isAudible = currentFrequency >= 20 && currentFrequency <= 20000;
  
  return (
    <div className="audio-controls">
      <button 
        className={`btn ${state.isPlaying ? 'btn-stop' : 'btn-play'}`}
        onClick={() => dispatch({ type: 'TOGGLE_PLAY' })}
        disabled={!isAudible}
      >
        {state.isPlaying ? <Square size={16}/> : <Play size={16}/>}
        {state.isPlaying ? "Parar" : "Tocar"}
      </button>
      {!isAudible && (
        <span className="audio-info">
          <Info size={12}/>
          Frequência fora da faixa audível
        </span>
      )}
      <div className="frequency-display">
        <span className="frequency-value">{formatFrequency(currentFrequency)}</span>
      </div>
    </div>
  );
});

const ModeSelector = memo(() => {
  const { state, dispatch, fundamentals } = useSimulator();

  return (
    <div className="mode-selector">
      <div className="mode-controls">
        <div className="control-group">
          <label className="control-label">Modo atual (n = {state.modeIndex})</label>
          <input
            type="range"
            min={1}
            max={Math.min(state.maxModes, fundamentals.length)}
            step={1}
            value={state.modeIndex}
            onChange={(e) => dispatch({ type: 'SET_MODE_INDEX', payload: Number(e.target.value) })}
            className="control-range"
          />
          <div className="control-info">
            {TUBE_MODES[state.tubeType].harmonicsLabel(state.modeIndex)}
          </div>
        </div>
        
        <div className="control-group">
          <label className="control-label">Máximo de modos</label>
          <input
            type="range"
            min={3}
            max={15}
            step={1}
            value={state.maxModes}
            onChange={(e) => dispatch({ type: 'SET_MAX_MODES', payload: Number(e.target.value) })}
            className="control-range"
          />
          <div style={{ fontSize: '0.875rem', color: '#52525b' }}>
            Calculando até {state.maxModes} modos
          </div>
        </div>
      </div>

      <div className="mode-grid">
        {fundamentals.map(({ n, f, isAudible, wavelength }) => (
          <button
            key={n}
            onClick={() => dispatch({ type: 'SET_MODE_INDEX', payload: n })}
            disabled={!isAudible}
            className={`mode-card ${
              n === state.modeIndex 
                ? "mode-card-active" 
                : isAudible
                ? ""
                : "mode-card-disabled"
            }`}
          >
            <div className="mode-card-content">
              <div className="mode-card-header">
                <span className="mode-index">n = {n}</span>
                {!isAudible && (
                  <span className="mode-inactive-indicator">♪</span>
                )}
              </div>
              <div className="mode-title">
                {TUBE_MODES[state.tubeType].harmonicsLabel(n)}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <div className="mode-frequency">
                  {formatFrequency(f)}
                </div>
                <div className="mode-wavelength">
                  λ = {(wavelength).toFixed(3)} m
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
});

const WaveVisualization = memo(() => {
  const { state, currentFrequency, speedOfSound } = useSimulator();

  return (
    <div className="card">
      <div className="card-header">
        <Waves size={20} />
        <h3>Visualização da Onda Estacionária</h3>
      </div>
      
      <StandingWave 
        L={state.length} 
        modeIndex={state.modeIndex} 
        tubeType={state.tubeType}
        animationSpeed={state.animationSpeed}
      />
      
      <div className="wave-info">
        <div className="wave-info-item">
          <div className="wave-info-label">Frequência Fundamental</div>
          <div className="wave-info-value">
            {formatFrequency(currentFrequency)}
          </div>
        </div>
        <div className="wave-info-item">
          <div className="wave-info-label">Comprimento de Onda</div>
          <div className="wave-info-value wave-info-value-large wave-info-value-indigo">
            λ = {(speedOfSound / currentFrequency).toFixed(3)} m
          </div>
        </div>
        <div className="wave-info-item">
          <div className="wave-info-label">Período</div>
          <div className="wave-info-value wave-info-value-large wave-info-value-purple">
            T = {(1000 / currentFrequency).toFixed(2)} ms
          </div>
        </div>
      </div>

      <ModeSelector />
    </div>
  );
});

const FormulaExplanation = memo(() => {
  const { state, dispatch } = useSimulator();
  
  return (
    <div className="card">
      <div className="formula-header">
        <div className="formula-header-title">
          <Info size={20} />
          <h3>Fundamentos Teóricos</h3>
        </div>
        <button 
          className="btn btn-small"
          onClick={() => dispatch({ type: 'TOGGLE_FORMULAS' })}
        >
          <Calculator size={16} />
          {state.showFormulas ? "Ocultar" : "Ver"} Fórmulas
        </button>
      </div>

      <div className="formula-grid-basic">
        <div className="formula-section">
          <h4>Velocidade do Som</h4>
          <div className="formula-box">
            <div className="formula-equation">v = 331.3 + 0.606 × T</div>
            <div className="formula-description">
              onde T é a temperatura em °C
            </div>
          </div>
        </div>
        
        <div className="formula-section">
          <h4>Condições de Contorno</h4>
          <div className="boundary-conditions">
            <div className="boundary-condition">
              <div className="boundary-indicator-open"></div>
              <span><strong>Aberto:</strong> Ventre de deslocamento</span>
            </div>
            <div className="boundary-condition">
              <div className="boundary-indicator-closed"></div>
              <span><strong>Fechado:</strong> Nó de deslocamento</span>
            </div>
          </div>
        </div>
      </div>

      {state.showFormulas && (
        <div className="formula-grid-advanced">
          <h4 style={{ gridColumn: '1 / -1', fontWeight: 600, color: '#27272a', margin: 0 }}>Fórmulas de Frequência</h4>
          {Object.entries(TUBE_MODES).map(([key, mode]) => (
            <div key={key} className={`formula-mode-card ${
              key === state.tubeType ? "formula-mode-card-active" : ""
            }`}>
              <h5 className="formula-mode-title">{mode.label}</h5>
              <div className="formula-mode-content">
                <div className="formula-mode-equation">
                  {key === "aberto-fechado" 
                    ? "fₙ = (2n-1)v/(4L)" 
                    : "fₙ = nv/(2L)"}
                </div>
                <div className="formula-description">
                  {mode.description}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="info-box">
        <div className="info-box-content">
          <Info size={16} className="info-icon" />
          <div className="info-content">
            <p className="info-title">
              Sobre a Simulação
            </p>
            <ul className="info-list">
              <li>• Nós (azuis): pontos onde o deslocamento é sempre zero</li>
              <li>• Ventres (verdes): pontos de máxima amplitude de oscillação</li>
              <li>• A linha vermelha mostra o movimento temporal da onda</li>
              <li>• Use fones de ouvido para melhor percepção dos harmônicos</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
});

// ====== MAIN APP ======
const TubosSonorosApp = () => {
  const { state, dispatch, currentFrequency } = useSimulator();
  const audio = useAudio();

  useEffect(() => {
    if (state.isPlaying) {
      const oddOnly = state.tubeType === "aberto-fechado";
      audio.playMode({ 
        frequency: currentFrequency, 
        addHarmonics: true, 
        oddOnly 
      });
    } else {
      audio.stop();
    }
  }, [state.isPlaying, currentFrequency, state.tubeType, audio]);

  useEffect(() => {
    audio.setMasterVolume(state.volume);
  }, [state.volume, audio]);

  useEffect(() => {
    const isAudible = currentFrequency >= 20 && currentFrequency <= 20000;
    if (state.isPlaying && !isAudible) {
      dispatch({ type: 'STOP_PLAY' });
    }
  }, [currentFrequency, state.isPlaying, dispatch]);

  return (
    <div className="app-container">
      <div className="main-content">
        <header className="header">
          <div className="header-title-section">
            <div className="header-icon">
              <Waves size={32}/> 
            </div>
            <div className="header-text">
              <h1>
                Simulador de Tubos Sonoros
              </h1>
              <p>
                Física das ondas estacionárias em tubos acústicos
              </p>
            </div>
          </div>
          
          <div className="header-controls">
            <AudioControls />
          </div>
        </header>

        <div className="main-grid">
          <div className="sidebar">
            <ParameterControls />
            <MusicalScale />
            <RetroMelody />
          </div>
          <div className="main-visualization">
            <WaveVisualization />
          </div>
        </div>

        <FormulaExplanation />

        <footer className="footer">
          <p className="footer-main">
            Desenvolvido com React + Web Audio API
            <span className="footer-heart">♥</span>
            Versão 2.1
          </p>
          <p className="footer-tip">
            💡 Dica: Experimente diferentes comprimentos e temperaturas para explorar como as condições físicas afetam as frequências ressonantes
          </p>
        </footer>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <SimulatorProvider>
      <TubosSonorosApp />
    </SimulatorProvider>
  );
}