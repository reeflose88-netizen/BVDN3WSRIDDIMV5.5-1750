/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BVD N3WS RIDDIM V5.0 — Full Upgrade
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as Tone from 'tone';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play, Square, Volume2, Activity, RotateCcw, Music, Grid3X3,
  Cpu, Layers, Download, Library as LibraryIcon, Search, Plus,
  Volume1, Trash2, Mic, MicOff, Zap, ChevronLeft, ChevronRight,
  Bot, Settings, Share2, Copy, Check, SkipBack, SkipForward,
  Repeat, Shuffle, FlipHorizontal
} from 'lucide-react';
import { DRUM_SAMPLES, LOOPS, SAMPLE_LIBRARY, CategoryType, SampleInfo, AI_PRESET_PATTERNS } from './constants';
import { AuthModal, UserMenu } from './components/AuthModal';
import { authClient, clearToken } from './lib/auth';
// patternManager reserved for future pattern save/load

// ─── Types ───────────────────────────────────────────────────────────────────
type SequencerState = boolean[][];
type ActiveTab = 'sequencer' | 'pads' | 'loops' | 'library';
type LcdTab = 'PROJECT' | 'MIXER' | 'SYNC' | 'EFFECTS' | 'EDIT' | 'AI' | 'LIBRARY';
type ArpDirection = 'up' | 'down' | 'random' | 'off';
type ArpRate = '4n' | '8n' | '16n';

interface SampleLayer { name: string; url: string; }
interface TrackConfig {
  id: string; name: string; layers: SampleLayer[]; color: string;
  muted: boolean; soloed: boolean;
}
interface PadSetting {
  start: number; end: number; detune: number;
  arpEnabled: boolean; arpRate: ArpRate; arpDir: ArpDirection; arpOctave: number;
  pitchSeq: number[]; pitchSeqEnabled: boolean;
  volume: number; pan: number;
  playMode: 'oneshot' | 'full'; // oneshot = 8n gate, full = play entire sample
  velocitySeq: number[]; // 0-127 per step velocity
}

const DEFAULT_PAD_SETTING: PadSetting = {
  start: 0, end: 100, detune: 0,
  arpEnabled: false, arpRate: '8n', arpDir: 'up', arpOctave: 1,
  pitchSeq: [0, 0, 0, 0, 0, 0, 0, 0], pitchSeqEnabled: false,
  volume: 0, pan: 0,
  playMode: 'oneshot',
  velocitySeq: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
};

const TRACK_COLORS = [
  'bg-red-600','bg-rose-500','bg-orange-600','bg-amber-500',
  'bg-yellow-500','bg-lime-500','bg-green-500','bg-emerald-500',
  'bg-teal-500','bg-cyan-500','bg-sky-500','bg-blue-500',
  'bg-indigo-500','bg-violet-500','bg-purple-500','bg-fuchsia-500'
];

// ─── Utility ─────────────────────────────────────────────────────────────────
const audioBufferToWav = (buffer: AudioBuffer): Blob => {
  const numCh = buffer.numberOfChannels;
  const len = buffer.length * numCh * 2 + 44;
  const arr = new ArrayBuffer(len);
  const view = new DataView(arr);
  let pos = 0;
  const w16 = (d: number) => { view.setUint16(pos, d, true); pos += 2; };
  const w32 = (d: number) => { view.setUint32(pos, d, true); pos += 4; };
  w32(0x46464952); w32(len - 8); w32(0x45564157);
  w32(0x20746d66); w32(16); w16(1); w16(numCh);
  w32(buffer.sampleRate); w32(buffer.sampleRate * numCh * 2); w16(numCh * 2); w16(16);
  w32(0x61746164); w32(len - pos - 4);
  const chs = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chs[c][i]));
      view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true); pos += 2;
    }
  }
  return new Blob([arr], { type: 'audio/wav' });
};

const NOTE_OFFSETS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const semitoneToNote = (base: string, semis: number): string => {
  const baseNote = base.slice(0, -1);
  const baseOct = parseInt(base.slice(-1));
  const idx = NOTE_OFFSETS.indexOf(baseNote);
  const newIdx = ((idx + semis) % 12 + 12) % 12;
  const octShift = Math.floor((idx + semis) / 12);
  return `${NOTE_OFFSETS[newIdx]}${baseOct + octShift}`;
};

// ─── Touch Utilities ─────────────────────────────────────────────────────────

/** Fires vibration if supported — gracefully no-ops everywhere else */
const haptic = (ms: number | number[] = 12) => {
  try { navigator.vibrate?.(ms); } catch {}
};

/** Hook: returns onPointerDown handler that fires `cb` after `delay` ms of hold */
function useLongPress(cb: () => void, delay = 500) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useCallback((e: React.PointerEvent) => {
    // Only primary pointer (finger or left-click)
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    fired.current = false;
    timerRef.current = setTimeout(() => {
      fired.current = true;
      haptic([8, 40, 8]);
      cb();
    }, delay);
  }, [cb, delay]);
  const cancel = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);
  return { onPointerDown: start, onPointerUp: cancel, onPointerLeave: cancel, didFire: () => fired.current };
}

/** Hook: attaches swipe detection to a ref element.
 *  onSwipe receives 'left'|'right'|'up'|'down' */
function useSwipe(ref: React.RefObject<HTMLElement | null>, onSwipe: (dir: 'left'|'right'|'up'|'down') => void, threshold = 40) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let sx = 0, sy = 0;
    const down = (e: TouchEvent) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
    const up = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
      if (Math.abs(dx) > Math.abs(dy)) onSwipe(dx > 0 ? 'right' : 'left');
      else onSwipe(dy > 0 ? 'down' : 'up');
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchend', up, { passive: true });
    return () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchend', up); };
  }, [ref, onSwipe, threshold]);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function App() {
  // ── Core State ──
  const [isPlaying, setIsPlaying] = useState(false);
  // isRecording reserved for future MIDI record mode
  const [isBouncing, setIsBouncing] = useState(false);
  const [bounceSeconds, setBounceSeconds] = useState(0);
  const [bpm, setBpm] = useState(120);
  const [swing, setSwing] = useState(0);
  const [volume, setVolume] = useState(-10);
  const [currentStep, setCurrentStep] = useState(-1);
  const [isLoaded, setIsLoaded] = useState(true);   // don't block render
  const [isBooting, setIsBooting] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('pads');
  const [lcdSubTab, setLcdSubTab] = useState<LcdTab>('PROJECT');
  const [showSequencer, setShowSequencer] = useState(false);
  const [selectedPadIndex, setSelectedPadIndex] = useState(0);
  const [activePadIndices, setActivePadIndices] = useState<Set<number>>(new Set());
  const [mixerBank, setMixerBank] = useState(0);
  const [dragoverPadIndex, setDragoverPadIndex] = useState<number | null>(null);
  const [activeLoopIds, setActiveLoopIds] = useState<Set<string>>(new Set());
  const [userLoops, setUserLoops] = useState<{ id: string; name: string; author: string; url: string; bpm: number; genre: string }[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryType | 'All'>('All');
  const [lastAssignedTrack, setLastAssignedTrack] = useState<number | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isChopping, setIsChopping] = useState(false);
  const [chopSegments, setChopSegments] = useState(8);
  const [midiSync, setMidiSync] = useState(true);
  const [activeMidiPort, setActiveMidiPort] = useState('No Device');
  const [midiInputs, setMidiInputs] = useState<string[]>([]);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [soloActive, setSoloActive] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [analyserData, setAnalyserData] = useState<number[]>(new Array(32).fill(0));
  // seqPage removed — unused

  // ── Project Management ──
  const [projectName, setProjectName] = useState('UNTITLED');
  const [savedProjects, setSavedProjects] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('BVD_PROJECTS_LIST') ?? '[]'); } catch { return []; }
  });
  const [showProjectManager, setShowProjectManager] = useState(false);

  // ── Sequencer Upgrades ──
  const [seqStepCount, setSeqStepCount] = useState(16); // 16 or 32
  const [seqCopiedRow, setSeqCopiedRow] = useState<boolean[] | null>(null); // clipboard for copy/paste
  const [seqVelocityMode, setSeqVelocityMode] = useState(false); // show velocity sliders

  // ── Per-pad settings (unified) ──
  const [padSettings, setPadSettings] = useState<Record<string, PadSetting>>(() => {
    const s: Record<string, PadSetting> = {};
    for (let i = 0; i < 16; i++) s[`pad_${i + 1}`] = { ...DEFAULT_PAD_SETTING };
    return s;
  });

  // ── Effects ──
  const [effectsEnabled, setEffectsEnabled] = useState({ filter: false, delay: false, reverb: false, comp: false, sat: false });
  const [effectsValues, setEffectsValues] = useState({
    filterCutoff: 10000, filterRes: 1,
    delayFeedback: 0.3, delayWet: 0.35,
    reverbDecay: 1.5, reverbWet: 0.3,
    compThreshold: -20, compRatio: 4,
    satDrive: 0.3,
  });

  // ── Tracks ──
  const [tracks, setTracks] = useState<TrackConfig[]>(() =>
    Array.from({ length: 16 }, (_, i) => ({
      id: `pad_${i + 1}`, name: `PAD ${i + 1}`,
      layers: [], color: TRACK_COLORS[i], muted: false, soloed: false,
    }))
  );

  // ── Patterns ──
  const [patterns, setPatterns] = useState<SequencerState[]>(() =>
    Array(8).fill(null).map(() => Array(16).fill(null).map(() => Array(32).fill(false)))
  );
  const [activePatternIndex, setActivePatternIndex] = useState(0);
  const [isPatternChaining, setIsPatternChaining] = useState(false);
  const sequence = patterns[activePatternIndex];

  // ── Refs for audio (avoid stale closures in scheduler) ──
  const patternsRef = useRef(patterns);
  const activePatternIndexRef = useRef(activePatternIndex);
  const isPatternChainingRef = useRef(isPatternChaining);
  const tracksRef = useRef(tracks);
  const padSettingsRef = useRef(padSettings);
  const seqStepCountRef = useRef(16);
  const pitchStepRef = useRef<Record<string, number>>({});

  const filterNodeRef = useRef<Tone.Filter | null>(null);
  const delayNodeRef = useRef<Tone.FeedbackDelay | null>(null);
  const reverbNodeRef = useRef<Tone.Reverb | null>(null);
  const compNodeRef = useRef<Tone.Compressor | null>(null);
  const satNodeRef = useRef<Tone.Distortion | null>(null);
  const analyserRef = useRef<Tone.Analyser | null>(null);
  const samplersRef = useRef<Record<string, Tone.Sampler[]>>({});
  const playersRef = useRef<Record<string, Tone.Player>>({});
  const sequencerEventId = useRef<number | null>(null);
  const stepCounterRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const bounceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const arpEventIds = useRef<Record<string, number>>({});

  // ── Settings (must be declared before any useEffect that reads settings) ──
  const [showSettings, setShowSettings] = useState(false);

  // ── Auth ──
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ name: string; email: string } | null>(() => {
    try { return JSON.parse(localStorage.getItem('BVD_USER') ?? 'null'); } catch { return null; }
  });

  const handleAuthSuccess = useCallback((user: { name: string; email: string } | null) => {
    setCurrentUser(user);
    if (user) localStorage.setItem('BVD_USER', JSON.stringify(user));
  }, []);

  const handleSignOut = useCallback(async () => {
    await authClient.signOut();
    clearToken();
    localStorage.removeItem('BVD_USER');
    setCurrentUser(null);
  }, []);
  const [appSettings, setAppSettings] = useState(() => {
    try { return JSON.parse(localStorage.getItem('BVD_SETTINGS') ?? '{}'); } catch { return {}; }
  });
  const settings = {
    theme: appSettings.theme ?? 'dark',
    accent: appSettings.accent ?? '#00ff88',
    padLayout: appSettings.padLayout ?? '4x4',
    velocityCurve: appSettings.velocityCurve ?? 'linear',
    metronome: appSettings.metronome ?? false,
    autoSave: appSettings.autoSave ?? true,
    waveformStyle: appSettings.waveformStyle ?? 'pro',
    midiChannel: appSettings.midiChannel ?? 1,
    bufferSize: appSettings.bufferSize ?? 256,
    showVelocity: appSettings.showVelocity ?? true,
    padFlash: appSettings.padFlash ?? true,
  };
  const updateSetting = useCallback((key: string, val: unknown) => {
    setAppSettings((prev: Record<string,unknown>) => {
      const next = { ...prev, [key]: val };
      try { localStorage.setItem('BVD_SETTINGS', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  useEffect(() => { patternsRef.current = patterns; }, [patterns]);
  useEffect(() => { activePatternIndexRef.current = activePatternIndex; }, [activePatternIndex]);
  useEffect(() => { isPatternChainingRef.current = isPatternChaining; }, [isPatternChaining]);
  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { padSettingsRef.current = padSettings; }, [padSettings]);
  useEffect(() => { seqStepCountRef.current = seqStepCount; }, [seqStepCount]);

  // Boot splash — runs once on mount, independent of audio loading
  useEffect(() => {
    let p = 0;
    const iv = setInterval(() => {
      p += 12 + Math.random() * 18;
      setLoadProgress(Math.min(100, p));
      if (p >= 100) {
        clearInterval(iv);
        setTimeout(() => setIsBooting(false), 500);
      }
    }, 150);
    return () => clearInterval(iv);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Analyser loop ──
  useEffect(() => {
    let raf: number;
    const tick = () => {
      if (analyserRef.current) {
        const data = analyserRef.current.getValue() as Float32Array;
        const bars: number[] = [];
        const step = Math.floor(data.length / 32);
        for (let i = 0; i < 32; i++) {
          let max = -Infinity;
          for (let j = 0; j < step; j++) max = Math.max(max, data[i * step + j] ?? -100);
          bars.push(Math.max(0, (max + 100) / 100));
        }
        setAnalyserData(bars);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Audio Init ──
  useEffect(() => {
    const filter = new Tone.Filter({ frequency: 20000, Q: 1, type: 'lowpass' });
    const delay = new Tone.FeedbackDelay({ delayTime: '4n', feedback: 0.3, wet: 0 });
    const reverb = new Tone.Reverb({ decay: 1.5, wet: 0 });
    const comp = new Tone.Compressor({ threshold: -20, ratio: 4 });
    const sat = new Tone.Distortion({ distortion: 0 });
    const analyser = new Tone.Analyser('fft', 64);

    filter.connect(delay);
    delay.connect(reverb);
    reverb.connect(comp);
    comp.connect(sat);
    sat.toDestination();
    sat.connect(analyser);

    filterNodeRef.current = filter;
    delayNodeRef.current = delay;
    reverbNodeRef.current = reverb;
    compNodeRef.current = comp;
    satNodeRef.current = sat;
    analyserRef.current = analyser;

    // isLoaded is already true — just fire audio-ready state silently
    Tone.loaded().catch(() => {});

    Tone.getTransport().on('start', () => { stepCounterRef.current = 0; });

    return () => {
      Tone.getTransport().off('start', () => {});
      (Object.values(samplersRef.current) as Tone.Sampler[][]).flat().forEach(s => s.dispose());
      (Object.values(playersRef.current) as Tone.Player[]).forEach(p => p.dispose());
      filter.dispose(); delay.dispose(); reverb.dispose();
      comp.dispose(); sat.dispose(); analyser.dispose();
      if (sequencerEventId.current !== null) Tone.getTransport().clear(sequencerEventId.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Effects sync ──
  useEffect(() => {
    if (!filterNodeRef.current) return;
    filterNodeRef.current.frequency.value = effectsEnabled.filter ? effectsValues.filterCutoff : 20000;
    filterNodeRef.current.Q.value = effectsValues.filterRes;
  }, [effectsEnabled.filter, effectsValues.filterCutoff, effectsValues.filterRes]);

  useEffect(() => {
    if (!delayNodeRef.current) return;
    delayNodeRef.current.feedback.value = effectsValues.delayFeedback;
    delayNodeRef.current.wet.value = effectsEnabled.delay ? effectsValues.delayWet : 0;
  }, [effectsEnabled.delay, effectsValues.delayFeedback, effectsValues.delayWet]);

  useEffect(() => {
    if (!reverbNodeRef.current) return;
    reverbNodeRef.current.wet.value = effectsEnabled.reverb ? effectsValues.reverbWet : 0;
    try { reverbNodeRef.current.decay = effectsValues.reverbDecay; } catch {}
  }, [effectsEnabled.reverb, effectsValues.reverbWet, effectsValues.reverbDecay]);

  useEffect(() => {
    if (!compNodeRef.current) return;
    if (effectsEnabled.comp) {
      compNodeRef.current.threshold.value = effectsValues.compThreshold;
      compNodeRef.current.ratio.value = effectsValues.compRatio;
    }
  }, [effectsEnabled.comp, effectsValues.compThreshold, effectsValues.compRatio]);

  useEffect(() => {
    if (!satNodeRef.current) return;
    satNodeRef.current.distortion = effectsEnabled.sat ? effectsValues.satDrive : 0;
  }, [effectsEnabled.sat, effectsValues.satDrive]);

  useEffect(() => { Tone.getTransport().bpm.value = bpm; }, [bpm]);
  useEffect(() => { Tone.getTransport().swing = swing / 100; Tone.getTransport().swingSubdivision = '16n'; }, [swing]);
  useEffect(() => { Tone.getDestination().volume.value = volume; }, [volume]);

  // ── Metronome click ──
  const metronomeRef = useRef<Tone.Synth | null>(null);
  const metroEventRef = useRef<number | null>(null);
  useEffect(() => {
    if (metroEventRef.current !== null) { Tone.getTransport().clear(metroEventRef.current); metroEventRef.current = null; }
    if (metronomeRef.current) { metronomeRef.current.dispose(); metronomeRef.current = null; }
    if (!settings.metronome) return;
    const synth = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: -6 }).toDestination();
    metronomeRef.current = synth;
    let beat = 0;
    metroEventRef.current = Tone.getTransport().scheduleRepeat((time) => {
      synth.triggerAttackRelease(beat % 4 === 0 ? 'C5' : 'C4', '32n', time);
      beat++;
    }, '4n');
    return () => {
      if (metroEventRef.current !== null) Tone.getTransport().clear(metroEventRef.current);
      synth.dispose();
    };
  }, [settings.metronome]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Sequencer ──
  useEffect(() => {
    if (sequencerEventId.current !== null) Tone.getTransport().clear(sequencerEventId.current);

    sequencerEventId.current = Tone.getTransport().scheduleRepeat((time) => {
      const numSteps = seqStepCountRef.current;
      const step = stepCounterRef.current % numSteps;

      if (step === 0 && stepCounterRef.current > 0 && isPatternChainingRef.current) {
        const next = (activePatternIndexRef.current + 1) % 8;
        Tone.getDraw().schedule(() => setActivePatternIndex(next), time);
        activePatternIndexRef.current = next;
      }

      const pat = patternsRef.current[activePatternIndexRef.current] ?? [];
      Tone.getDraw().schedule(() => setCurrentStep(step), time);

      pat.forEach((trackRow, i) => {
        if (!trackRow?.[step]) return;
        const track = tracksRef.current[i];
        if (!track) return;
        if (track.muted) return;

        const padKey = track.id;
        const settings = padSettingsRef.current[padKey] ?? DEFAULT_PAD_SETTING;
        if (settings.arpEnabled) return;

        const pitchSeqIdx = pitchStepRef.current[padKey] ?? 0;
        const pitchOffset = settings.pitchSeqEnabled ? (settings.pitchSeq[pitchSeqIdx % 8] ?? 0) : settings.detune;
        if (settings.pitchSeqEnabled) {
          pitchStepRef.current[padKey] = (pitchSeqIdx + 1) % 8;
        }

        // Velocity: 0-127 → volume offset in dB
        const vel = settings.velocitySeq?.[step] ?? 100;
        const velDb = -20 + (vel / 127) * 20; // -20dB at vel=0, 0dB at vel=127

        samplersRef.current[padKey]?.forEach(sampler => {
          sampler.volume.value = settings.volume + velDb;
          if (sampler.detune) sampler.detune.value = pitchOffset * 100;
          const note = semitoneToNote('C3', pitchOffset);
          // Play mode: full = long gate, oneshot = short gate
          const gate = settings.playMode === 'full' ? '2n' : '8n';
          sampler.triggerAttackRelease(note, gate, time);
        });

        Tone.getDraw().schedule(() => {
          setActivePadIndices(prev => new Set(prev).add(i));
          setTimeout(() => setActivePadIndices(prev => { const n = new Set(prev); n.delete(i); return n; }), 120);
        }, time);
      });

      stepCounterRef.current++;
    }, '16n');

    return () => {
      if (sequencerEventId.current !== null) Tone.getTransport().clear(sequencerEventId.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Arp scheduling ──
  useEffect(() => {
    // Clear all existing arp events
    (Object.values(arpEventIds.current) as number[]).forEach(id => Tone.getTransport().clear(id));
    arpEventIds.current = {};

    // Set up arp for each pad that has it enabled
    (Object.entries(padSettings) as [string, PadSetting][]).forEach(([padKey, settings]) => {
      if (!settings.arpEnabled) return;

      // Build note sequence: root + up to arpOctave octaves above
      const rootNotes = [0, 4, 7]; // root, major 3rd, 5th (triad)
      const arpNotes: string[] = [];
      for (let oct = 0; oct < settings.arpOctave; oct++) {
        rootNotes.forEach(semi => {
          arpNotes.push(semitoneToNote('C3', settings.detune + semi + oct * 12));
        });
      }
      if (settings.arpDir === 'down') arpNotes.reverse();

      const noteIndexRef = { current: 0 };

      const eventId = Tone.getTransport().scheduleRepeat((time) => {
        // Only play if transport is playing and pad is active in current step
        const samplers = samplersRef.current[padKey];
        if (!samplers?.length) return;

        let noteIdx: number;
        if (settings.arpDir === 'random') {
          noteIdx = Math.floor(Math.random() * arpNotes.length);
        } else {
          noteIdx = noteIndexRef.current % arpNotes.length;
          noteIndexRef.current++;
        }
        const note = arpNotes[noteIdx] ?? 'C3';

        samplers.forEach(sampler => {
          sampler.volume.value = settings.volume;
          sampler.triggerAttackRelease(note, '16n', time);
        });
      }, settings.arpRate);

      arpEventIds.current[padKey] = eventId;
    });

    return () => {
      (Object.values(arpEventIds.current) as number[]).forEach(id => Tone.getTransport().clear(id));
    };
  }, [padSettings]);

  // ── Track actions ──
  const addTrackSample = useCallback((trackIndex: number, sample: SampleInfo, replace = true) => {
    const track = tracksRef.current[trackIndex];
    if (!track) return;
    const id = track.id;
    const sampler = new Tone.Sampler({
      urls: { C3: sample.url },
      onload: () => {
        setTracks(prev => {
          const copy = [...prev];
          const layers = replace ? [{ name: sample.name.toUpperCase(), url: sample.url }]
            : [...copy[trackIndex].layers, { name: sample.name.toUpperCase(), url: sample.url }];
          copy[trackIndex] = { ...copy[trackIndex], name: sample.name.toUpperCase().substring(0, 12), layers };
          return copy;
        });
        if (replace) samplersRef.current[id]?.forEach(s => s.dispose());
        samplersRef.current[id] = replace ? [sampler] : [...(samplersRef.current[id] ?? []), sampler];
        setLastAssignedTrack(trackIndex);
        setTimeout(() => setLastAssignedTrack(null), 1500);
      },
      onerror: () => {},
    }).connect(filterNodeRef.current || Tone.getDestination());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLocalSampleUpload = useCallback((file: File, trackIndex: number) => {
    const url = URL.createObjectURL(file);
    addTrackSample(trackIndex, { id: `u_${Date.now()}`, name: file.name.replace(/\.[^/.]+$/, '').toUpperCase().substring(0, 14), url, category: 'Drums' }, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoopUpload = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const id = `loop_${Date.now()}`;
    const player = new Tone.Player({ url, loop: true, autostart: false }).toDestination();
    playersRef.current[id] = player;
    setUserLoops(prev => [...prev, { id, name: file.name.replace(/\.[^/.]+$/, '').toUpperCase().substring(0, 20), author: 'USER', url, bpm: 120, genre: 'USER' }]);
  }, []);

  const clearPad = useCallback((idx: number) => {
    const id = tracksRef.current[idx]?.id ?? `pad_${idx + 1}`;
    samplersRef.current[id]?.forEach(s => s.dispose());
    samplersRef.current[id] = [];
    setTracks(prev => { const c = [...prev]; c[idx] = { ...c[idx], layers: [], name: `PAD ${idx + 1}` }; return c; });
  }, []);

  const playPad = useCallback(async (id: string, index?: number) => {
    if (Tone.getContext().state !== 'running') await Tone.start();
    const settings = padSettingsRef.current[id] ?? DEFAULT_PAD_SETTING;
    const gate = settings.playMode === 'full' ? '2n' : '8n';
    const samplers = samplersRef.current[id];
    if (!samplers || samplers.length === 0) return;
    samplers.forEach(s => {
      try {
        s.volume.value = settings.volume;
        if (s.detune) s.detune.value = settings.detune * 100;
        s.triggerAttackRelease('C3', gate);
      } catch {}
    });
    if (index !== undefined) {
      setActivePadIndices(prev => new Set(prev).add(index));
      setTimeout(() => setActivePadIndices(prev => { const n = new Set(prev); n.delete(index); return n; }), 120);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const auditionSample = useCallback(async (url: string) => {
    if (Tone.getContext().state !== 'running') await Tone.start();
    const preview = new Tone.Sampler({ urls: { C3: url }, onload: () => { preview.triggerAttackRelease('C3', '8n'); setTimeout(() => preview.dispose(), 2000); } }).toDestination();
  }, []);

  const toggleLoop = useCallback((id: string) => {
    if (Tone.getContext().state !== 'running') Tone.start();
    const player = playersRef.current[id];
    if (!player) return;
    if (player.state === 'started') {
      player.stop();
      setActiveLoopIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    } else {
      player.start();
      setActiveLoopIds(prev => new Set(prev).add(id));
    }
  }, []);

  const togglePlay = useCallback(async () => {
    if (Tone.getContext().state !== 'running') await Tone.start();
    if (isPlaying) { Tone.getTransport().stop(); setCurrentStep(-1); }
    else Tone.getTransport().start();
    setIsPlaying(p => !p);
  }, [isPlaying]);

  const toggleStep = (trackIndex: number, stepIndex: number) => {
    setPatterns(prev => {
      const copy = prev.map(p => p.map(r => [...r]));
      copy[activePatternIndex][trackIndex][stepIndex] = !copy[activePatternIndex][trackIndex][stepIndex];
      return copy;
    });
  };

  const clearSequencer = () => {
    setPatterns(prev => { const c = [...prev]; c[activePatternIndex] = Array(16).fill(null).map(() => Array(32).fill(false)); return c; });
  };

  // ── Mute / Solo ──
  const toggleMute = (idx: number) => {
    setTracks(prev => {
      const c = [...prev]; c[idx] = { ...c[idx], muted: !c[idx].muted };
      return c;
    });
  };

  const toggleSolo = (idx: number) => {
    setTracks(prev => {
      const wasSoloed = prev[idx].soloed;
      const anySolo = prev.some(t => t.soloed);
      if (wasSoloed) {
        return prev.map(t => ({ ...t, soloed: false, muted: false }));
      }
      if (!anySolo) setSoloActive(true);
      return prev.map((t, i) => ({ ...t, soloed: i === idx, muted: i !== idx }));
    });
  };

  // ── Tap Tempo ──
  const handleTapTempo = () => {
    const now = Date.now();
    setTapTimes(prev => {
      const recent = [...prev, now].filter(t => now - t < 4000).slice(-6);
      if (recent.length >= 2) {
        const intervals = recent.slice(1).map((t, i) => t - recent[i]);
        const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        const tapped = Math.round(60000 / avg);
        setBpm(Math.max(40, Math.min(220, tapped)));
      }
      return recent;
    });
  };

  // ── Touch: LCD swipe left/right → cycle tabs ──
  const LCD_TABS: LcdTab[] = ['PROJECT','MIXER','SYNC','EFFECTS','EDIT','AI','LIBRARY'];
  const handleLcdSwipe = useCallback((dir: 'left'|'right'|'up'|'down') => {
    if (dir !== 'left' && dir !== 'right') return;
    setLcdSubTab(prev => {
      const idx = LCD_TABS.indexOf(prev);
      const next = dir === 'left' ? (idx + 1) % LCD_TABS.length : (idx - 1 + LCD_TABS.length) % LCD_TABS.length;
      haptic(10);
      return LCD_TABS[next];
    });
  }, []);
  useSwipe(lcdSwipeRef, handleLcdSwipe);

  // ── Touch: pad grid swipe up → open SEQ, swipe down → close ──
  const handlePadGridSwipe = useCallback((dir: 'left'|'right'|'up'|'down') => {
    if (dir === 'up') { setShowSequencer(true); haptic(15); }
    else if (dir === 'down') { setShowSequencer(false); haptic(10); }
  }, []);
  useSwipe(padGridRef, handlePadGridSwipe);

  // ── Bounce to WebM ──
  const streamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const startBounce = async () => {
    if (Tone.getContext().state !== 'running') await Tone.start();
    try {
      const rawCtx = Tone.getContext().rawContext as AudioContext;
      if (!rawCtx.createMediaStreamDestination) {
        alert('MediaStream recording not supported. Use Chrome or Edge.');
        return;
      }
      // Create a stream destination and connect to it via the sat node (end of chain)
      const streamDest = rawCtx.createMediaStreamDestination();
      streamDestRef.current = streamDest;
      if (satNodeRef.current) {
        (satNodeRef.current as any).output.connect(streamDest);
      } else {
        // Fallback: connect context destination input
        rawCtx.destination.connect(streamDest);
      }

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus' : 'audio/webm';
      const rec = new MediaRecorder(streamDest.stream, { mimeType });
      recordedChunksRef.current = [];
      rec.ondataavailable = e => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      rec.onstop = () => {
        if (streamDestRef.current && satNodeRef.current) {
          try { (satNodeRef.current as any).output.disconnect(streamDestRef.current); } catch {}
        }
        streamDestRef.current = null;
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url;
        a.download = `BVD_RIDDIM_BOUNCE_${Date.now()}.webm`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setIsBouncing(false); setBounceSeconds(0);
        if (bounceTimerRef.current) clearInterval(bounceTimerRef.current);
      };
      rec.start(100);
      mediaRecorderRef.current = rec;
      setIsBouncing(true);
      setBounceSeconds(0);
      bounceTimerRef.current = setInterval(() => setBounceSeconds(s => s + 1), 1000);
      if (!isPlaying) togglePlay();
    } catch (e) {
      console.error('Bounce error:', e);
      alert('Bounce failed. Try in Chrome/Edge.');
    }
  };

  const stopBounce = () => {
    mediaRecorderRef.current?.stop();
    if (bounceTimerRef.current) clearInterval(bounceTimerRef.current);
  };

  // ── Chop Sample ──
  const handleChopSample = async () => {
    const sourceTrack = tracksRef.current[selectedPadIndex];
    if (!sourceTrack?.layers?.length) { alert('No sample on this pad.'); return; }
    setIsChopping(true);
    try {
      const res = await fetch(sourceTrack.layers[0].url);
      const ab = await res.arrayBuffer();
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(ab);
      const step = Math.floor(buf.length / chopSegments);

      // Build slices outside of setState to avoid side-effects in updater
      type SliceData = { idx: number; name: string; url: string; id: string };
      const slices: SliceData[] = [];
      for (let i = 0; i < chopSegments && i < 16; i++) {
        const sliceBuf = ctx.createBuffer(buf.numberOfChannels, step, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          sliceBuf.getChannelData(ch).set(buf.getChannelData(ch).subarray(i * step, (i + 1) * step));
        }
        const sliceWav = audioBufferToWav(sliceBuf);
        const sliceUrl = URL.createObjectURL(sliceWav);
        slices.push({ idx: i, name: `${sourceTrack.layers[0].name.substring(0, 8)}_${i + 1}`, url: sliceUrl, id: `pad_${i + 1}` });
      }

      // Wire samplers
      for (const s of slices) {
        samplersRef.current[s.id]?.forEach(sampler => sampler.dispose());
        const sliceSampler = new Tone.Sampler({ urls: { C3: s.url } }).connect(filterNodeRef.current || Tone.getDestination());
        samplersRef.current[s.id] = [sliceSampler];
      }

      // Update tracks state (pure data only)
      setTracks(prev => {
        const c = [...prev];
        for (const s of slices) {
          c[s.idx] = { ...c[s.idx], name: s.name, layers: [{ name: `CHOP_${s.idx + 1}`, url: s.url }] };
        }
        return c;
      });

      // Update pad settings (pure data only)
      setPadSettings(ps => {
        const next = { ...ps };
        for (const s of slices) {
          next[s.id] = { ...DEFAULT_PAD_SETTING, start: Math.round(s.idx / chopSegments * 100), end: Math.round((s.idx + 1) / chopSegments * 100) };
        }
        return next;
      });
    } catch (e) { console.error('Chop error:', e); }
    finally { setIsChopping(false); }
  };

  const handleDownloadTrimmedSample = async () => {
    const track = tracks[selectedPadIndex];
    if (!track?.layers?.length) return;
    setIsDownloading(true);
    try {
      const res = await fetch(track.layers[0].url);
      const ab = await res.arrayBuffer();
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(ab);
      const padKey = track.id;
      const { start, end } = padSettings[padKey] ?? DEFAULT_PAD_SETTING;
      const s = Math.floor(buf.length * start / 100);
      const e2 = Math.floor(buf.length * end / 100);
      const trimmed = ctx.createBuffer(buf.numberOfChannels, e2 - s, buf.sampleRate);
      for (let c = 0; c < buf.numberOfChannels; c++) trimmed.getChannelData(c).set(buf.getChannelData(c).subarray(s, e2));
      const wav = audioBufferToWav(trimmed);
      const url = URL.createObjectURL(wav);
      const a = document.createElement('a'); a.href = url; a.download = `${track.layers[0].name}_trimmed.wav`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) { console.error('Export error:', e); }
    finally { setIsDownloading(false); }
  };

  // ── Project Management ──
  const saveProject = useCallback((name: string) => {
    try {
      const data = {
        name, version: 2,
        patterns, bpm, swing, volume, seqStepCount,
        tracks: tracks.map(t => ({ id: t.id, name: t.name, color: t.color, muted: t.muted, soloed: t.soloed, layerNames: t.layers.map(l => l.name) })),
        padSettings,
        savedAt: Date.now(),
      };
      localStorage.setItem(`BVD_PROJECT_${name}`, JSON.stringify(data));
      const list: string[] = JSON.parse(localStorage.getItem('BVD_PROJECTS_LIST') ?? '[]');
      if (!list.includes(name)) { list.push(name); localStorage.setItem('BVD_PROJECTS_LIST', JSON.stringify(list)); }
      setSavedProjects(list);
      setProjectName(name);
      setAiMessage(`Saved: ${name}`);
    } catch (e) { setAiMessage('Save failed.'); }
  }, [patterns, bpm, swing, volume, seqStepCount, tracks, padSettings]);

  const loadProject = useCallback((name: string) => {
    try {
      const raw = localStorage.getItem(`BVD_PROJECT_${name}`);
      if (!raw) { setAiMessage('Project not found.'); return; }
      const data = JSON.parse(raw);
      if (data.patterns) setPatterns(data.patterns);
      if (data.bpm) setBpm(data.bpm);
      if (data.swing !== undefined) setSwing(data.swing);
      if (data.volume !== undefined) setVolume(data.volume);
      if (data.seqStepCount) setSeqStepCount(data.seqStepCount);
      if (data.padSettings) setPadSettings(data.padSettings);
      if (data.tracks) {
        setTracks(prev => prev.map((t, i) => data.tracks[i] ? { ...t, name: data.tracks[i].name, color: data.tracks[i].color, muted: data.tracks[i].muted ?? false } : t));
      }
      setProjectName(name);
      setAiMessage(`Loaded: ${name}`);
      setShowProjectManager(false);
    } catch { setAiMessage('Load failed.'); }
  }, []);

  const deleteProject = useCallback((name: string) => {
    localStorage.removeItem(`BVD_PROJECT_${name}`);
    const list: string[] = JSON.parse(localStorage.getItem('BVD_PROJECTS_LIST') ?? '[]');
    const filtered = list.filter(n => n !== name);
    localStorage.setItem('BVD_PROJECTS_LIST', JSON.stringify(filtered));
    setSavedProjects(filtered);
  }, []);

  const exportProject = useCallback(() => {
    const data = { name: projectName, version: 2, patterns, bpm, swing, volume, seqStepCount, padSettings, savedAt: Date.now() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${projectName}.riddim.json`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  }, [projectName, patterns, bpm, swing, volume, seqStepCount, padSettings]);

  // ── Sequencer Helpers ──
  const copySeqRow = useCallback((trackIndex: number) => {
    const row = patterns[activePatternIndex]?.[trackIndex];
    if (row) setSeqCopiedRow([...row]);
  }, [patterns, activePatternIndex]);

  const pasteSeqRow = useCallback((trackIndex: number) => {
    if (!seqCopiedRow) return;
    setPatterns(prev => {
      const c = prev.map(p => p.map(r => [...r]));
      c[activePatternIndex][trackIndex] = [...seqCopiedRow];
      return c;
    });
  }, [seqCopiedRow, activePatternIndex]);

  const clearSeqRow = useCallback((trackIndex: number) => {
    setPatterns(prev => {
      const c = prev.map(p => p.map(r => [...r]));
      c[activePatternIndex][trackIndex] = Array(32).fill(false);
      return c;
    });
  }, [activePatternIndex]);

  const fillSeqRow = useCallback((trackIndex: number, pattern: 'full' | 'half' | 'quarter') => {
    setPatterns(prev => {
      const c = prev.map(p => p.map(r => [...r]));
      const steps = seqStepCount;
      const row = Array(32).fill(false);
      for (let i = 0; i < steps; i++) {
        if (pattern === 'full') row[i] = true;
        else if (pattern === 'half') row[i] = i % 2 === 0;
        else if (pattern === 'quarter') row[i] = i % 4 === 0;
      }
      c[activePatternIndex][trackIndex] = row;
      return c;
    });
  }, [activePatternIndex, seqStepCount]);

  const updateVelocityStep = useCallback((trackIndex: number, stepIndex: number, vel: number) => {
    const padKey = `pad_${trackIndex + 1}`;
    setPadSettings(prev => {
      const cur = prev[padKey] ?? DEFAULT_PAD_SETTING;
      const velocitySeq = [...(cur.velocitySeq ?? Array(32).fill(100))];
      velocitySeq[stepIndex] = vel;
      return { ...prev, [padKey]: { ...cur, velocitySeq } };
    });
  }, []);

  // ── AI Beat Generator ──
  const handleAIGenerate = async (presetKey?: string, targetPatternIdx?: number) => {
    if (presetKey) {
      const preset = AI_PRESET_PATTERNS[presetKey];
      if (!preset) return;
      // Expand preset pattern to 32 steps by duplicating
      const expanded = preset.pattern.map((row: boolean[]) => [...row.slice(0,16), ...row.slice(0,16)]);
      const full32 = Array(16).fill(null).map((_: any, i: number) => i < expanded.length ? expanded[i] : Array(32).fill(false));
      setPatterns(prev => { const c = [...prev]; c[activePatternIndex] = full32; return c; });
      setBpm(preset.bpm); setSwing(preset.swing);
      setAiMessage(`Loaded "${preset.name}" — ${preset.description}`);
      return;
    }

    const apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY ?? (process.env as any).GEMINI_API_KEY;
    if (!apiKey) {
      setAiMessage('No Gemini API key. Add VITE_GEMINI_API_KEY to .env');
      return;
    }

    setAiLoading(true);
    setAiMessage('Generating...');
    const steps = seqStepCount;
    const patIdx = targetPatternIdx ?? activePatternIndex;

    try {
      const trackNames = tracks.slice(0, 16).map((t, i) => `Track ${i+1} (${t.name})`).join(', ');
      const systemPrompt = `You are an expert drum machine programmer and beatmaker. Generate a ${steps}-step drum/instrument pattern.

USER REQUEST: "${aiPrompt || 'an interesting beat'}"

Available tracks: ${trackNames}

Rules:
- Assign kick/bass to tracks 1-2, snare/clap to 3-4, hi-hats to 5-6, perc to 7-8, melodic/other to 9-16
- If track names hint at a sound (e.g. "KICK", "SNARE", "HH"), use that sound's typical pattern
- For ${steps} steps at the given BPM, consider musical density appropriately  
- Swing range: 0 (straight) to 60 (heavy swing)
- Velocities: array of ${steps} integers 0-127 per track, use dynamics creatively (accents, ghost notes)
- BPM: match the genre/energy of the request

Respond ONLY with valid JSON, no markdown, no explanation:
{
  "bpm": 120,
  "swing": 10,
  "description": "one sentence description",
  "projectName": "short catchy project name in CAPS",
  "pattern": [
    {"steps": [true,false,...], "velocities": [100,0,...], "trackName": "KICK"},
    ... (16 tracks total, ${steps} booleans and ${steps} velocities each)
  ]
}`;

      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: systemPrompt }] }],
          generationConfig: { temperature: 0.9, topP: 0.95 }
        }),
      });
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON in response');
      const parsed = JSON.parse(jsonMatch[0]);

      if (parsed.pattern && Array.isArray(parsed.pattern)) {
        const fullPattern = Array(16).fill(null).map((_: any, i: number) => {
          const trackData = parsed.pattern[i];
          if (!trackData) return Array(32).fill(false);
          const stepArr: boolean[] = (trackData.steps ?? []).slice(0, steps);
          // Pad to 32
          while (stepArr.length < 32) stepArr.push(false);
          return stepArr;
        });

        setPatterns(prev => { const c = [...prev]; c[patIdx] = fullPattern; return c; });

        // Apply velocities per track
        setPadSettings(prev => {
          const next = { ...prev };
          parsed.pattern.forEach((trackData: any, i: number) => {
            if (!trackData?.velocities) return;
            const padKey = `pad_${i + 1}`;
            const cur = next[padKey] ?? DEFAULT_PAD_SETTING;
            const vels: number[] = [...(trackData.velocities ?? [])].slice(0, steps);
            while (vels.length < 32) vels.push(100);
            next[padKey] = { ...cur, velocitySeq: vels };
          });
          return next;
        });

        // Auto-rename tracks that are "PAD X" based on AI suggestion
        setTracks(prev => prev.map((t, i) => {
          const suggested = parsed.pattern[i]?.trackName;
          if (!suggested || !t.name.startsWith('PAD ')) return t;
          return { ...t, name: suggested.substring(0, 12) };
        }));

        if (parsed.bpm) setBpm(parsed.bpm);
        if (parsed.swing !== undefined) setSwing(Math.max(0, Math.min(60, parsed.swing)));
        if (parsed.projectName) setProjectName(parsed.projectName);
        setAiMessage(`${parsed.description || 'Pattern ready!'}`);
      }
    } catch (e) {
      console.error('AI error:', e);
      setAiMessage('Generation failed — check API key or try a preset.');
    } finally {
      setAiLoading(false);
    }
  };

  // ── MIDI ──
  useEffect(() => {
    if (!navigator.requestMIDIAccess) return;
    let access: MIDIAccess;
    const handleMsg = (e: MIDIMessageEvent) => {
      if (!midiSync) return;
      const [status, note, vel] = e.data;
      const type = status & 0xf0;
      if (type === 0x90 && vel > 0) {
        if (note >= 36 && note <= 51) { const idx = note - 36; if (tracks[idx]) playPad(tracks[idx].id, idx); }
        if (note === 60) togglePlay();
      }
    };
    navigator.requestMIDIAccess().then(a => {
      access = a;
      const updateInputs = () => {
        const inputs = Array.from(a.inputs.values());
        setMidiInputs(inputs.map(i => i.name || 'Unknown'));
        setActiveMidiPort(inputs[0]?.name || 'No Device');
        inputs.forEach(i => { i.onmidimessage = handleMsg; });
      };
      updateInputs();
      a.onstatechange = updateInputs;
    }).catch(() => {});
    return () => { if (access) access.inputs.forEach(i => { i.onmidimessage = null; }); };
  }, [midiSync, tracks, playPad, togglePlay]);

  // ── Autosave to localStorage ──
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem('BVD_AUTOSAVE', JSON.stringify({
          patterns, bpm, swing, volume, seqStepCount, projectName, padSettings,
          tracks: tracks.map(t => ({ id: t.id, name: t.name, color: t.color, muted: t.muted, layerNames: t.layers.map(l => l.name) }))
        }));
      } catch {}
    }, 1000);
    return () => clearTimeout(id);
  }, [patterns, bpm, swing, volume, seqStepCount, projectName, padSettings, tracks]);

  // ── Filtered library ──
  const filteredSamples = useMemo(() =>
    SAMPLE_LIBRARY.filter(s =>
      (selectedCategory === 'All' || s.category === selectedCategory) &&
      s.name.toLowerCase().includes(searchQuery.toLowerCase())
    ), [selectedCategory, searchQuery]);

  const categories: (CategoryType | 'All')[] = ['All', 'Drums', 'Perc', 'Trap', 'Bass', 'Synths', 'Lofi', 'FX'];

  // ── Render ────────────────────────────────────────────────────────────────
  const selectedPadKey = `pad_${selectedPadIndex + 1}`;
  const selectedPadSettings = padSettings[selectedPadKey] ?? DEFAULT_PAD_SETTING;

  const PAD_HEX = [
    '#ef4444','#f43f5e','#ea580c','#f59e0b',
    '#eab308','#84cc16','#22c55e','#10b981',
    '#14b8a6','#06b6d4','#0ea5e9','#3b82f6',
    '#6366f1','#8b5cf6','#a855f7','#d946ef',
  ];

  // ── Settings — declared earlier (before metronome useEffect) — see above ──

  // ── Share Beat ──
  const [showShare, setShowShare] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareCopied, setShareCopied] = useState(false);

  const generateShareUrl = useCallback(() => {
    const payload = {
      v: 1, bpm, swing, patterns: patterns[activePatternIndex],
      trackNames: tracks.map(t => t.name),
      pn: projectName,
    };
    const encoded = btoa(encodeURIComponent(JSON.stringify(payload)));
    const url = `${window.location.origin}${window.location.pathname}?beat=${encoded}`;
    setShareUrl(url);
    setShowShare(true);
  }, [bpm, swing, patterns, activePatternIndex, tracks, projectName]);

  const copyShareUrl = useCallback(() => {
    navigator.clipboard.writeText(shareUrl).then(() => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    });
  }, [shareUrl]);

  // ── Load beat from URL on mount ──
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const beat = params.get('beat');
      if (!beat) return;
      const payload = JSON.parse(decodeURIComponent(atob(beat)));
      if (payload.bpm) setBpm(payload.bpm);
      if (payload.swing !== undefined) setSwing(payload.swing);
      if (payload.patterns) setPatterns(prev => { const c = [...prev]; c[0] = payload.patterns; return c; });
      if (payload.trackNames) setTracks(prev => prev.map((t, i) => payload.trackNames[i] ? { ...t, name: payload.trackNames[i] } : t));
      if (payload.pn) setProjectName(payload.pn);
      // Remove the param from URL
      window.history.replaceState({}, '', window.location.pathname);
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Pro features: reverse sample ──
  const [reversedPads, setReversedPads] = useState<Set<string>>(new Set());

  const reverseSample = useCallback(async (padIndex: number) => {
    const track = tracksRef.current[padIndex];
    if (!track?.layers?.length) return;
    const id = track.id;
    try {
      const res = await fetch(track.layers[0].url);
      const ab = await res.arrayBuffer();
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(ab);
      const reversed = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const data = buf.getChannelData(ch).slice().reverse();
        reversed.getChannelData(ch).set(data);
      }
      samplersRef.current[id]?.forEach(s => s.dispose());
      const revWav = audioBufferToWav(reversed);
      const revUrl = URL.createObjectURL(revWav);
      const revSampler = new Tone.Sampler({ urls: { C3: revUrl } }).connect(filterNodeRef.current || Tone.getDestination());
      samplersRef.current[id] = [revSampler];
      setReversedPads(prev => {
        const n = new Set(prev);
        if (n.has(id)) n.delete(id); else n.add(id);
        return n;
      });
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Pro: Note Repeat (hold roll) ──
  const [noteRepeatPad, setNoteRepeatPad] = useState<number | null>(null);
  const [noteRepeatRate, setNoteRepeatRate] = useState<'4n'|'8n'|'16n'|'32n'>('16n');
  const noteRepeatEventRef = useRef<number | null>(null);

  const startNoteRepeat = useCallback(async (padIndex: number) => {
    const id = `pad_${padIndex + 1}`;
    if (Tone.getContext().state !== 'running') await Tone.start();
    if (Tone.getTransport().state !== 'started') Tone.getTransport().start();
    setNoteRepeatPad(padIndex);
    if (noteRepeatEventRef.current !== null) {
      Tone.getTransport().clear(noteRepeatEventRef.current);
      noteRepeatEventRef.current = null;
    }
    noteRepeatEventRef.current = Tone.getTransport().scheduleRepeat((time) => {
      const samplers = samplersRef.current[id];
      if (!samplers?.length) return;
      samplers.forEach(s => { try { s.triggerAttackRelease('C3', '32n', time); } catch {} });
      Tone.getDraw().schedule(() => {
        setActivePadIndices(prev => new Set(prev).add(padIndex));
        setTimeout(() => setActivePadIndices(prev => { const n = new Set(prev); n.delete(padIndex); return n; }), 60);
      }, time);
    }, noteRepeatRate);
  }, [noteRepeatRate]);

  const stopNoteRepeat = useCallback(() => {
    if (noteRepeatEventRef.current !== null) {
      Tone.getTransport().clear(noteRepeatEventRef.current);
      noteRepeatEventRef.current = null;
    }
    setNoteRepeatPad(null);
  }, []);

  // ── Pro: Waveform analysis (RMS + peak) ──
  const [waveformRms, setWaveformRms] = useState<Record<number, number[]>>({});

  // ── Chop modal state ──
  const [showChopPanel, setShowChopPanel] = useState(false);
  const [chopMode, setChopMode] = useState<'equal' | 'transient' | 'bars'>('equal');
  const [chopSliceCount, setChopSliceCount] = useState<2|4|8|16>(4);
  const [waveformPeaks, setWaveformPeaks] = useState<Record<number, number[]>>({});
  const [waveformLoading, setWaveformLoading] = useState(false);
  const [showPadInspector, setShowPadInspector] = useState(false);
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  // Global bulk upload
  const bulkFileInputRef = useRef<HTMLInputElement | null>(null);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  // Touch: double-tap tracking per pad
  const padLastTap = useRef<Record<number, number>>({});
  // Touch: swipe targets
  const lcdSwipeRef = useRef<HTMLDivElement | null>(null);
  const padGridRef = useRef<HTMLDivElement | null>(null);
  // Serato-style chop / cue features
  const [hotCues, setHotCues] = useState<Record<number, number[]>>({}); // padIndex -> array of cue positions (0-1)
  const [loopRegion, setLoopRegion] = useState<Record<number, {start:number;end:number}>>({});
  const [slipMode, setSlipMode] = useState(false);
  const [beatJumpSize, setBeatJumpSize] = useState<1|2|4|8>(4); // beats
  const [chopAutoFill, setChopAutoFill] = useState(true); // auto-fill pattern after chop
  const [chopStartPad, setChopStartPad] = useState(0); // which pad to start assigning slices to

  // Render waveform for selected pad (dual: peak + RMS)
  const renderWaveform = useCallback(async (url: string) => {
    setWaveformLoading(true);
    try {
      const res = await fetch(url);
      const ab = await res.arrayBuffer();
      const offCtx = new OfflineAudioContext(1, 1, 44100);
      const buf = await offCtx.decodeAudioData(ab);
      const data = buf.getChannelData(0);
      const bins = 128;
      const step = Math.floor(data.length / bins);
      const peaks: number[] = [];
      const rms: number[] = [];
      for (let i = 0; i < bins; i++) {
        let max = 0;
        let sumSq = 0;
        for (let j = 0; j < step; j++) {
          const s = Math.abs(data[i * step + j] ?? 0);
          if (s > max) max = s;
          sumSq += s * s;
        }
        peaks.push(max);
        rms.push(Math.sqrt(sumSq / step));
      }
      setWaveformPeaks(prev => ({ ...prev, [selectedPadIndex]: peaks }));
      setWaveformRms(prev => ({ ...prev, [selectedPadIndex]: rms }));
    } catch {
      setWaveformPeaks(prev => ({ ...prev, [selectedPadIndex]: [] }));
      setWaveformRms(prev => ({ ...prev, [selectedPadIndex]: [] }));
    }
    setWaveformLoading(false);
  }, [selectedPadIndex]);

  useEffect(() => {
    const url = tracks[selectedPadIndex]?.layers?.[0]?.url;
    if (url) renderWaveform(url);
    else setWaveformPeaks(prev => ({ ...prev, [selectedPadIndex]: [] }));
  }, [selectedPadIndex, tracks, renderWaveform]);

  const handleChopToPads = async () => {
    const sourceTrack = tracks[selectedPadIndex];
    if (!sourceTrack?.layers?.length) return;
    setIsChopping(true);
    try {
      const res = await fetch(sourceTrack.layers[0].url);
      const ab = await res.arrayBuffer();
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(ab);

      // Use loop region if set, otherwise full buffer
      const region = loopRegion[selectedPadIndex];
      const regionStart = region ? Math.floor(buf.length * region.start) : 0;
      const regionEnd = region ? Math.floor(buf.length * region.end) : buf.length;
      const regionLen = regionEnd - regionStart;

      // Determine slice boundaries — equal or by hot cues
      const cues = hotCues[selectedPadIndex];
      const slicePts: number[] = [0];
      if (cues && cues.length >= 1 && chopMode === 'transient') {
        // use hot cue points as slice markers
        [...cues].sort((a,b)=>a-b).forEach(c => slicePts.push(c));
      } else {
        // equal split (or bars mode — same math for now)
        for (let i = 1; i < chopSliceCount; i++) slicePts.push(i / chopSliceCount);
      }
      slicePts.push(1);
      const actualSlices = slicePts.length - 1;

      const newTracks = [...tracks];
      const newPatterns = patterns.map(p => p.map(r => [...r]));

      for (let i = 0; i < actualSlices && i < 16; i++) {
        const padIdx = (chopStartPad + i) % 16;
        const id = `pad_${padIdx + 1}`;
        const s = regionStart + Math.floor(regionLen * slicePts[i]);
        const e2 = regionStart + Math.floor(regionLen * slicePts[i + 1]);
        const sliceLen = e2 - s;
        const sliceBuf = ctx.createBuffer(buf.numberOfChannels, sliceLen, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          sliceBuf.getChannelData(ch).set(buf.getChannelData(ch).subarray(s, e2));
        }
        samplersRef.current[id]?.forEach(sam => sam.dispose());
        const sliceWav2 = audioBufferToWav(sliceBuf);
        const sliceUrl2 = URL.createObjectURL(sliceWav2);
        const sliceSampler = new Tone.Sampler({ urls: { C3: sliceUrl2 } }).connect(filterNodeRef.current || Tone.getDestination());
        samplersRef.current[id] = [sliceSampler];
        newTracks[padIdx] = { ...newTracks[padIdx], name: `${sourceTrack.layers[0].name.substring(0, 5)}_${i+1}`, layers: [{ name: `SL${i+1}`, url: sourceTrack.layers[0].url }] };
        setPadSettings(ps => ({ ...ps, [id]: { ...DEFAULT_PAD_SETTING, playMode: 'oneshot', start: Math.round(slicePts[i]*100), end: Math.round(slicePts[i+1]*100) } }));
        // Auto-fill pattern: one shot per step
        if (chopAutoFill) {
          const step = i % seqStepCount;
          if (newPatterns[activePatternIndex]) {
            if (!newPatterns[activePatternIndex][padIdx]) newPatterns[activePatternIndex][padIdx] = new Array(seqStepCount).fill(false);
            newPatterns[activePatternIndex][padIdx][step] = true;
          }
        }
      }
      setTracks(newTracks);
      if (chopAutoFill) setPatterns(newPatterns);
      setShowChopPanel(false);
      setAiMessage(`Chopped ${actualSlices} slices → PADs ${chopStartPad+1}–${Math.min(chopStartPad+actualSlices,16)}`);
    } catch (e) { console.error('Chop error:', e); }
    finally { setIsChopping(false); }
  };

  // ── Bulk upload handler ──
  const handleBulkUpload = useCallback((files: FileList | null) => {
    if (!files) return;
    Array.from(files).slice(0, 16).forEach((file, i) => {
      const padIdx = i % 16;
      handleLocalSampleUpload(file, padIdx);
    });
    setAiMessage(`Loaded ${Math.min(files.length, 16)} samples`);
  }, [handleLocalSampleUpload]);

  return (
    <>
    <AnimatePresence>
      {isBooting && (
        <motion.div key="boot"
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center"
          style={{background:'#020205'}}
          exit={{opacity:0}} transition={{duration:0.6,ease:'easeOut'}}>
          {/* Scanlines */}
          <div className="absolute inset-0 pointer-events-none" style={{backgroundImage:'repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(0,0,0,0.18) 3px,rgba(0,0,0,0.18) 4px)'}} />
          <motion.div className="flex flex-col items-center gap-6"
            initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.5,delay:0.1}}>
            {/* Logo */}
            <div className="flex flex-col items-center gap-1">
              <motion.div
                className="font-black tracking-[0.5em] uppercase text-5xl"
                style={{background:'linear-gradient(135deg,#e8e8ff 0%,#8888cc 50%,#5555aa 100%)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',filter:'drop-shadow(0 0 24px rgba(130,130,220,0.6))'}}
                animate={{filter:['drop-shadow(0 0 24px rgba(130,130,220,0.6))','drop-shadow(0 0 40px rgba(130,130,220,0.9))','drop-shadow(0 0 24px rgba(130,130,220,0.6))']}}
                transition={{duration:1.8,repeat:Infinity,ease:'easeInOut'}}>
                RIDDIM
              </motion.div>
              <div className="font-mono text-[10px] tracking-[0.4em]" style={{color:'#4444aa'}}>BVD V5.0 — DRUM MACHINE</div>
            </div>
            {/* Boot bars */}
            <div className="flex items-end gap-0.5 h-8">
              {Array.from({length:24}).map((_,i)=>(
                <motion.div key={i} className="w-1.5 rounded-sm"
                  style={{background:`hsl(${220+i*3},70%,60%)`}}
                  animate={{height:['4px',`${8+Math.random()*24}px`,`${4+Math.random()*16}px`,'4px']}}
                  transition={{duration:0.4+i*0.03,repeat:Infinity,ease:'easeInOut',delay:i*0.04}} />
              ))}
            </div>
            {/* Progress bar */}
            <div className="w-48 h-0.5 rounded-full overflow-hidden" style={{background:'#1a1a2a'}}>
              <motion.div className="h-full rounded-full" style={{background:'linear-gradient(90deg,#5555aa,#8888ff)'}}
                initial={{width:'0%'}} animate={{width:`${loadProgress}%`}} transition={{ease:'linear'}} />
            </div>
            <div className="font-mono text-[8px] tracking-[0.3em]" style={{color:'#333366'}}>
              {loadProgress < 100 ? 'INITIALIZING AUDIO ENGINE...' : 'READY'}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    <div className="min-h-screen flex flex-col items-center justify-start font-sans select-none overflow-x-hidden"
      style={{ background: 'linear-gradient(160deg, #0a0a0d 0%, #111115 100%)', padding: '12px 8px 24px' }}
      onDragOver={e=>{e.preventDefault();setGlobalDragOver(true);}}
      onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setGlobalDragOver(false);}}
      onDrop={e=>{e.preventDefault();setGlobalDragOver(false);const files=e.dataTransfer.files;if(files.length>1)handleBulkUpload(files);else if(files.length===1)handleLocalSampleUpload(files[0],selectedPadIndex);}}>
      {/* Global drag-over overlay */}
      {globalDragOver && (
        <div className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center"
          style={{background:'rgba(0,255,136,0.04)',border:'3px dashed rgba(0,255,136,0.4)',backdropFilter:'blur(2px)'}}>
          <div className="flex flex-col items-center gap-3">
            <div className="text-4xl">🎵</div>
            <div className="font-mono font-black text-lg tracking-[0.3em]" style={{color:'#00ff88',textShadow:'0 0 20px rgba(0,255,136,0.8)'}}>DROP TO LOAD</div>
            <div className="font-mono text-xs" style={{color:'rgba(0,255,136,0.5)'}}>Multiple files → fills pads in order</div>
          </div>
        </div>
      )}
      {/* Hidden bulk file input */}
      <input ref={bulkFileInputRef} type="file" accept="audio/*" multiple className="hidden"
        onChange={e=>{handleBulkUpload(e.target.files);e.target.value='';}} />
      <div className="w-full max-w-[520px] flex flex-col gap-2.5">
        {/* ── TOP BAR: Logo + Transport ── */}
        <motion.div
          className="flex items-center justify-between px-4 py-2.5 rounded-xl"
          style={{ background: 'linear-gradient(180deg,#1c1c22 0%,#141418 100%)', border: '1px solid #2e2e38', boxShadow: '0 4px 16px rgba(0,0,0,0.5),inset 0 1px 0 rgba(255,255,255,0.04)' }}
          initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          {/* Logo + settings */}
          <div className="flex items-center gap-2">
            <div style={{ background: 'linear-gradient(135deg,#e8e8ff 0%,#8888cc 50%,#5555aa 100%)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent', filter:'drop-shadow(0 0 8px rgba(130,130,220,0.5))' }}
              className="font-black text-xl tracking-[0.3em] uppercase">RIDDIM</div>
            <div className="flex flex-col items-start">
              <span className="text-[9px] font-mono font-bold tracking-widest" style={{ color: '#5a5a7a' }}>BVD</span>
              <span className="text-[8px] font-mono" style={{ color: '#3a3a5a' }}>V5.0</span>
            </div>
            <button onClick={() => setShowSettings(true)}
              className="ml-1 w-6 h-6 rounded flex items-center justify-center transition-all hover:bg-[#ffffff08] active:scale-90"
              style={{ border: '1px solid #2a2a38', color: '#444455' }}>
              <Settings size={10} />
            </button>
          </div>
          {/* BPM 7-seg display — pulses on beat */}
          <motion.div
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg"
            style={{ background: '#0a0a0e', border: '1px solid #1e1e28', boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.8)' }}
            animate={isPlaying ? { boxShadow: ['inset 0 2px 6px rgba(0,0,0,0.8)', 'inset 0 2px 6px rgba(0,0,0,0.8), 0 0 8px rgba(0,255,136,0.15)', 'inset 0 2px 6px rgba(0,0,0,0.8)'] } : {}}
            transition={{ duration: 60/bpm, repeat: isPlaying ? Infinity : 0, ease: 'easeOut' }}>
            <motion.div
              className="w-2 h-2 rounded-full"
              animate={isPlaying ? { backgroundColor: ['#1a3a2a','#00ff88','#1a3a2a'], boxShadow: ['0 0 0px transparent','0 0 8px #00ff88','0 0 0px transparent'] } : { backgroundColor: '#1a3a2a' }}
              transition={{ duration: 60/bpm, repeat: isPlaying ? Infinity : 0, ease: 'easeOut' }} />
            <span className="font-mono font-black text-lg leading-none tracking-wider" style={{ color: '#00ff88', textShadow: '0 0 12px rgba(0,255,136,0.6)', fontVariantNumeric: 'tabular-nums' }}>{String(bpm).padStart(3, '0')}</span>
            <span className="font-mono text-[9px] font-bold tracking-widest" style={{ color: '#2a5a3a' }}>BPM</span>
          </motion.div>
          {/* Transport + share */}
          <div className="flex items-center gap-1">
            <HwButton active={isPlaying} color="green" onClick={togglePlay} label="▶" />
            <HwButton active={false} color="red" onClick={() => { Tone.getTransport().stop(); setIsPlaying(false); setCurrentStep(-1); }} label="■" />
            <HwButton active={isBouncing} color="amber" onClick={isBouncing ? stopBounce : startBounce} label={isBouncing ? `${bounceSeconds}s` : '●REC'} />
            <button onClick={generateShareUrl}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-all active:scale-90 hover:bg-[#ffffff08]"
              style={{ border: '1px solid #2a2a38', color: '#445566' }}>
              <Share2 size={11} />
            </button>
            <UserMenu user={currentUser} onSignOut={handleSignOut} onOpenAuth={() => setShowAuthModal(true)} />
          </div>
        </motion.div>

        {/* ── LCD SCREEN ── */}
        <motion.div ref={lcdSwipeRef} className="rounded-xl overflow-hidden" style={{ background: 'linear-gradient(180deg,#1a1a22 0%,#121218 100%)', border: '2px solid #2a2a38', boxShadow: '0 8px 24px rgba(0,0,0,0.7),inset 0 1px 0 rgba(255,255,255,0.04)' }}
          initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{duration:0.35,delay:0.12}}>
          {/* Tab bar */}
          <div className="flex border-b border-[#1e1e28] overflow-x-auto" style={{ background: '#0e0e14', scrollbarWidth: 'none' }}>
            {(['PROJECT','MIXER','SYNC','EFFECTS','EDIT','AI','LIBRARY'] as LcdTab[]).map(tab => (
              <button key={tab} onClick={() => setLcdSubTab(tab)}
                className="flex-shrink-0 flex-1 py-2 text-[9px] font-mono font-bold tracking-wider uppercase transition-all relative min-w-[48px]"
                style={{ color: lcdSubTab === tab ? '#00ff88' : '#2e3e2e', background: lcdSubTab === tab ? 'linear-gradient(180deg,#162216 0%,#0e180e 100%)' : 'transparent', borderBottom: lcdSubTab === tab ? '2px solid #00ff88' : '2px solid transparent', textShadow: lcdSubTab === tab ? '0 0 8px rgba(0,255,136,0.5)' : 'none' }}>
                {tab}
              </button>
            ))}
          </div>
          {/* Screen content — phosphor green CRT */}
          <div className="relative overflow-hidden" style={{ minHeight: 148, background: 'linear-gradient(180deg,#0d1a0d 0%,#091409 100%)' }}>
            {/* Scanlines overlay */}
            <div className="absolute inset-0 pointer-events-none z-10" style={{ backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(0,0,0,0.25) 3px,rgba(0,0,0,0.25) 4px)' }} />
            {/* Vignette */}
            <div className="absolute inset-0 pointer-events-none z-10" style={{ background: 'radial-gradient(ellipse at center,transparent 60%,rgba(0,0,0,0.5) 100%)' }} />
            <AnimatePresence mode="wait">
            <motion.div key={lcdSubTab}
              initial={{opacity:0,x:6}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-6}}
              transition={{duration:0.15,ease:'easeOut'}}
              className="relative z-20">
            {lcdSubTab === 'PROJECT' && (
              <div className="relative z-20 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input type="text" value={projectName} onChange={e=>setProjectName(e.target.value.toUpperCase())} maxLength={20}
                      className="bg-transparent text-[#00ff88] font-mono text-xs font-bold tracking-widest focus:outline-none w-28"
                      style={{ borderBottom: '1px solid #1a4a1a', textShadow: '0 0 8px rgba(0,255,136,0.5)' }} />
                    <span className="text-[10px] font-mono" style={{ color: '#1a4a1a' }}>PROJECT</span>
                  </div>
                  <div className="flex gap-1">
                    {[['SAVE',()=>saveProject(projectName)],['LOAD',()=>setShowProjectManager(p=>!p)],['JSON',exportProject]].map(([lbl,fn])=>(
                      <button key={lbl as string} onClick={fn as ()=>void} className="text-[8px] font-mono font-bold px-2 py-0.5 rounded transition-all" style={{ background: '#0a1e0a', border: '1px solid #1a4a1a', color: '#00cc66' }}>{lbl as string}</button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="flex items-end gap-px h-16 flex-1">
                    {analyserData.slice(0,24).map((val,i) => (
                      <div key={i} className="flex-1 rounded-sm transition-all duration-75" style={{height:`${Math.max(3,val*60)}px`,background:val>0.75?'#ff3333':val>0.5?'#ffaa00':'#00ff88',boxShadow:val>0.5?`0 0 4px ${val>0.75?'#ff3333':'#ffaa00'}`:'none'}} />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 min-w-[90px]">
                    {[['BPM',bpm],['STEP',seqStepCount],['PAT',`${activePatternIndex+1}/8`],['POS',isPlaying&&currentStep>=0?currentStep+1:'--']].map(([k,v])=>(
                      <div key={k as string} className="font-mono flex flex-col">
                        <span className="text-[8px]" style={{ color: '#1a5a2a' }}>{k}</span>
                        <span className="text-xs font-black" style={{ color: '#00ff88', textShadow: '0 0 6px rgba(0,255,136,0.4)' }}>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {lcdSubTab === 'EFFECTS' && (
              <div className="relative z-20 p-3">
                <div className="font-mono text-[9px] tracking-widest mb-2 uppercase" style={{ color: '#1a6a2a' }}>FX — {tracks[selectedPadIndex]?.name ?? 'PAD'}</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {label:'REVERB',key:'reverbWet',max:1,enabled:effectsEnabled.reverb,toggleKey:'reverb'},
                    {label:'DELAY',key:'delayWet',max:1,enabled:effectsEnabled.delay,toggleKey:'delay'},
                    {label:'FILTER',key:'filterCutoff',max:20000,enabled:effectsEnabled.filter,toggleKey:'filter'},
                    {label:'SATURATION',key:'satDrive',max:1,enabled:effectsEnabled.sat,toggleKey:'sat'},
                  ].map(({label,key,max,enabled,toggleKey})=>{
                    const raw=(effectsValues as any)[key]??0;
                    const pct=Math.round(Math.max(0,Math.min(1,raw/max))*100);
                    return (
                      <div key={label} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[8px] font-mono" style={{ color: '#1a6a2a' }}>{label}</span>
                          <button onClick={()=>setEffectsEnabled(e=>({...e,[toggleKey]:!e[toggleKey as keyof typeof e]}))}
                            className="text-[7px] font-mono px-1 py-px rounded transition-all"
                            style={{ background: enabled ? '#002a00' : '#0a0a0a', border: `1px solid ${enabled ? '#00aa44' : '#1a3a1a'}`, color: enabled ? '#00ff88' : '#2a4a2a' }}>
                            {enabled ? 'ON' : 'BY'}
                          </button>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: '#0a1a0a', border: '1px solid #0d2a0d' }}>
                          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: enabled ? '#00ff88' : '#1a3a1a', boxShadow: enabled && pct > 0 ? '0 0 6px rgba(0,255,136,0.5)' : 'none' }} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[8px] font-mono font-bold" style={{ color: enabled ? '#00ff88' : '#1a4a1a' }}>{pct}%</span>
                          <input type="range" min={0} max={max} step={max>1?100:0.01} value={raw}
                            onChange={e=>setEffectsValues(v=>({...v,[key]:Number(e.target.value)}))}
                            className="w-16 h-0.5 cursor-pointer" style={{ accentColor: '#00ff88' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {lcdSubTab === 'MIXER' && (
              <div className="relative z-20 p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-[8px] tracking-widest font-bold" style={{color:'#1a5a2a'}}>MIXER — {tracks.filter(t=>t.layers.length>0).length}/16 LOADED</span>
                  <button onClick={()=>bulkFileInputRef.current?.click()} className="font-mono text-[7px] px-2 py-0.5 rounded transition-all active:scale-95" style={{background:'#0a1e0a',border:'1px solid #1a4a1a',color:'#00cc66'}}>+ BULK LOAD</button>
                </div>
                {/* 16 pad mini faders in 2 rows of 8 */}
                <div className="grid grid-cols-8 gap-1">
                  {Array.from({length:16}).map((_,i)=>{
                    const key=`pad_${i+1}`;
                    const cfg=padSettings[key]??DEFAULT_PAD_SETTING;
                    const t=tracks[i];
                    const hasS=t?.layers?.length>0;
                    const vol=cfg.volume; // -40 to 6
                    const pct=Math.round((vol+40)/46*100);
                    const col=PAD_HEX[i];
                    const isMuted=t?.muted??false;
                    return (
                      <div key={i} className="flex flex-col items-center gap-0.5" style={{opacity:hasS?1:0.3}}>
                        <div className="relative w-full rounded overflow-hidden cursor-pointer" style={{height:'32px',background:'#050a05',border:`1px solid ${hasS?col+'44':'#0e1e0e'}`}}>
                          <div className="absolute bottom-0 left-0 right-0 rounded transition-all" style={{height:`${pct}%`,background:`linear-gradient(180deg,${col}cc 0%,${col}44 100%)`,boxShadow:`0 0 4px ${col}44`}} />
                          <input type="range" min={-40} max={6} step={1} value={vol}
                            onChange={e=>{const v=Number(e.target.value);setPadSettings(ps=>({...ps,[key]:{...(ps[key]??DEFAULT_PAD_SETTING),volume:v}}))}
                          } className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" style={{writingMode:'vertical-lr',direction:'rtl'}} />
                        </div>
                        <button onClick={()=>toggleMute(i)} className="font-mono rounded" style={{fontSize:'5px',color:isMuted?'#ff4444':col+'88',background:isMuted?'#2a0a0a':'transparent',lineHeight:'10px',padding:'0 2px',border:isMuted?'1px solid #5a1a1a':'1px solid transparent'}}>{i+1}</button>
                      </div>
                    );
                  })}
                </div>
                {/* Pan strip */}
                <div className="grid grid-cols-8 gap-1 mt-0.5">
                  {Array.from({length:16}).map((_,i)=>{
                    const key=`pad_${i+1}`;
                    const cfg=padSettings[key]??DEFAULT_PAD_SETTING;
                    const pan=cfg.pan??0; // -1 to 1
                    const col=PAD_HEX[i];
                    const panPct=(pan+1)/2*100;
                    return (
                      <div key={i} className="relative h-1.5 rounded overflow-hidden" style={{background:'#050a05',border:`1px solid #0e1e0e`}}>
                        <div className="absolute top-0 bottom-0 rounded" style={{left:`${Math.min(panPct,50)}%`,right:`${panPct>50?0:100-panPct}%`,background:col+'88'}} />
                        <div className="absolute top-0 bottom-0 w-px" style={{left:'50%',background:'#1a3a1a'}} />
                        <input type="range" min={-1} max={1} step={0.05} value={pan}
                          onChange={e=>{const v=Number(e.target.value);setPadSettings(ps=>({...ps,[key]:{...(ps[key]??DEFAULT_PAD_SETTING),pan:v}}))}}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full" />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between mt-0.5">
                  <span className="font-mono text-[6px]" style={{color:'#1a3a1a'}}>VOL ↕</span>
                  <span className="font-mono text-[6px]" style={{color:'#1a3a1a'}}>PAN ↔</span>
                </div>
              </div>
            )}
            {lcdSubTab === 'SYNC' && (
              <div className="relative z-20 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[8px] font-bold tracking-widest" style={{color:'#1a5a2a'}}>SYNC / MIDI / CLOCK</span>
                  <div className={`w-2 h-2 rounded-full ${midiSync?'bg-[#00ff88] shadow-[0_0_6px_#00ff88]':'bg-[#1a3a1a]'}`} />
                </div>
                {/* BPM + tap display */}
                <div className="flex items-center gap-3 py-1 px-2 rounded" style={{background:'#050a05',border:'1px solid #0e1e0e'}}>
                  <span className="font-mono text-2xl font-black" style={{color:'#00ff88',textShadow:'0 0 12px rgba(0,255,136,0.5)',fontVariantNumeric:'tabular-nums'}}>{String(bpm).padStart(3,'0')}</span>
                  <span className="font-mono text-[9px]" style={{color:'#1a5a2a'}}>BPM</span>
                  <div className="flex-1" />
                  <button onClick={handleTapTempo} className="font-mono text-[8px] font-black px-3 py-1.5 rounded transition-all active:scale-90" style={{background:'linear-gradient(180deg,#1a2e1a 0%,#0e1e0e 100%)',border:'1px solid #2a5a2a',color:'#00cc66',boxShadow:'inset 0 1px 0 rgba(255,255,255,0.05)'}}>TAP</button>
                </div>
                {/* Swing */}
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[8px] w-12" style={{color:'#1a5a2a'}}>SWING</span>
                  <div className="flex-1 relative h-2 rounded" style={{background:'#050a05',border:'1px solid #0e1e0e'}}>
                    <div className="absolute top-0 bottom-0 left-0 rounded" style={{width:`${swing/60*100}%`,background:'linear-gradient(90deg,#00ff88,#00cc66)'}} />
                    <input type="range" min={0} max={60} step={1} value={swing} onChange={e=>setSwing(Number(e.target.value))} className="absolute inset-0 opacity-0 cursor-pointer w-full" />
                  </div>
                  <span className="font-mono text-[8px] font-bold w-6 text-right" style={{color:'#00ff88'}}>{swing}%</span>
                </div>
                {/* MIDI info */}
                <div className="grid grid-cols-2 gap-1.5">
                  {[['DEVICE',activeMidiPort],['INPUTS',midiInputs.length.toString()],['STEP',seqStepCount.toString()],['PAT',`${activePatternIndex+1}/8`]].map(([k,v])=>(
                    <div key={k} className="flex items-center gap-1 px-2 py-1 rounded" style={{background:'#050a05',border:'1px solid #0e1e0e'}}>
                      <span className="font-mono text-[7px]" style={{color:'#1a4a1a'}}>{k}</span>
                      <span className="font-mono text-[8px] font-bold flex-1 text-right truncate" style={{color:'#00cc66'}}>{v}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-1">
                  <button onClick={()=>setMidiSync(s=>!s)} className="flex-1 py-1 rounded font-mono text-[7px] font-black transition-all" style={{background:midiSync?'#0a1e0a':'#0a0a0a',border:`1px solid ${midiSync?'#2a5a2a':'#1a1a2a'}`,color:midiSync?'#00ff88':'#2a3a2a'}}>MIDI SYNC {midiSync?'ON':'OFF'}</button>
                  <button onClick={()=>{Tone.getTransport().stop();setCurrentStep(-1);setIsPlaying(false);}} className="flex-1 py-1 rounded font-mono text-[7px] font-black transition-all active:scale-95" style={{background:'#1a0a0a',border:'1px solid #3a1a1a',color:'#ff4444'}}>RESET POS</button>
                </div>
              </div>
            )}
            {lcdSubTab === 'EDIT' && (
              <div className="relative z-20 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-mono text-[8px] font-bold tracking-widest" style={{color:'#1a5a2a'}}>SAMPLE EDIT — PAD {selectedPadIndex+1}</span>
                  <span className="font-mono text-[8px]" style={{color:'#1a4a1a'}}>{tracks[selectedPadIndex]?.name??'NO SAMPLE'}</span>
                </div>
                {/* Mini waveform — pro dual layer */}
                <div className="relative rounded overflow-hidden" style={{height:'36px',background:'#050a05',border:'1px solid #0e2a0e'}}>
                  {waveformPeaks[selectedPadIndex]?.length>0?(
                    <svg width="100%" height="100%" preserveAspectRatio="none" viewBox={`0 0 ${waveformPeaks[selectedPadIndex].length} 36`}>
                      <defs>
                        <linearGradient id={`lcdWv${selectedPadIndex}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.7"/>
                          <stop offset="100%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.15"/>
                        </linearGradient>
                      </defs>
                      {/* Peak */}
                      {waveformPeaks[selectedPadIndex].map((p,xi)=>(
                        <rect key={xi} x={xi} y={(1-p)*18} width="1" height={p*36} fill={`url(#lcdWv${selectedPadIndex})`} />
                      ))}
                      {/* RMS overlay */}
                      {(waveformRms[selectedPadIndex]??[]).map((r,xi)=>(
                        <rect key={`r${xi}`} x={xi} y={18-r*15} width="0.8" height={r*30} fill={PAD_HEX[selectedPadIndex]} opacity="0.9" />
                      ))}
                      {/* Zero line */}
                      <line x1={0} y1={18} x2={waveformPeaks[selectedPadIndex].length} y2={18} stroke="rgba(0,255,136,0.1)" strokeWidth="0.5"/>
                      {/* loop region */}
                      {loopRegion[selectedPadIndex] && (
                        <rect x={loopRegion[selectedPadIndex].start*(waveformPeaks[selectedPadIndex].length)} y={0}
                          width={(loopRegion[selectedPadIndex].end-loopRegion[selectedPadIndex].start)*(waveformPeaks[selectedPadIndex].length)} height={36}
                          fill="rgba(0,255,136,0.12)" stroke="#00ff88" strokeWidth="0.5" />
                      )}
                      {/* hot cues */}
                      {(hotCues[selectedPadIndex]??[]).map((cue,ci)=>(
                        <line key={ci} x1={cue*waveformPeaks[selectedPadIndex].length} y1={0} x2={cue*waveformPeaks[selectedPadIndex].length} y2={36} stroke={PAD_HEX[ci%16]} strokeWidth="1.5" />
                      ))}
                    </svg>
                  ):(
                    <div className="flex items-center justify-center h-full font-mono text-[8px]" style={{color:'#1a3a1a'}}>NO SAMPLE</div>
                  )}
                </div>
                {/* Start/end trim */}
                <div className="grid grid-cols-2 gap-1.5">
                  {(['start','end'] as const).map(param=>{
                    const key=`pad_${selectedPadIndex+1}`;
                    const cfg=padSettings[key]??DEFAULT_PAD_SETTING;
                    const val=cfg[param];
                    return (
                      <div key={param} className="flex items-center gap-1">
                        <span className="font-mono text-[7px] w-7 uppercase font-bold" style={{color:'#1a4a1a'}}>{param}</span>
                        <input type="range" min={0} max={100} step={1} value={val}
                          onChange={e=>{const v=Number(e.target.value);setPadSettings(ps=>({...ps,[key]:{...(ps[key]??DEFAULT_PAD_SETTING),[param]:v}}))}}
                          className="flex-1 h-1 cursor-pointer" style={{accentColor:PAD_HEX[selectedPadIndex]}} />
                        <span className="font-mono text-[7px] w-6 text-right font-bold" style={{color:'#00cc66'}}>{val}%</span>
                      </div>
                    );
                  })}
                </div>
                {/* Serato-style quick actions */}
                <div className="grid grid-cols-4 gap-1">
                  {/* Hot cue set */}
                  {Array.from({length:4}).map((_,ci)=>{
                    const cues=hotCues[selectedPadIndex]??[];
                    const hasCue=cues[ci]!==undefined;
                    const cueColors=['#ff4444','#ffaa00','#00ff88','#4488ff'];
                    return (
                      <button key={ci}
                        onClick={()=>{
                          if(hasCue){setHotCues(h=>{const n={...h};const arr=[...(n[selectedPadIndex]??[])];arr.splice(ci,1);n[selectedPadIndex]=arr;return n;});}
                          else{
                            // set cue at middle by default — user can drag in chop panel
                            setHotCues(h=>{const n={...h};const arr=[...(n[selectedPadIndex]??[])];arr[ci]=ci*0.25+0.125;n[selectedPadIndex]=arr;return n;});
                          }
                        }}
                        className="py-1 rounded font-mono text-[7px] font-black transition-all active:scale-90"
                        style={{background:hasCue?cueColors[ci]+'22':'#050a05',color:hasCue?cueColors[ci]:'#1a3a1a',border:`1px solid ${hasCue?cueColors[ci]+'66':'#0e1e0e'}`}}>
                        {hasCue?`C${ci+1}`:`+C${ci+1}`}
                      </button>
                    );
                  })}
                </div>
                {/* Loop region set */}
                <div className="flex gap-1">
                  <button onClick={()=>setLoopRegion(r=>({...r,[selectedPadIndex]:{start:0.25,end:0.75}}))} className="flex-1 py-1 rounded font-mono text-[7px] font-black" style={{background:'#0a1e0a',border:'1px solid #1a3a1a',color:'#00cc66'}}>SET LOOP</button>
                  <button onClick={()=>setLoopRegion(r=>{const n={...r};delete n[selectedPadIndex];return n;})} className="flex-1 py-1 rounded font-mono text-[7px] font-black" style={{background:'#1a0a0a',border:'1px solid #3a1a1a',color:'#ff5555'}}>CLR LOOP</button>
                  <button onClick={()=>setShowChopPanel(true)} className="flex-1 py-1 rounded font-mono text-[7px] font-black" style={{background:'#1a1a0a',border:'1px solid #3a3a1a',color:'#ffaa44'}}>✂ CHOP</button>
                </div>
              </div>
            )}
            {lcdSubTab === 'AI' && (
              <div className="relative z-20 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] tracking-widest" style={{ color: '#1a6a2a' }}>AI BEAT GENERATOR</span>
                  <div className="flex gap-0.5">
                    {['TRAP','LOFI','DRILL','TECHNO','JAZZ'].map(genre=>(
                      <button key={genre} onClick={()=>setAiPrompt(genre.toLowerCase()+' beat')}
                        className="text-[7px] font-mono px-1 py-px rounded transition-all"
                        style={{ background: '#0a1a0a', border: '1px solid #1a3a1a', color: '#2a7a3a' }}>{genre}</button>
                    ))}
                  </div>
                </div>
                <input type="text" value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)}
                  onKeyDown={e=>e.key==='Enter'&&!aiLoading&&aiPrompt.trim()&&handleAIGenerate()}
                  placeholder="heavy trap beat, bouncy hi-hats..."
                  className="w-full rounded px-2 py-1.5 font-mono text-xs focus:outline-none"
                  style={{ background: '#0a1a0a', border: '1px solid #1a4a1a', color: '#00ff88', caretColor: '#00ff88' }} />
                <div className="flex gap-1.5">
                  <button onClick={()=>handleAIGenerate()} disabled={aiLoading||!aiPrompt.trim()}
                    className="flex-1 py-1.5 rounded font-mono text-xs font-bold transition-all disabled:opacity-40"
                    style={{ background: aiLoading ? '#0a1a0a' : '#003a00', border: `1px solid ${aiLoading?'#1a3a1a':'#00aa44'}`, color: '#00ff88' }}>
                    {aiLoading ? '⟳ GENERATING...' : '⚡ GENERATE BEAT'}
                  </button>
                  <button onClick={()=>handleAIGenerate(undefined, (activePatternIndex+1)%8)} disabled={aiLoading||!aiPrompt.trim()}
                    className="px-2.5 py-1.5 rounded font-mono text-[9px] font-bold transition-all disabled:opacity-40"
                    style={{ background: '#0a1a0a', border: '1px solid #1a3a1a', color: '#2a7a3a' }}>+PAT</button>
                </div>
                {aiMessage && <div className="font-mono text-[9px] leading-tight" style={{ color: aiMessage.includes('fail') ? '#ff4444' : '#00cc66' }}>{aiMessage}</div>}
              </div>
            )}
            {lcdSubTab === 'LIBRARY' && (
              <div className="relative z-20 flex flex-col" style={{height:148}}>
                {/* Search + category row */}
                <div className="flex items-center gap-1 px-2 pt-2 pb-1 flex-shrink-0">
                  <input
                    type="text" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}
                    placeholder="SEARCH..."
                    className="flex-1 rounded px-2 py-1 font-mono text-[9px] focus:outline-none"
                    style={{background:'#0a1a0a',border:'1px solid #1a3a1a',color:'#00ff88',caretColor:'#00ff88'}} />
                  <div className="flex gap-px overflow-x-auto" style={{scrollbarWidth:'none'}}>
                    {categories.map(cat=>(
                      <button key={cat} onClick={()=>setSelectedCategory(cat)}
                        className="flex-shrink-0 px-1.5 py-0.5 rounded font-mono text-[7px] font-bold transition-all"
                        style={{background:selectedCategory===cat?'#003a00':'#0a1a0a',color:selectedCategory===cat?'#00ff88':'#2a5a2a',border:`1px solid ${selectedCategory===cat?'#00aa44':'#1a3a1a'}`}}>
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Sample list */}
                <div className="flex-1 overflow-y-auto px-2 pb-2" style={{scrollbarWidth:'thin',scrollbarColor:'#1a3a1a transparent'}}>
                  {filteredSamples.length === 0 ? (
                    <div className="flex items-center justify-center h-full font-mono text-[9px]" style={{color:'#1a3a1a'}}>NO SAMPLES FOUND</div>
                  ) : filteredSamples.map(sample=>(
                    <div key={sample.id}
                      className="flex items-center gap-1 px-2 py-1 rounded mb-px transition-all cursor-pointer group"
                      style={{background:'transparent',border:'1px solid transparent'}}
                      onMouseEnter={e=>{(e.currentTarget as HTMLDivElement).style.background='#0a1e0a';(e.currentTarget as HTMLDivElement).style.borderColor='#1a3a1a'}}
                      onMouseLeave={e=>{(e.currentTarget as HTMLDivElement).style.background='transparent';(e.currentTarget as HTMLDivElement).style.borderColor='transparent'}}>
                      {/* Preview button */}
                      <button
                        onClick={e=>{e.stopPropagation();auditionSample(sample.url);}}
                        className="flex-shrink-0 w-5 h-5 rounded flex items-center justify-center transition-all active:scale-90"
                        style={{background:'#0a1a0a',border:'1px solid #1a4a1a',color:'#2a8a4a'}}>
                        <span className="text-[8px]">▶</span>
                      </button>
                      {/* Name + category */}
                      <div className="flex-1 min-w-0">
                        <div className="font-mono text-[9px] font-bold truncate" style={{color:'#00cc66'}}>{sample.name}</div>
                        <div className="font-mono text-[7px]" style={{color:'#1a5a2a'}}>{sample.category}</div>
                      </div>
                      {/* Assign to pad button */}
                      <button
                        onClick={e=>{e.stopPropagation();addTrackSample(selectedPadIndex, sample, true);}}
                        className="flex-shrink-0 px-2 py-0.5 rounded font-mono text-[7px] font-black transition-all active:scale-95"
                        style={{background:'#003a00',color:'#00ff88',border:'1px solid #00aa44',boxShadow:'0 0 4px rgba(0,255,136,0.2)'}}>
                        +P{selectedPadIndex+1}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>

        {/* ── PAD GRID 4×4 ── */}
        <motion.div ref={padGridRef} className="rounded-xl p-2.5" style={{ background: 'linear-gradient(180deg,#161618 0%,#0f0f12 100%)', border: '1px solid #2a2a38', boxShadow: '0 8px 24px rgba(0,0,0,0.6),inset 0 1px 0 rgba(255,255,255,0.03)' }}
          initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:0.38,delay:0.22}}>
          {/* Hidden file inputs per pad */}
          {Array.from({length:16}).map((_,i)=>(
            <input key={i} type="file" accept="audio/*" className="hidden"
              ref={el=>{fileInputRefs.current[i]=el;}}
              onChange={e=>{const f=e.target.files?.[0];if(f)handleLocalSampleUpload(f,i);e.target.value='';}} />
          ))}
          <motion.div className="grid grid-cols-4 gap-2"
            variants={{visible:{transition:{staggerChildren:0.03,delayChildren:0.05}}}}
            initial="hidden" animate="visible">
            {Array.from({length:16}).map((_,i)=>{
              const track=tracks[i];
              const isActive=activePadIndices.has(i);
              const isMuted=track?.muted??false;
              const isSelected=selectedPadIndex===i;
              const isCurrent=isPlaying&&currentStep===i%seqStepCount;
              const color=PAD_HEX[i];
              const hasPattern=(patterns[activePatternIndex]?.[i]??[]).some(Boolean);
              const hasLayer=track?.layers?.length>0;
              const padMode=(padSettings[`pad_${i+1}`]??DEFAULT_PAD_SETTING).playMode;
              const isReversed = reversedPads.has(`pad_${i+1}`);
              const isRepeat = noteRepeatPad === i;
              return (
                <motion.div key={i}
                  className="relative cursor-pointer overflow-hidden flex flex-col"
                  variants={{hidden:{opacity:0,scale:0.75,y:8},visible:{opacity:1,scale:1,y:0,transition:{type:'spring',damping:18,stiffness:280}}}}
                  animate={isActive && settings.padFlash
                    ? { scale: [1, 0.88, 1.04, 1], boxShadow: [`0 0 24px ${color}66`, `0 0 40px ${color}cc`, `0 0 24px ${color}66`] }
                    : { scale: 1 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  style={{
                    aspectRatio:'1', borderRadius:'10px', touchAction:'none',
                    background: isActive
                      ? `radial-gradient(circle at 40% 35%,${color}ee 0%,${color}88 60%,${color}44 100%)`
                      : isMuted ? '#111114'
                      : isCurrent ? `linear-gradient(135deg,${color}22 0%,${color}11 100%)`
                      : 'linear-gradient(135deg,#1e1e26 0%,#151518 100%)',
                    border: isSelected ? `2px solid ${color}` : isActive ? `2px solid ${color}` : `1px solid ${isCurrent?color+'66':'#2a2a36'}`,
                    boxShadow: isActive
                      ? `0 0 24px ${color}66,inset 0 1px 0 rgba(255,255,255,0.15),inset 0 -2px 4px rgba(0,0,0,0.3)`
                      : isSelected
                      ? `0 0 12px ${color}33,inset 0 1px 0 rgba(255,255,255,0.04)`
                      : 'inset 0 2px 4px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.02)',
                  } as React.CSSProperties}
                  onPointerDown={e => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelectedPadIndex(i);
                    if (track && hasLayer) { playPad(track.id, i); haptic(12); }
                    // Long press → inspector
                    const t = setTimeout(() => {
                      haptic([8,40,8]);
                      setShowPadInspector(true);
                    }, 500);
                    (e.currentTarget as HTMLElement).dataset.lpTimer = String(t);
                  }}
                  onPointerUp={e => {
                    const t = (e.currentTarget as HTMLElement).dataset.lpTimer;
                    if (t) clearTimeout(Number(t));
                    // Double-tap → mute toggle
                    const now = Date.now();
                    const last = padLastTap.current[i] ?? 0;
                    if (now - last < 300) { toggleMute(i); haptic([8,8]); }
                    padLastTap.current[i] = now;
                  }}
                  onPointerLeave={e => {
                    const t = (e.currentTarget as HTMLElement).dataset.lpTimer;
                    if (t) clearTimeout(Number(t));
                  }}
                  onDragOver={e=>{e.preventDefault();setDragoverPadIndex(i);}}
                  onDragLeave={()=>setDragoverPadIndex(null)}
                  onDrop={e=>{e.preventDefault();setDragoverPadIndex(null);const f=e.dataTransfer.files[0];if(f)handleLocalSampleUpload(f,i);}}>
                  {/* LED corner indicator */}
                  <motion.div className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                    animate={isActive ? { backgroundColor: '#ffffff', boxShadow: [`0 0 8px ${color}`, `0 0 4px #fff`] } : isCurrent ? { backgroundColor: color, boxShadow: `0 0 4px ${color}` } : { backgroundColor: hasPattern ? `${color}88` : '#1e1e28', boxShadow: 'none' }}
                    transition={{ duration: 0.08 }} />
                  {/* Mute indicator */}
                  {isMuted && <div className="absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-[#ff3333]" style={{ boxShadow: '0 0 4px #ff3333' }} />}
                  {/* Reversed indicator */}
                  {isReversed && <div className="absolute top-1.5 left-4 font-mono text-[7px]" style={{color:color+'99'}}>⟵</div>}
                  {/* Note repeat indicator */}
                  {isRepeat && <motion.div className="absolute inset-0 rounded-[8px] border-2 pointer-events-none" style={{borderColor:color}} animate={{opacity:[1,0.4,1]}} transition={{duration:0.3,repeat:Infinity}} />}
                  {/* Pad number — engraved look */}
                  <div className="absolute top-1.5 left-2 font-mono text-[9px] font-black"
                    style={{ color: isActive ? 'rgba(255,255,255,0.9)' : `${color}60`, textShadow: `0 1px 0 rgba(0,0,0,0.8)` }}>{i+1}</div>
                  {/* Main content area */}
                  <div className="flex-1 flex flex-col items-center justify-center pt-4 pb-1 px-1">
                    {hasLayer ? (
                      <div className="text-center font-mono font-bold leading-tight"
                        style={{ fontSize: '8px', color: isMuted ? '#3a3a44' : isActive ? '#fff' : color, textShadow: isActive ? `0 0 8px ${color}` : 'none', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {track.name.length>9?track.name.slice(0,9)+'…':track.name}
                      </div>
                    ) : (
                      <button
                        className="flex flex-col items-center gap-0.5 opacity-40 hover:opacity-80 transition-opacity"
                        onClick={e=>{e.stopPropagation();fileInputRefs.current[i]?.click();setSelectedPadIndex(i);}}>
                        <div className="text-[14px]" style={{ color }}>+</div>
                        <div className="font-mono text-[7px]" style={{ color }}>LOAD</div>
                      </button>
                    )}
                  </div>
                  {/* Bottom controls */}
                  <div className="flex items-center justify-between px-1 pb-1 gap-0.5">
                    <button className="font-mono text-[6px] px-1 py-0.5 rounded transition-all"
                      style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.06)', color: padMode==='full'?color:'#444' }}
                      onClick={e=>{e.stopPropagation();setPadSettings(ps=>{const k=`pad_${i+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,playMode:cur.playMode==='oneshot'?'full':'oneshot'}};});}}>
                      {padMode==='full'?'FULL':'1SHT'}
                    </button>
                    <button className="font-mono text-[6px] px-1 py-0.5 rounded transition-all"
                      style={{ background: isReversed?`${color}22`:'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.06)', color: isReversed?color:'#555' }}
                      onClick={e=>{e.stopPropagation();reverseSample(i);}}>
                      REV
                    </button>
                    <button className="font-mono text-[6px] px-1 py-0.5 rounded transition-all"
                      style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.06)', color: '#555' }}
                      onMouseDown={e=>{e.stopPropagation();if(hasLayer){startNoteRepeat(i);}}}
                      onMouseUp={e=>{e.stopPropagation();stopNoteRepeat();}}
                      onMouseLeave={()=>stopNoteRepeat()}
                      onTouchStart={e=>{e.stopPropagation();if(hasLayer)startNoteRepeat(i);}}
                      onTouchEnd={e=>{e.stopPropagation();stopNoteRepeat();}}>
                      RPT
                    </button>
                    <button className="font-mono text-[6px] px-1 py-0.5 rounded transition-all"
                      style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.06)', color: '#555' }}
                      onClick={e=>{e.stopPropagation();setSelectedPadIndex(i);setShowPadInspector(true);}}>⋮</button>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
          {/* Touch swipe hint */}
          <div className="flex items-center justify-center gap-1 pt-1 pb-0.5 pointer-events-none">
            <span className="font-mono text-[7px] tracking-widest" style={{color:'#2a2a3a'}}>↑ SEQ</span>
            <span className="font-mono text-[7px]" style={{color:'#1e1e2a'}}>·</span>
            <span className="font-mono text-[7px] tracking-widest" style={{color:'#2a2a3a'}}>HOLD=INSPECT</span>
            <span className="font-mono text-[7px]" style={{color:'#1e1e2a'}}>·</span>
            <span className="font-mono text-[7px] tracking-widest" style={{color:'#2a2a3a'}}>2×TAP=MUTE</span>
          </div>
        </motion.div>

        {/* ── SLIDERS + PATTERN BANK ── */}
        <motion.div className="rounded-xl px-3 py-2.5 flex flex-col gap-2" style={{ background: 'linear-gradient(180deg,#161618 0%,#0f0f12 100%)', border: '1px solid #2a2a38', boxShadow: '0 4px 16px rgba(0,0,0,0.5),inset 0 1px 0 rgba(255,255,255,0.03)' }}
          initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{duration:0.4,delay:0.32}}>
          {/* BPM Fader */}
          <HwFader label="BPM" min={60} max={200} step={1} value={bpm} onChange={setBpm} display={`${bpm}`} color="#00ff88" />
          {/* VOL Fader */}
          <HwFader label="VOL" min={-40} max={0} step={1} value={volume} onChange={setVolume} display={`${volume}dB`} color="#88ccff" />
          {/* SWING Fader */}
          <HwFader label="SWING" min={0} max={60} step={1} value={swing} onChange={setSwing} display={`${swing}%`} color="#ffaa44" />
          {/* Pattern bank */}
          <div className="flex items-center gap-1.5 pt-1">
            <span className="font-mono text-[9px] font-bold tracking-widest mr-1" style={{ color: '#3a3a4a' }}>PATTERN</span>
            {Array.from({length:8}).map((_,i)=>{
              const hasNotes=patterns[i]?.some(row=>row.some(Boolean));
              return (
                <motion.button key={i} onClick={()=>setActivePatternIndex(i)}
                  className="flex-1 h-7 rounded font-mono text-[10px] font-black"
                  whileTap={{scale:0.85}}
                  style={{
                    background: activePatternIndex===i ? 'linear-gradient(180deg,#00cc66 0%,#008844 100%)' : hasNotes ? 'linear-gradient(180deg,#1a2a1a 0%,#111811 100%)' : 'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',
                    border: `1px solid ${activePatternIndex===i?'#00ff88':hasNotes?'#2a4a2a':'#2a2a38'}`,
                    color: activePatternIndex===i ? '#000' : hasNotes ? '#00aa44' : '#333344',
                    boxShadow: activePatternIndex===i ? '0 0 8px rgba(0,255,136,0.3),inset 0 1px 0 rgba(255,255,255,0.2)' : 'inset 0 2px 4px rgba(0,0,0,0.4)',
                  }}>{i+1}</motion.button>
              );
            })}
            <button onClick={()=>setIsPatternChaining(p=>!p)}
              className="w-7 h-7 rounded font-mono text-[8px] font-black transition-all"
              style={{ background: isPatternChaining ? '#1a2a1a' : '#111118', border: `1px solid ${isPatternChaining?'#00aa44':'#2a2a38'}`, color: isPatternChaining?'#00ff88':'#333344' }}>
              ⛓
            </button>
          </div>
          {/* Action buttons row */}
          <div className="flex gap-1.5 pt-0.5">
            <motion.button onClick={()=>setShowChopPanel(true)}
              className="flex-1 py-1.5 rounded font-mono text-[9px] font-bold tracking-wider transition-all active:scale-95"
              style={{ background: 'linear-gradient(180deg,#1a1a2a 0%,#111120 100%)', border: '1px solid #3a3a5a', color: '#8888cc', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)' }}
              whileTap={{scale:0.88}}>
              ✂ CHOP
            </motion.button>
            <motion.button onClick={()=>setShowSequencer(true)}
              className="flex-1 py-1.5 rounded font-mono text-[9px] font-bold tracking-wider transition-all active:scale-95"
              style={{ background: showSequencer ? 'linear-gradient(180deg,#1a2a1a 0%,#0e1e0e 100%)' : 'linear-gradient(180deg,#1a1a2a 0%,#111120 100%)', border: `1px solid ${showSequencer?'#2a5a2a':'#3a3a5a'}`, color: showSequencer?'#00ff88':'#8888cc', boxShadow: showSequencer?'0 0 8px rgba(0,255,136,0.2)':'inset 0 1px 0 rgba(255,255,255,0.04)' }}
              whileTap={{scale:0.88}}>
              ▦ SEQ
            </motion.button>
            <motion.button onClick={()=>{setSelectedPadIndex(selectedPadIndex);setShowPadInspector(true);}}
              className="flex-1 py-1.5 rounded font-mono text-[9px] font-bold tracking-wider transition-all active:scale-95"
              style={{ background: 'linear-gradient(180deg,#1a1a2a 0%,#111120 100%)', border: '1px solid #3a3a5a', color: '#8888cc', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)' }}
              whileTap={{scale:0.88}}>
              ⚙ PAD {selectedPadIndex+1}
            </motion.button>
            <motion.button onClick={()=>toggleMute(selectedPadIndex)}
              className="flex-1 py-1.5 rounded font-mono text-[9px] font-bold tracking-wider transition-all active:scale-95"
              style={{ background: tracks[selectedPadIndex]?.muted ? 'linear-gradient(180deg,#2a0a0a 0%,#1a0808 100%)' : 'linear-gradient(180deg,#1a1a2a 0%,#111120 100%)', border: `1px solid ${tracks[selectedPadIndex]?.muted?'#5a2a2a':'#3a3a5a'}`, color: tracks[selectedPadIndex]?.muted?'#ff4444':'#8888cc' }}
              whileTap={{scale:0.88}}>
              {tracks[selectedPadIndex]?.muted ? '🔇 MUTED' : '🔊 MUTE'}
            </motion.button>
            <motion.button onClick={handleTapTempo}
              className="flex-1 py-1.5 rounded font-mono text-[9px] font-bold tracking-wider transition-all active:scale-95"
              style={{ background: 'linear-gradient(180deg,#1a1a2a 0%,#111120 100%)', border: '1px solid #3a3a5a', color: '#8888cc', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)' }}
              whileTap={{scale:0.88}}>
              TAP
            </motion.button>
          </div>
        </motion.div>
      </div>

      {/* ── PROJECT MANAGER MODAL ── */}
      <AnimatePresence>
      {showProjectManager && (
        <motion.div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-end justify-center"
          initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
          onClick={e=>{if(e.target===e.currentTarget)setShowProjectManager(false);}}>
          <motion.div className="w-full max-w-sm mb-4 mx-4 rounded-2xl overflow-hidden shadow-[0_-8px_40px_rgba(0,0,0,0.9)]"
            style={{background:'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',border:'1px solid #2a2a38'}}
            initial={{y:60,opacity:0}} animate={{y:0,opacity:1}} exit={{y:60,opacity:0}} transition={{type:'spring',damping:28,stiffness:320}}>
            {/* Title bar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a38]"
              style={{background:'linear-gradient(180deg,#222232 0%,#1a1a28 100%)'}}>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-[#00ff88] shadow-[0_0_6px_#00ff88]" />
                <span className="text-[#00ff88] font-mono font-black text-xs tracking-[0.3em] uppercase">Projects</span>
              </div>
              <button onClick={()=>setShowProjectManager(false)}
                className="w-6 h-6 rounded-full flex items-center justify-center transition-all hover:bg-[#ff4444]/20"
                style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}>
                <span className="text-[10px] font-black">✕</span>
              </button>
            </div>
            <div className="p-4 space-y-3">
              {/* Save row */}
              <div className="flex gap-2">
                <input type="text" value={projectName} onChange={e=>setProjectName(e.target.value.toUpperCase())} placeholder="PROJECT NAME" maxLength={20}
                  className="flex-1 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none transition-all"
                  style={{background:'#0d0d14',border:'1px solid #2a2a3a',color:'#00ff88',caretColor:'#00ff88'}}
                  onFocus={e=>{e.target.style.borderColor='#00ff88';e.target.style.boxShadow='0 0 0 2px rgba(0,255,136,0.1)'}}
                  onBlur={e=>{e.target.style.borderColor='#2a2a3a';e.target.style.boxShadow='none'}} />
                <button onClick={()=>saveProject(projectName)}
                  className="px-4 py-2 rounded-lg font-mono text-xs font-black tracking-wider transition-all active:scale-95"
                  style={{background:'linear-gradient(180deg,#00ff88 0%,#00cc66 100%)',color:'#000',boxShadow:'0 2px 8px rgba(0,255,136,0.3),inset 0 1px 0 rgba(255,255,255,0.2)'}}>
                  SAVE
                </button>
              </div>
              {/* Project list */}
              {savedProjects.length === 0 ? (
                <div className="py-6 text-center font-mono text-[10px]" style={{color:'#333344'}}>NO SAVED PROJECTS</div>
              ) : (
                <div className="flex flex-col gap-1 max-h-44 overflow-y-auto pr-1" style={{scrollbarWidth:'thin',scrollbarColor:'#2a2a3a transparent'}}>
                  {savedProjects.map(name=>(
                    <div key={name} className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all hover:border-[#3a3a4e]"
                      style={{background:'#0d0d14',border:'1px solid #1e1e2e'}}>
                      <span className="flex-1 font-mono text-xs truncate" style={{color:'#00ff88'}}>{name}</span>
                      <button onClick={()=>loadProject(name)}
                        className="text-[9px] font-mono font-black px-2 py-1 rounded transition-all active:scale-95 hover:brightness-110"
                        style={{background:'#0a2a1a',color:'#00ff88',border:'1px solid #1a4a2a'}}>LOAD</button>
                      <button onClick={()=>deleteProject(name)}
                        className="text-[9px] font-mono font-black px-2 py-1 rounded transition-all active:scale-95 hover:brightness-110"
                        style={{background:'#2a0a0a',color:'#ff4444',border:'1px solid #4a1a1a'}}>DEL</button>
                    </div>
                  ))}
                </div>
              )}
              {/* Footer actions */}
              <div className="flex gap-2 pt-1 border-t border-[#1e1e2e]">
                <button onClick={exportProject}
                  className="flex-1 py-2 rounded-lg font-mono text-[9px] font-black tracking-wider transition-all active:scale-95 hover:border-[#444455]"
                  style={{background:'#0d0d14',color:'#888899',border:'1px solid #2a2a3a'}}>
                  EXPORT JSON
                </button>
                <label className="flex-1 py-2 rounded-lg font-mono text-[9px] font-black tracking-wider transition-all active:scale-95 hover:border-[#444455] text-center cursor-pointer"
                  style={{background:'#0d0d14',color:'#888899',border:'1px solid #2a2a3a'}}>
                  IMPORT JSON
                  <input type="file" accept=".json" className="hidden" onChange={e=>{
                    const f=e.target.files?.[0]; if(!f) return;
                    const r=new FileReader(); r.onload=ev=>{
                      try{const d=JSON.parse(ev.target?.result as string);
                        if(d.patterns)setPatterns(d.patterns);
                        if(d.bpm)setBpm(d.bpm); if(d.swing!==undefined)setSwing(d.swing);
                        if(d.volume!==undefined)setVolume(d.volume);
                        if(d.seqStepCount)setSeqStepCount(d.seqStepCount);
                        if(d.padSettings)setPadSettings(d.padSettings);
                        if(d.name)setProjectName(d.name);
                        setAiMessage('Imported: '+d.name); setShowProjectManager(false);
                      }catch{setAiMessage('Import failed.');}
                    }; r.readAsText(f);
                  }} />
                </label>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ── SEQUENCER MODAL ── */}
      <AnimatePresence>
      {showSequencer && (
        <motion.div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-end justify-center"
          initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
          onClick={e=>{if(e.target===e.currentTarget)setShowSequencer(false);}}>
          <motion.div className="w-full max-w-2xl rounded-t-2xl overflow-hidden shadow-[0_-8px_40px_rgba(0,0,0,0.9)]"
            style={{background:'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',border:'1px solid #2a2a38',borderBottom:'none'}}
            initial={{y:80,opacity:0}} animate={{y:0,opacity:1}} exit={{y:80,opacity:0}} transition={{type:'spring',damping:28,stiffness:300}}>
            {/* Title bar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a38]"
              style={{background:'linear-gradient(180deg,#222232 0%,#1a1a28 100%)'}}>
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-[#4488ff] shadow-[0_0_6px_#4488ff]" />
                <span className="text-[#4488ff] font-mono font-black text-xs tracking-[0.3em] uppercase">Sequencer</span>
                <span className="font-mono text-[10px]" style={{color:'#00ff88'}}>{tracks[selectedPadIndex]?.name??'PAD '+(selectedPadIndex+1)}</span>
                <button
                  onClick={()=>setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,playMode:cur.playMode==='oneshot'?'full':'oneshot'}};})}
                  className="font-mono text-[8px] font-black px-2 py-0.5 rounded transition-all active:scale-95"
                  style={{background:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).playMode==='full'?'#00ff88':'#0d0d14',color:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).playMode==='full'?'#000':'#555566',border:`1px solid ${(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).playMode==='full'?'#00ff88':'#2a2a3a'}`}}>
                  {(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).playMode==='full'?'FULL':'1SHOT'}
                </button>
                <button onClick={()=>setSeqStepCount(s=>s===16?32:16)}
                  className="font-mono text-[8px] font-black px-2 py-0.5 rounded transition-all hover:border-[#4488ff]"
                  style={{background:'#0d0d14',color:'#888899',border:'1px solid #2a2a3a'}}>
                  {seqStepCount}ST
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={()=>setSeqVelocityMode(v=>!v)}
                  className="font-mono text-[8px] font-black px-2 py-1 rounded transition-all active:scale-95"
                  style={{background:seqVelocityMode?'#4488ff':'#0d0d14',color:seqVelocityMode?'#fff':'#555566',border:`1px solid ${seqVelocityMode?'#4488ff':'#2a2a3a'}`}}>
                  VEL
                </button>
                <button onClick={()=>setShowSequencer(false)}
                  className="w-6 h-6 rounded-full flex items-center justify-center transition-all hover:bg-[#ff4444]/20"
                  style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}>
                  <span className="text-[10px] font-black">✕</span>
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3">
              {/* Track tabs */}
              <div className="flex gap-0.5 overflow-x-auto pb-1" style={{scrollbarWidth:'none'}}>
                {tracks.slice(0,16).map((t,i)=>{
                  const color=PAD_HEX[i];
                  const hasNotes=(patterns[activePatternIndex]?.[i]??[]).some(Boolean);
                  return (
                    <button key={i} onClick={()=>setSelectedPadIndex(i)}
                      className="flex-shrink-0 px-2 py-1 rounded text-[7px] font-mono font-black transition-all active:scale-95"
                      style={{background:selectedPadIndex===i?color:hasNotes?`${color}22`:'#0d0d14',color:selectedPadIndex===i?'#000':hasNotes?color:'#444455',border:`1px solid ${selectedPadIndex===i?color:hasNotes?`${color}55`:'#1e1e2e'}`}}>
                      {t.name.substring(0,6)}
                    </button>
                  );
                })}
              </div>

              {/* Row actions */}
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[8px] font-black tracking-wider" style={{color:'#444455'}}>ROW</span>
                {(['COPY','PASTE','CLEAR'] as const).map(action=>(
                  <button key={action}
                    onClick={()=>{if(action==='COPY')copySeqRow(selectedPadIndex);else if(action==='PASTE')pasteSeqRow(selectedPadIndex);else clearSeqRow(selectedPadIndex);}}
                    disabled={action==='PASTE'&&!seqCopiedRow}
                    className="font-mono text-[7px] font-black px-2 py-1 rounded transition-all active:scale-95 disabled:opacity-30 hover:brightness-110"
                    style={{background:action==='CLEAR'?'#2a0a0a':'#0d0d14',color:action==='CLEAR'?'#ff4444':'#888899',border:`1px solid ${action==='CLEAR'?'#4a1a1a':'#2a2a3a'}`}}>
                    {action}
                  </button>
                ))}
                <div className="w-px h-4 mx-1" style={{background:'#2a2a3a'}} />
                <span className="font-mono text-[8px] font-black tracking-wider" style={{color:'#444455'}}>FILL</span>
                {(['full','half','quarter'] as const).map(f=>(
                  <button key={f} onClick={()=>fillSeqRow(selectedPadIndex,f)}
                    className="font-mono text-[7px] font-black px-2 py-1 rounded transition-all active:scale-95 hover:brightness-110 capitalize"
                    style={{background:'#0d0d14',color:'#888899',border:'1px solid #2a2a3a'}}>
                    {f}
                  </button>
                ))}
              </div>

              {/* Step grid */}
              <div className="grid gap-1 p-3 rounded-xl" style={{gridTemplateColumns:`repeat(${seqStepCount}, 1fr)`,background:'#0a0a10',border:'1px solid #1a1a28'}}>
                {Array.from({length:seqStepCount}).map((_,step)=>{
                  const isOn=patterns[activePatternIndex]?.[selectedPadIndex]?.[step]??false;
                  const isCurrent=isPlaying&&currentStep===step;
                  const color=PAD_HEX[selectedPadIndex];
                  const vel=(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).velocitySeq?.[step]??100;
                  const isGroupStart=step%4===0;

                  if(seqVelocityMode&&isOn){
                    return (
                      <div key={step} className="flex flex-col gap-0.5">
                        <div className="relative h-6 flex items-end rounded overflow-hidden" style={{background:`${color}15`,border:`1px solid ${isCurrent?'#4ade80':'#1e1e2e'}`}}>
                          <div className="w-full rounded-sm" style={{height:`${(vel/127)*100}%`,background:isCurrent?'#4ade80':color,boxShadow:isCurrent?'0 0 4px #4ade80':`0 0 3px ${color}88`}} />
                          <input type="range" min={1} max={127} value={vel} onChange={e=>updateVelocityStep(selectedPadIndex,step,Number(e.target.value))}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" style={{writingMode:'vertical-lr',direction:'rtl'}} />
                        </div>
                        <button onClick={()=>toggleStep(selectedPadIndex,step)} className="h-2.5 rounded-sm"
                          style={{background:isOn?color:'#1a1a22',border:`1px solid ${isCurrent?'#4ade80':'#1e1e2e'}`}} />
                      </div>
                    );
                  }

                  return (
                    <button key={step} onClick={()=>toggleStep(selectedPadIndex,step)}
                      className={`aspect-square rounded-sm transition-all active:scale-90 ${isGroupStart&&step>0?'ml-0.5':''}`}
                      style={{
                        background:isCurrent?'#00ff88':isOn?color:'#1a1a22',
                        border:`1px solid ${isCurrent?'#00ff88':isOn?`${color}88`:'#252530'}`,
                        boxShadow:isCurrent?`0 0 6px #00ff88`:isOn?`0 0 4px ${color}66,inset 0 1px 0 rgba(255,255,255,0.1)`:'inset 0 1px 0 rgba(255,255,255,0.02)',
                        opacity:isOn?(vel/127)*0.35+0.65:1
                      }} />
                  );
                })}
              </div>

              {/* Footer */}
              <div className="flex justify-between items-center pt-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[8px] font-black" style={{color:'#444455'}}>PATTERN</span>
                  <div className="flex gap-0.5">
                    {Array.from({length:8}).map((_,i)=>(
                      <button key={i} onClick={()=>setActivePatternIndex(i)}
                        className="w-5 h-5 rounded font-mono text-[7px] font-black transition-all active:scale-90"
                        style={{background:activePatternIndex===i?'#00ff88':'#0d0d14',color:activePatternIndex===i?'#000':'#444455',border:`1px solid ${activePatternIndex===i?'#00ff88':'#1e1e2e'}`,boxShadow:activePatternIndex===i?'0 0 6px rgba(0,255,136,0.4)':'none'}}>
                        {i+1}
                      </button>
                    ))}
                  </div>
                </div>
                <span className="font-mono text-[9px]" style={{color:'#00ff88'}}>
                  {(patterns[activePatternIndex]?.[selectedPadIndex]??[]).filter(Boolean).length}/{seqStepCount} ON
                  {seqCopiedRow?' · CLIPBOARD READY':''}
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ── PAD INSPECTOR MODAL ── */}
      <AnimatePresence>
      {showPadInspector && (
        <motion.div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-end justify-center"
          initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
          onClick={e=>{if(e.target===e.currentTarget)setShowPadInspector(false);}}>
          <motion.div className="w-full max-w-sm rounded-t-2xl overflow-hidden shadow-[0_-8px_40px_rgba(0,0,0,0.9)]"
            style={{background:'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',border:'1px solid #2a2a38',borderBottom:'none'}}
            initial={{y:60,opacity:0}} animate={{y:0,opacity:1}} exit={{y:60,opacity:0}} transition={{type:'spring',damping:28,stiffness:320}}>
            {/* Title bar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a38]"
              style={{background:'linear-gradient(180deg,#222232 0%,#1a1a28 100%)'}}>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full shadow-[0_0_6px]" style={{background:PAD_HEX[selectedPadIndex],boxShadow:`0 0 6px ${PAD_HEX[selectedPadIndex]}`}} />
                <span className="font-mono font-black text-xs tracking-[0.2em] uppercase" style={{color:PAD_HEX[selectedPadIndex]}}>
                  PAD {selectedPadIndex+1} — {tracks[selectedPadIndex]?.name??'EMPTY'}
                </span>
              </div>
              <button onClick={()=>setShowPadInspector(false)}
                className="w-6 h-6 rounded-full flex items-center justify-center transition-all hover:bg-[#ff4444]/20"
                style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}>
                <span className="text-[10px] font-black">✕</span>
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Sample name + load/clear */}
              <div className="flex items-center gap-2">
                <div className="flex-1 px-3 py-2 rounded-lg font-mono text-xs truncate"
                  style={{background:'#0a0a10',border:'1px solid #1e1e2e',color:'#888899'}}>
                  {tracks[selectedPadIndex]?.name??'— NO SAMPLE —'}
                </div>
                <button
                  onClick={()=>fileInputRefs.current[selectedPadIndex]?.click()}
                  className="px-3 py-2 rounded-lg font-mono text-[9px] font-black tracking-wider transition-all active:scale-95"
                  style={{background:`linear-gradient(180deg,${PAD_HEX[selectedPadIndex]}33 0%,${PAD_HEX[selectedPadIndex]}11 100%)`,color:PAD_HEX[selectedPadIndex],border:`1px solid ${PAD_HEX[selectedPadIndex]}66`,boxShadow:`0 2px 8px ${PAD_HEX[selectedPadIndex]}22`}}>
                  LOAD
                </button>
                <motion.button
                  onClick={()=>clearPad(selectedPadIndex)}
                  className="px-3 py-2 rounded-lg font-mono text-[9px] font-black tracking-wider transition-all active:scale-95"
                  style={{background:'#2a0a0a',color:'#ff4444',border:'1px solid #4a1a1a'}}
                  whileTap={{scale:0.88}}>
                  CLR
                </motion.button>
              </div>

              {/* Professional Waveform display — peak + RMS dual layer */}
              <div className="rounded-xl overflow-hidden relative" style={{background:'#070710',border:'1px solid #1a1a28',height:'72px'}}>
                {waveformLoading && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <motion.div className="w-4 h-4 rounded-full border-2 border-t-transparent" style={{borderColor:`${PAD_HEX[selectedPadIndex]}44`,borderTopColor:'transparent'}} animate={{rotate:360}} transition={{duration:0.8,repeat:Infinity,ease:'linear'}} />
                  </div>
                )}
                {waveformPeaks[selectedPadIndex]?.length > 0 ? (
                  <svg width="100%" height="100%" preserveAspectRatio="none" viewBox={`0 0 ${waveformPeaks[selectedPadIndex].length} 72`}>
                    <defs>
                      <linearGradient id={`wvGradP${selectedPadIndex}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.85" />
                        <stop offset="45%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.45" />
                        <stop offset="100%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.12" />
                      </linearGradient>
                      <linearGradient id={`wvGradR${selectedPadIndex}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="1" />
                        <stop offset="100%" stopColor={PAD_HEX[selectedPadIndex]} stopOpacity="0.5" />
                      </linearGradient>
                    </defs>
                    {/* Peak layer (dimmer, wider) */}
                    {waveformPeaks[selectedPadIndex].map((p,xi)=>(
                      <rect key={`p${xi}`} x={xi} y={(1-p)*36} width="1" height={p*72} fill={`url(#wvGradP${selectedPadIndex})`} />
                    ))}
                    {/* RMS layer (brighter, narrower — centered) */}
                    {(waveformRms[selectedPadIndex]??[]).map((r,xi)=>(
                      <rect key={`r${xi}`} x={xi} y={36-r*30} width="0.8" height={r*60} fill={`url(#wvGradR${selectedPadIndex})`} style={{filter:`drop-shadow(0 0 1px ${PAD_HEX[selectedPadIndex]}88)`}} />
                    ))}
                    {/* Zero line */}
                    <line x1={0} y1={36} x2={waveformPeaks[selectedPadIndex].length} y2={36} stroke="rgba(255,255,255,0.08)" strokeWidth="0.5" />
                    {/* Loop region */}
                    {loopRegion[selectedPadIndex] && (
                      <>
                        <rect x={loopRegion[selectedPadIndex].start*waveformPeaks[selectedPadIndex].length} y={0}
                          width={(loopRegion[selectedPadIndex].end-loopRegion[selectedPadIndex].start)*waveformPeaks[selectedPadIndex].length} height={72}
                          fill="rgba(0,255,136,0.08)" />
                        <rect x={loopRegion[selectedPadIndex].start*waveformPeaks[selectedPadIndex].length} y={0} width="1.5" height={72} fill="#00ff88" opacity="0.8" />
                        <rect x={loopRegion[selectedPadIndex].end*waveformPeaks[selectedPadIndex].length-1.5} y={0} width="1.5" height={72} fill="#00ff88" opacity="0.8" />
                      </>
                    )}
                    {/* Playhead (current step indicator) */}
                    {isPlaying && currentStep >= 0 && (
                      <rect x={(currentStep/seqStepCount)*waveformPeaks[selectedPadIndex].length} y={0} width="1" height={72} fill="rgba(255,255,255,0.6)" />
                    )}
                    {/* Hot cues */}
                    {(hotCues[selectedPadIndex]??[]).map((cue,ci)=>{
                      const cueColors=['#ff4444','#ffaa00','#00ff88','#4488ff'];
                      return <line key={ci} x1={cue*waveformPeaks[selectedPadIndex].length} y1={0} x2={cue*waveformPeaks[selectedPadIndex].length} y2={72} stroke={cueColors[ci%4]} strokeWidth="1.5" opacity="0.9" />;
                    })}
                  </svg>
                ) : (
                  !waveformLoading && <div className="flex items-center justify-center h-full font-mono text-[9px] font-black tracking-widest" style={{color:'#2a2a3a'}}>NO WAVEFORM</div>
                )}
              </div>

              {/* Vol / Detune sliders */}
              {(['volume','detune'] as const).map(param=>{
                const key=`pad_${selectedPadIndex+1}` as const;
                const cfg=padSettings[key]??DEFAULT_PAD_SETTING;
                const isVol=param==='volume';
                const val=isVol?cfg.volume:cfg.detune;
                const min=isVol?-40:(-1200);
                const max=isVol?6:1200;
                const step=isVol?0.5:1;
                const display=isVol?`${val > 0 ? '+' : ''}${val}dB`:`${val > 0 ? '+' : ''}${val}`;
                const pct=((val-min)/(max-min))*100;
                const col=isVol?PAD_HEX[selectedPadIndex]:'#ff8844';
                return (
                  <div key={param} className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-mono text-[8px] font-black tracking-[0.2em] uppercase" style={{color:'#555566'}}>{isVol?'Volume':'Detune'}</span>
                      <span className="font-mono text-[9px] font-black" style={{color:col}}>{display}</span>
                    </div>
                    <div className="relative h-6 flex items-center rounded-lg overflow-hidden" style={{background:'#0a0a12',border:'1px solid #1e1e2e',boxShadow:'inset 0 2px 4px rgba(0,0,0,0.8)'}}>
                      <div className="absolute left-0 h-full rounded-lg pointer-events-none transition-all"
                        style={{width:`${pct}%`,background:`linear-gradient(90deg,${col}44,${col}88)`,boxShadow:`inset 0 0 0 1px ${col}33`}} />
                      <div className="absolute h-5 w-3 rounded pointer-events-none transition-all flex items-center justify-center"
                        style={{left:`calc(${pct}% - 6px)`,background:`linear-gradient(180deg,#777 0%,#333 100%)`,border:'1px solid #111',boxShadow:'0 2px 4px rgba(0,0,0,0.6),inset 0 1px 0 rgba(255,255,255,0.2)'}}>
                        <div className="w-full h-px" style={{background:`${col}cc`,boxShadow:`0 0 3px ${col}`}} />
                      </div>
                      <input type="range" min={min} max={max} step={step} value={val}
                        onChange={e=>{const v=Number(e.target.value);setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,[param]:v}};});}}
                        className="absolute inset-0 w-full opacity-0 cursor-pointer z-10" />
                    </div>
                  </div>
                );
              })}

              {/* Play mode + pitch toggle */}
              <div className="flex gap-2">
                {((['oneshot','full'] as const)).map(mode=>{
                  const key=`pad_${selectedPadIndex+1}`;
                  const cfg=padSettings[key]??DEFAULT_PAD_SETTING;
                  const isActive=cfg.playMode===mode;
                  return (
                    <button key={mode} onClick={()=>setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,playMode:mode}};})}
                      className="flex-1 py-2 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                      style={{background:isActive?PAD_HEX[selectedPadIndex]:'#0d0d14',color:isActive?'#000':'#555566',border:`1px solid ${isActive?PAD_HEX[selectedPadIndex]:'#1e1e2e'}`,boxShadow:isActive?`0 2px 8px ${PAD_HEX[selectedPadIndex]}44`:'none'}}>
                      {mode.toUpperCase()}
                    </button>
                  );
                })}
              </div>

              {/* Detune reset + pitch info */}
              <div className="flex gap-2">
                <button
                  onClick={()=>setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,detune:0,volume:0}};})}
                  className="flex-1 py-1.5 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                  style={{background:'#0d0d14',color:'#555566',border:'1px solid #1e1e2e'}}>
                  RESET
                </button>
                <button
                  onClick={()=>setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,arpEnabled:!cur.arpEnabled}};})}
                  className="flex-1 py-1.5 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                  style={{background:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).arpEnabled?'#1a2a3a':'#0d0d14',color:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).arpEnabled?'#88aaff':'#555566',border:`1px solid ${(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).arpEnabled?'#334466':'#1e1e2e'}`}}>
                  ARP {(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).arpEnabled?'ON':'OFF'}
                </button>
                <button
                  onClick={()=>setPadSettings(ps=>{const k=`pad_${selectedPadIndex+1}`;const cur=ps[k]??DEFAULT_PAD_SETTING;return{...ps,[k]:{...cur,pitchSeqEnabled:!cur.pitchSeqEnabled}};})}
                  className="flex-1 py-1.5 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                  style={{background:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).pitchSeqEnabled?'#1a2a1a':'#0d0d14',color:(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).pitchSeqEnabled?'#00ff88':'#555566',border:`1px solid ${(padSettings[`pad_${selectedPadIndex+1}`]??DEFAULT_PAD_SETTING).pitchSeqEnabled?'#1a4a1a':'#1e1e2e'}`}}>
                  PITCH SEQ
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ── CHOP PANEL MODAL ── Serato-style ── */}
      <AnimatePresence>
      {showChopPanel && (
        <motion.div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-end justify-center"
          initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
          onClick={e=>{if(e.target===e.currentTarget)setShowChopPanel(false);}}>
          <motion.div className="w-full max-w-lg rounded-t-2xl overflow-hidden shadow-[0_-12px_48px_rgba(0,0,0,0.95)]"
            style={{background:'linear-gradient(180deg,#18181e 0%,#0e0e12 100%)',border:'1px solid #2a2a38',borderBottom:'none'}}
            initial={{y:100,opacity:0}} animate={{y:0,opacity:1}} exit={{y:100,opacity:0}} transition={{type:'spring',damping:26,stiffness:280}}>
            {/* Title bar */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1e1e28]"
              style={{background:'linear-gradient(180deg,#202028 0%,#181820 100%)'}}>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-[#ffaa44] shadow-[0_0_6px_#ffaa44]" />
                <span className="text-[#ffaa44] font-mono font-black text-xs tracking-[0.3em]">SAMPLE CHOP</span>
                <div className="flex items-center gap-1 px-2 py-0.5 rounded" style={{background:'#0e0e14',border:'1px solid #2a2a38'}}>
                  <span className="font-mono text-[8px]" style={{color:'#888899'}}>PAD {selectedPadIndex+1}</span>
                  <span className="font-mono text-[8px] font-bold truncate max-w-[80px]" style={{color:'#ffaa44'}}>{tracks[selectedPadIndex]?.name??'NO SAMPLE'}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={()=>fileInputRefs.current[selectedPadIndex]?.click()} className="font-mono text-[7px] font-black px-2 py-1 rounded transition-all active:scale-95" style={{background:'#1a1a0a',color:'#ffaa44',border:'1px solid #3a3a1a'}}>+ LOAD</button>
                <button onClick={()=>setShowChopPanel(false)} className="w-6 h-6 rounded-full flex items-center justify-center" style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}><span className="text-[10px] font-black">✕</span></button>
              </div>
            </div>

            <div className="p-3 space-y-3">
              {/* ── Waveform display with slice markers, hot cues, loop region ── */}
              <div className="relative rounded-xl overflow-hidden cursor-crosshair" style={{background:'#070708',border:'1px solid #1a1a24',height:'88px'}}
                onClick={e=>{
                  if(!waveformPeaks[selectedPadIndex]?.length) return;
                  const rect=e.currentTarget.getBoundingClientRect();
                  const pos=(e.clientX-rect.left)/rect.width;
                  // Add hot cue at click position
                  setHotCues(h=>{const n={...h};const arr=[...(n[selectedPadIndex]??[])];arr.push(pos);n[selectedPadIndex]=arr;return n;});
                }}>
                {waveformPeaks[selectedPadIndex]?.length>0 ? (
                  <svg width="100%" height="100%" preserveAspectRatio="none" viewBox={`0 0 ${waveformPeaks[selectedPadIndex].length} 88`} style={{display:'block'}}>
                    <defs>
                      <linearGradient id="chopWvG" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#ffaa44" stopOpacity="0.8"/>
                        <stop offset="50%" stopColor="#ff7722" stopOpacity="0.5"/>
                        <stop offset="100%" stopColor="#ff3300" stopOpacity="0.2"/>
                      </linearGradient>
                    </defs>
                    {/* Peak layer */}
                    {waveformPeaks[selectedPadIndex].map((p,xi)=>(
                      <rect key={xi} x={xi} y={(1-p)*44} width="1" height={p*88} fill="url(#chopWvG)" />
                    ))}
                    {/* RMS layer — brighter center */}
                    {(waveformRms[selectedPadIndex]??[]).map((r,xi)=>(
                      <rect key={`r${xi}`} x={xi} y={44-r*36} width="0.8" height={r*72} fill="#ffcc88" opacity="0.7" />
                    ))}
                    {/* Zero line */}
                    <line x1={0} y1={44} x2={waveformPeaks[selectedPadIndex].length} y2={44} stroke="rgba(255,255,255,0.08)" strokeWidth="0.5"/>
                    {/* Loop region */}
                    {loopRegion[selectedPadIndex] && (
                      <>
                        <rect x={loopRegion[selectedPadIndex].start*waveformPeaks[selectedPadIndex].length} y={0}
                          width={(loopRegion[selectedPadIndex].end-loopRegion[selectedPadIndex].start)*waveformPeaks[selectedPadIndex].length} height={88}
                          fill="rgba(0,255,136,0.08)" stroke="#00ff88" strokeWidth="0.8"/>
                        <rect x={loopRegion[selectedPadIndex].start*waveformPeaks[selectedPadIndex].length} y={0} width="2" height={88} fill="#00ff88" opacity="0.9"/>
                        <rect x={loopRegion[selectedPadIndex].end*waveformPeaks[selectedPadIndex].length-2} y={0} width="2" height={88} fill="#00ff88" opacity="0.9"/>
                      </>
                    )}
                    {/* Equal slice markers */}
                    {chopMode!=='transient' && Array.from({length:chopSliceCount-1}).map((_,si)=>{
                      const x=(waveformPeaks[selectedPadIndex].length/chopSliceCount)*(si+1);
                      const col=PAD_HEX[(chopStartPad+si+1)%16];
                      return (
                        <g key={si}>
                          <line x1={x} y1={0} x2={x} y2={88} stroke={col} strokeWidth="1" strokeDasharray="3,2" opacity="0.7"/>
                          <rect x={x-7} y={1} width="14" height="11" rx="2" fill={col} opacity="0.9"/>
                          <text x={x} y={10} textAnchor="middle" fontSize="7" fill="#000" fontWeight="bold" fontFamily="monospace">{si+2}</text>
                        </g>
                      );
                    })}
                    {/* Hot cue markers */}
                    {(hotCues[selectedPadIndex]??[]).map((cue,ci)=>{
                      const x=cue*waveformPeaks[selectedPadIndex].length;
                      const cueColors=['#ff4444','#ffaa00','#44ffaa','#4488ff','#ff44ff','#44ffff','#ff8844','#88ff44'];
                      const cc=cueColors[ci%8];
                      return (
                        <g key={ci}>
                          <line x1={x} y1={0} x2={x} y2={88} stroke={cc} strokeWidth="1.5" opacity="0.9"/>
                          <polygon points={`${x},0 ${x+8},0 ${x+8},8 ${x},12`} fill={cc}/>
                          <text x={x+4} y={8} fontSize="6" fill="#000" fontWeight="bold" fontFamily="monospace">C{ci+1}</text>
                        </g>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full gap-2">
                    <span className="font-mono text-[9px] font-black tracking-widest" style={{color:'#2a2a38'}}>NO SAMPLE — CLICK LOAD OR DROP FILE</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between">
                <span className="font-mono text-[7px]" style={{color:'#333344'}}>Click waveform to add cue points</span>
                <button onClick={()=>setHotCues(h=>({...h,[selectedPadIndex]:[]}))} className="font-mono text-[7px] px-2 py-px rounded" style={{background:'#1a0a0a',color:'#ff4444',border:'1px solid #3a1a1a'}}>CLR CUES</button>
              </div>

              {/* ── Controls row 1: Slice count + mode ── */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="font-mono text-[7px] font-black tracking-[0.2em]" style={{color:'#555566'}}>SLICES</span>
                  <div className="grid grid-cols-4 gap-0.5">
                    {([2,4,8,16] as const).map(n=>(
                      <button key={n} onClick={()=>setChopSliceCount(n)}
                        className="py-1.5 rounded font-mono text-[10px] font-black transition-all active:scale-95"
                        style={{background:chopSliceCount===n?'#ffaa44':'#0d0d12',color:chopSliceCount===n?'#000':'#555566',border:`1px solid ${chopSliceCount===n?'#ffaa44':'#1e1e28'}`,boxShadow:chopSliceCount===n?'0 0 8px rgba(255,170,68,0.4),inset 0 1px 0 rgba(255,255,255,0.2)':'inset 0 1px 0 rgba(255,255,255,0.02)'}}>
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="font-mono text-[7px] font-black tracking-[0.2em]" style={{color:'#555566'}}>CHOP MODE</span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {(['equal','transient','bars'] as const).map(mode=>(
                      <button key={mode} onClick={()=>setChopMode(mode)}
                        className="py-1.5 rounded font-mono text-[7px] font-black transition-all active:scale-95"
                        style={{background:chopMode===mode?'#ff7722':'#0d0d12',color:chopMode===mode?'#fff':'#555566',border:`1px solid ${chopMode===mode?'#ff7722':'#1e1e28'}`,boxShadow:chopMode===mode?'0 2px 6px rgba(255,119,34,0.3)':'none'}}>
                        {mode==='equal'?'EQL':mode==='transient'?'TRN':'BAR'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Controls row 2: Start pad + Beat jump + options ── */}
              <div className="grid grid-cols-3 gap-2">
                {/* Start pad */}
                <div className="space-y-1">
                  <span className="font-mono text-[7px] font-black tracking-[0.2em]" style={{color:'#555566'}}>START PAD</span>
                  <div className="flex items-center gap-1">
                    <button onClick={()=>setChopStartPad(p=>Math.max(0,p-1))} className="w-6 h-7 rounded font-mono text-xs font-black" style={{background:'#0d0d12',border:'1px solid #1e1e28',color:'#888899'}}>‹</button>
                    <div className="flex-1 h-7 rounded flex items-center justify-center font-mono font-black text-sm" style={{background:PAD_HEX[chopStartPad]+'22',border:`1px solid ${PAD_HEX[chopStartPad]}44`,color:PAD_HEX[chopStartPad]}}>{chopStartPad+1}</div>
                    <button onClick={()=>setChopStartPad(p=>Math.min(15,p+1))} className="w-6 h-7 rounded font-mono text-xs font-black" style={{background:'#0d0d12',border:'1px solid #1e1e28',color:'#888899'}}>›</button>
                  </div>
                </div>
                {/* Beat jump */}
                <div className="space-y-1">
                  <span className="font-mono text-[7px] font-black tracking-[0.2em]" style={{color:'#555566'}}>BEAT JUMP</span>
                  <div className="grid grid-cols-2 gap-0.5">
                    {([1,2,4,8] as const).map(b=>(
                      <button key={b} onClick={()=>setBeatJumpSize(b)}
                        className="h-3.5 rounded font-mono text-[7px] font-black transition-all"
                        style={{background:beatJumpSize===b?'#4488ff22':'#0d0d12',color:beatJumpSize===b?'#4488ff':'#333344',border:`1px solid ${beatJumpSize===b?'#4488ff44':'#1e1e28'}`}}>
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Options */}
                <div className="space-y-1">
                  <span className="font-mono text-[7px] font-black tracking-[0.2em]" style={{color:'#555566'}}>OPTIONS</span>
                  <div className="flex flex-col gap-0.5">
                    <button onClick={()=>setChopAutoFill(v=>!v)}
                      className="h-3.5 rounded font-mono text-[7px] font-black transition-all"
                      style={{background:chopAutoFill?'#00ff8822':'#0d0d12',color:chopAutoFill?'#00ff88':'#333344',border:`1px solid ${chopAutoFill?'#00ff8844':'#1e1e28'}`}}>
                      AUTO FILL PAT
                    </button>
                    <button onClick={()=>setSlipMode(v=>!v)}
                      className="h-3.5 rounded font-mono text-[7px] font-black transition-all"
                      style={{background:slipMode?'#aa44ff22':'#0d0d12',color:slipMode?'#aa44ff':'#333344',border:`1px solid ${slipMode?'#aa44ff44':'#1e1e28'}`}}>
                      SLIP MODE
                    </button>
                  </div>
                </div>
              </div>

              {/* Loop region controls */}
              <div className="flex gap-1.5">
                <button onClick={()=>setLoopRegion(r=>({...r,[selectedPadIndex]:{start:0.25,end:0.75}}))} className="flex-1 py-1.5 rounded-lg font-mono text-[8px] font-black transition-all active:scale-95" style={{background:loopRegion[selectedPadIndex]?'#0a1e0a':'#0d0d12',color:loopRegion[selectedPadIndex]?'#00ff88':'#444455',border:`1px solid ${loopRegion[selectedPadIndex]?'#1a4a1a':'#1e1e28'}`}}>⟳ LOOP IN/OUT</button>
                <button onClick={()=>setLoopRegion(r=>{const n={...r};delete n[selectedPadIndex];return n;})} className="py-1.5 px-3 rounded-lg font-mono text-[8px] font-black transition-all active:scale-95" style={{background:'#1a0a0a',color:'#ff5555',border:'1px solid #3a1a1a'}}>CLR</button>
              </div>

              {/* CHOP → PADS main button */}
              <button onClick={handleChopToPads} disabled={isChopping||!tracks[selectedPadIndex]?.layers?.length}
                className="w-full py-3.5 rounded-xl font-mono font-black tracking-[0.3em] text-sm transition-all active:scale-95 disabled:opacity-40"
                style={{background:isChopping?'#332200':'linear-gradient(180deg,#ff9922 0%,#ff5500 100%)',color:'#fff',boxShadow:'0 4px 20px rgba(255,100,0,0.35),inset 0 1px 0 rgba(255,255,255,0.2)',textShadow:'0 1px 3px rgba(0,0,0,0.5)'}}>
                {isChopping ? '⏳ CHOPPING...' : `✂ CHOP ${chopSliceCount} SLICES → PAD ${chopStartPad+1}–${Math.min(chopStartPad+chopSliceCount,16)}`}
              </button>
              <div className="text-center font-mono text-[7px] pb-0.5" style={{color:'#2a2a38'}}>
                {chopMode==='equal'?'Equal split':chopMode==='transient'?'Split at hot cue markers':'Beat-aligned split'} · {chopAutoFill?'pattern will auto-fill':'no pattern change'}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ── SETTINGS MODAL ── */}
      <AnimatePresence>
        {showSettings && (
          <motion.div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-end justify-center"
            initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            onClick={e=>{if(e.target===e.currentTarget)setShowSettings(false);}}>
            <motion.div className="w-full max-w-sm rounded-t-2xl overflow-hidden shadow-[0_-8px_40px_rgba(0,0,0,0.9)]"
              style={{background:'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',border:'1px solid #2a2a38',borderBottom:'none'}}
              initial={{y:80,opacity:0}} animate={{y:0,opacity:1}} exit={{y:80,opacity:0}} transition={{type:'spring',damping:28,stiffness:320}}>
              {/* Title */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a38]" style={{background:'linear-gradient(180deg,#222232 0%,#1a1a28 100%)'}}>
                <div className="flex items-center gap-2">
                  <Settings size={12} color="#8888cc" />
                  <span className="text-[#8888cc] font-mono font-black text-xs tracking-[0.3em] uppercase">Settings</span>
                </div>
                <button onClick={()=>setShowSettings(false)} className="w-6 h-6 rounded-full flex items-center justify-center" style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}><span className="text-[10px] font-black">✕</span></button>
              </div>
              <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto" style={{scrollbarWidth:'thin',scrollbarColor:'#2a2a3a transparent'}}>

                {/* Theme */}
                <SettingGroup label="THEME">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['dark','darker','oled'] as const).map(t=>(
                      <button key={t} onClick={()=>updateSetting('theme',t)}
                        className="py-2 rounded-lg font-mono text-[8px] font-black uppercase tracking-wider transition-all active:scale-95"
                        style={{background:settings.theme===t?'#2a2a3a':'#0d0d14',color:settings.theme===t?'#8888cc':'#444455',border:`1px solid ${settings.theme===t?'#4a4a6a':'#1e1e2e'}`,boxShadow:settings.theme===t?'0 0 8px rgba(136,136,204,0.2)':'none'}}>
                        {t}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

                {/* Accent color */}
                <SettingGroup label="ACCENT COLOR">
                  <div className="flex items-center gap-2">
                    <div className="grid grid-cols-6 gap-1.5 flex-1">
                      {['#00ff88','#4488ff','#ff4488','#ffaa44','#aa44ff','#44ffcc'].map(c=>(
                        <button key={c} onClick={()=>updateSetting('accent',c)}
                          className="w-7 h-7 rounded-lg transition-all active:scale-90"
                          style={{background:c,boxShadow:settings.accent===c?`0 0 10px ${c}88`:'none',border:`2px solid ${settings.accent===c?'#fff':'transparent'}`}} />
                      ))}
                    </div>
                    <input type="color" value={settings.accent} onChange={e=>updateSetting('accent',e.target.value)}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent" style={{padding:0}} />
                  </div>
                </SettingGroup>

                {/* Pad flash / animations */}
                <SettingGroup label="ANIMATIONS">
                  <div className="space-y-2">
                    <SettingToggle label="Pad Flash on Hit" value={settings.padFlash} onChange={v=>updateSetting('padFlash',v)} />
                    <SettingToggle label="BPM Pulse" value={true} onChange={()=>{}} disabled />
                    <SettingToggle label="Modal Slide Animations" value={true} onChange={()=>{}} disabled />
                  </div>
                </SettingGroup>

                {/* Pad layout */}
                <SettingGroup label="PAD LAYOUT">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['4x4','2x8'] as const).map(l=>(
                      <button key={l} onClick={()=>updateSetting('padLayout',l)}
                        className="py-2 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                        style={{background:settings.padLayout===l?'#1e2a1e':'#0d0d14',color:settings.padLayout===l?'#00ff88':'#444455',border:`1px solid ${settings.padLayout===l?'#2a4a2a':'#1e1e2e'}`}}>
                        {l}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

                {/* Velocity curve */}
                <SettingGroup label="VELOCITY CURVE">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['linear','log','exp'] as const).map(c=>(
                      <button key={c} onClick={()=>updateSetting('velocityCurve',c)}
                        className="py-2 rounded-lg font-mono text-[8px] font-black uppercase tracking-wider transition-all active:scale-95"
                        style={{background:settings.velocityCurve===c?'#1e1e2a':'#0d0d14',color:settings.velocityCurve===c?'#8888ff':'#444455',border:`1px solid ${settings.velocityCurve===c?'#3a3a6a':'#1e1e2e'}`}}>
                        {c}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

                {/* Audio */}
                <SettingGroup label="AUDIO">
                  <div className="space-y-2">
                    <SettingToggle label="Metronome Click" value={settings.metronome} onChange={v=>updateSetting('metronome',v)} />
                    <SettingToggle label="Auto-Save" value={settings.autoSave} onChange={v=>updateSetting('autoSave',v)} />
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[8px]" style={{color:'#444455'}}>Buffer Size</span>
                      <div className="flex gap-1">
                        {[128,256,512,1024].map(b=>(
                          <button key={b} onClick={()=>updateSetting('bufferSize',b)}
                            className="px-2 py-0.5 rounded font-mono text-[7px] font-black transition-all"
                            style={{background:settings.bufferSize===b?'#0d1a0d':'#0a0a0a',color:settings.bufferSize===b?'#00ff88':'#333344',border:`1px solid ${settings.bufferSize===b?'#1a4a1a':'#1a1a1a'}`}}>
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[8px]" style={{color:'#444455'}}>MIDI Channel</span>
                      <div className="flex gap-1 flex-wrap justify-end max-w-[160px]">
                        {[1,2,3,4,9,10,16].map(ch=>(
                          <button key={ch} onClick={()=>updateSetting('midiChannel',ch)}
                            className="w-7 h-5 rounded font-mono text-[7px] font-black transition-all"
                            style={{background:settings.midiChannel===ch?'#0d1a0d':'#0a0a0a',color:settings.midiChannel===ch?'#00ff88':'#333344',border:`1px solid ${settings.midiChannel===ch?'#1a4a1a':'#1a1a1a'}`}}>
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </SettingGroup>

                {/* Waveform */}
                <SettingGroup label="WAVEFORM STYLE">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['basic','pro'] as const).map(w=>(
                      <button key={w} onClick={()=>updateSetting('waveformStyle',w)}
                        className="py-2 rounded-lg font-mono text-[8px] font-black uppercase tracking-wider transition-all active:scale-95"
                        style={{background:settings.waveformStyle===w?'#1e1a0e':'#0d0d14',color:settings.waveformStyle===w?'#ffaa44':'#444455',border:`1px solid ${settings.waveformStyle===w?'#3a2a1a':'#1e1e2e'}`}}>
                        {w === 'pro' ? '✦ PRO (RMS+Peak)' : 'BASIC'}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

                {/* Pro features note repeat rate */}
                <SettingGroup label="NOTE REPEAT RATE">
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['4n','8n','16n','32n'] as const).map(r=>(
                      <button key={r} onClick={()=>setNoteRepeatRate(r)}
                        className="py-2 rounded-lg font-mono text-[8px] font-black tracking-wider transition-all active:scale-95"
                        style={{background:noteRepeatRate===r?'#1a1a2e':'#0d0d14',color:noteRepeatRate===r?'#4488ff':'#444455',border:`1px solid ${noteRepeatRate===r?'#2a2a5a':'#1e1e2e'}`}}>
                        {r}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SHARE BEAT MODAL ── */}
      <AnimatePresence>
        {showShare && (
          <motion.div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            onClick={e=>{if(e.target===e.currentTarget)setShowShare(false);}}>
            <motion.div className="w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl"
              style={{background:'linear-gradient(180deg,#1a1a22 0%,#111118 100%)',border:'1px solid #2a2a38'}}
              initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.9,opacity:0}} transition={{type:'spring',damping:25,stiffness:300}}>
              {/* Title */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a38]" style={{background:'linear-gradient(180deg,#222232 0%,#1a1a28 100%)'}}>
                <div className="flex items-center gap-2">
                  <Share2 size={12} color="#4488ff" />
                  <span className="text-[#4488ff] font-mono font-black text-xs tracking-[0.3em] uppercase">Share Beat</span>
                </div>
                <button onClick={()=>setShowShare(false)} className="w-6 h-6 rounded-full flex items-center justify-center" style={{background:'#1a1a22',border:'1px solid #333344',color:'#666677'}}><span className="text-[10px] font-black">✕</span></button>
              </div>
              <div className="p-4 space-y-4">
                {/* Project name */}
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{background:'#0a0a12',border:'1px solid #1e1e2e'}}>
                  <Music size={12} color="#4488ff" />
                  <span className="font-mono text-xs font-black" style={{color:'#4488ff'}}>{projectName}</span>
                  <span className="font-mono text-[8px]" style={{color:'#333344'}}>· {bpm} BPM · {swing}% swing</span>
                </div>
                {/* What's included */}
                <div className="font-mono text-[8px] space-y-1" style={{color:'#333344'}}>
                  <div style={{color:'#444455'}}>Includes:</div>
                  {['Pattern (active)', 'BPM + Swing', 'Track names', 'Project name'].map(item=>(
                    <div key={item} className="flex items-center gap-1.5">
                      <div className="w-1 h-1 rounded-full" style={{background:'#4488ff'}} />
                      <span>{item}</span>
                    </div>
                  ))}
                  <div className="mt-1" style={{color:'#222233'}}>* Samples not included (user uploads)</div>
                </div>
                {/* URL */}
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 px-2 py-1.5 rounded-lg font-mono text-[7px] truncate" style={{background:'#0a0a12',border:'1px solid #1e1e2e',color:'#888899'}}>
                    {shareUrl.substring(0, 60)}...
                  </div>
                  <motion.button onClick={copyShareUrl}
                    className="px-3 py-1.5 rounded-lg font-mono text-[9px] font-black transition-all active:scale-95 flex items-center gap-1.5"
                    style={{background:shareCopied?'#0a2a1a':'linear-gradient(180deg,#2a3a6a 0%,#1a2a5a 100%)',color:shareCopied?'#00ff88':'#4488ff',border:`1px solid ${shareCopied?'#1a4a2a':'#3a4a8a'}`}}
                    whileHover={{scale:1.03}} whileTap={{scale:0.95}}>
                    {shareCopied ? <Check size={10} /> : <Copy size={10} />}
                    {shareCopied ? 'COPIED!' : 'COPY'}
                  </motion.button>
                </div>
                <button onClick={()=>{copyShareUrl();setShowShare(false);}}
                  className="w-full py-3 rounded-xl font-mono font-black tracking-[0.2em] text-xs transition-all active:scale-95"
                  style={{background:'linear-gradient(180deg,#2244aa 0%,#1133aa 100%)',color:'#88aaff',boxShadow:'0 4px 16px rgba(34,68,170,0.3),inset 0 1px 0 rgba(255,255,255,0.1)'}}>
                  COPY LINK + SHARE
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>

    {/* ── Auth Modal ── */}
    <AuthModal
      open={showAuthModal}
      onClose={() => setShowAuthModal(false)}
      onAuth={handleAuthSuccess}
    />

    </>
  );
}

// ─── Settings helpers ─────────────────────────────────────────────────────────
function SettingGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="font-mono text-[7px] font-black tracking-[0.3em] uppercase" style={{color:'#333344'}}>{label}</div>
      {children}
    </div>
  );
}
function SettingToggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="font-mono text-[8px]" style={{color:disabled?'#222233':'#444455'}}>{label}</span>
      <button onClick={()=>!disabled&&onChange(!value)}
        className="w-10 h-5 rounded-full relative transition-all"
        style={{background:value?'#1e3e1e':'#0a0a10',border:`1px solid ${value?'#2a5a2a':'#1a1a2a'}`,opacity:disabled?0.4:1}}>
        <motion.div className="w-3.5 h-3.5 rounded-full absolute top-0.5"
          animate={{left:value?'calc(100% - 18px)':'2px',background:value?'#00ff88':'#333344'}}
          transition={{type:'spring',damping:20,stiffness:300}} />
      </button>
    </div>
  );
}

// ─── Hardware Sub-components ──────────────────────────────────────────────────

function HwButton({ label, active, color = 'green', onClick }: {
  label: string; active?: boolean; color?: 'green'|'red'|'amber'|'blue'|'orange'; onClick?: () => void;
}) {
  const cols = {
    green:  { active: '#00ff88', glow: 'rgba(0,255,136,0.35)', led: '#00ff88', bg: '#0a1a12', border: '#00ff8844' },
    red:    { active: '#ff4444', glow: 'rgba(255,68,68,0.35)',  led: '#ff4444', bg: '#1a0a0a', border: '#ff444444' },
    amber:  { active: '#ffaa44', glow: 'rgba(255,170,68,0.35)', led: '#ffaa44', bg: '#1a1200', border: '#ffaa4444' },
    blue:   { active: '#4488ff', glow: 'rgba(68,136,255,0.35)', led: '#4488ff', bg: '#0a0a1a', border: '#4488ff44' },
    orange: { active: '#ff7722', glow: 'rgba(255,119,34,0.35)', led: '#ff7722', bg: '#1a0e00', border: '#ff772244' },
  };
  const c = cols[color];
  return (
    <button onClick={onClick}
      className="relative flex items-center justify-center gap-1 px-2 py-2 rounded-lg transition-all active:scale-95 select-none"
      style={{
        background: active ? `linear-gradient(180deg,${c.active}22 0%,${c.active}11 100%)` : 'linear-gradient(180deg,#222228 0%,#16161c 100%)',
        border: `1px solid ${active ? c.active : '#2a2a38'}`,
        boxShadow: active
          ? `0 0 12px ${c.glow}, 0 2px 4px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)`
          : '0 2px 6px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.04), inset 0 -1px 0 rgba(0,0,0,0.4)',
        minWidth: '36px',
      }}>
      {/* LED dot */}
      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all"
        style={{
          background: active ? c.led : '#2a2a38',
          boxShadow: active ? `0 0 4px ${c.led}, 0 0 8px ${c.glow}` : 'none',
        }} />
      <span className="font-mono text-[8px] font-black tracking-[0.15em] uppercase leading-none whitespace-nowrap"
        style={{ color: active ? c.active : '#666677' }}>
        {label}
      </span>
    </button>
  );
}

function HwFader({ label, min, max, step, value, onChange, display, color = '#00ff88' }: {
  label: string; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; display: string; color?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-2 w-full select-none">
      <div className="flex justify-between items-center px-0.5">
        <span className="font-mono text-[7px] font-black tracking-[0.2em] uppercase" style={{color:'#555566'}}>{label}</span>
        <span className="font-mono text-[8px] font-black" style={{color}}>{display}</span>
      </div>
      <div className="relative h-6 flex items-center">
        {/* Track groove */}
        <div className="absolute inset-0 rounded-lg" style={{background:'#0a0a12',border:'1px solid #1a1a28',boxShadow:'inset 0 2px 4px rgba(0,0,0,0.8)'}} />
        {/* Filled portion */}
        <div className="absolute left-0 h-full rounded-lg pointer-events-none transition-none"
          style={{width:`${pct}%`,background:`linear-gradient(90deg,${color}22,${color}44)`,borderRight:`2px solid ${color}88`}} />
        {/* Center tick marks */}
        <div className="absolute inset-x-2 flex justify-between items-center pointer-events-none" style={{top:'50%',transform:'translateY(-50%)'}}>
          {Array.from({length:9}).map((_,i)=>(
            <div key={i} className="w-px" style={{height:i===4?'10px':'6px',background:`rgba(255,255,255,${i===4?0.15:0.06})`}} />
          ))}
        </div>
        {/* Hidden native input for interaction — touch-action:none lets pointer events fire */}
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e=>onChange(Number(e.target.value))}
          className="absolute inset-0 w-full opacity-0 cursor-pointer z-20"
          style={{touchAction:'none'}} />
        {/* Thumb */}
        <motion.div
          animate={{ left: `calc(${pct}% - 10px)` }}
          transition={{ type:'spring', damping:25, stiffness:400, mass:0.3 }}
          className="absolute w-5 h-5 rounded-md pointer-events-none z-10 flex items-center justify-center"
          style={{
            background:'linear-gradient(180deg,#6a6a72 0%,#2a2a32 50%,#1a1a20 100%)',
            border:'1px solid #0a0a10',
            boxShadow:'0 2px 6px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.2), inset 0 -1px 0 rgba(0,0,0,0.4)',
          }}>
          <div className="w-3 h-px rounded-full" style={{background:`${color}cc`,boxShadow:`0 0 3px ${color}`}} />
        </motion.div>
      </div>
    </div>
  );
}

function HwKnob({ label, value = 0, min = 0, max = 300, onChange }: {
  label: string; value?: number; min?: number; max?: number; onChange?: (v: number) => void;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const pct = (value - min) / (max - min);
  const rotation = -140 + pct * 280; // -140° to +140°
  const r = 18;
  const cx = 24, cy = 24;
  const startAngle = (-140 * Math.PI) / 180;
  const endAngle = (rotation * Math.PI) / 180;
  const x1 = cx + r * Math.sin(startAngle);
  const y1 = cy - r * Math.cos(startAngle);
  const x2 = cx + r * Math.sin(endAngle);
  const y2 = cy - r * Math.cos(endAngle);
  const largeArc = rotation - (-140) > 180 ? 1 : 0;

  const startDrag = (startY: number, startVal: number, isTouch = false) => {
    setIsDragging(true);
    if (!isTouch) haptic(8);
    const range = max - min;
    const move = (clientY: number) => {
      const newVal = Math.max(min, Math.min(max, startVal + (startY - clientY) * (range / 150)));
      onChange?.(Math.round(newVal));
    };
    const onMouseMove = (ev: MouseEvent) => move(ev.clientY);
    const onTouchMove = (ev: TouchEvent) => move(ev.touches[0].clientY);
    const cleanup = () => {
      setIsDragging(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', cleanup);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', cleanup);
    };
    if (isTouch) {
      window.addEventListener('touchmove', onTouchMove, { passive: true });
      window.addEventListener('touchend', cleanup, { passive: true });
    } else {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', cleanup);
    }
  };

  return (
    <div className="flex flex-col items-center gap-1.5 select-none"
      style={{cursor:isDragging?'ns-resize':'ns-resize', touchAction:'none'}}
      onMouseDown={e => startDrag(e.clientY, value)}
      onTouchStart={e => { e.preventDefault(); startDrag(e.touches[0].clientY, value, true); }}>
      <div className="relative" style={{width:'48px',height:'48px'}}>
        <svg width="48" height="48" viewBox="0 0 48 48">
          {/* Outer ring */}
          <circle cx="24" cy="24" r="22" fill="#0d0d14" stroke="#1a1a28" strokeWidth="1.5" />
          {/* Track arc (bg) */}
          <path d={`M ${cx + r * Math.sin(startAngle)} ${cy - r * Math.cos(startAngle)} A ${r} ${r} 0 1 1 ${cx + r * Math.sin((140*Math.PI/180))} ${cy - r * Math.cos((140*Math.PI/180))}`}
            fill="none" stroke="#1e1e2e" strokeWidth="3" strokeLinecap="round" />
          {/* Active arc */}
          {pct > 0 && (
            <path d={`M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`}
              fill="none" stroke="#00ff88" strokeWidth="3" strokeLinecap="round"
              style={{filter:'drop-shadow(0 0 2px rgba(0,255,136,0.6))'}} />
          )}
          {/* Knob body */}
          <circle cx="24" cy="24" r="14" fill="url(#knobGrad)" stroke="#111" strokeWidth="1" />
          <defs>
            <radialGradient id="knobGrad" cx="40%" cy="30%">
              <stop offset="0%" stopColor="#6a6a72" />
              <stop offset="60%" stopColor="#2a2a32" />
              <stop offset="100%" stopColor="#0e0e14" />
            </radialGradient>
          </defs>
          {/* Indicator dot */}
          <circle
            cx={24 + 8 * Math.sin(endAngle)}
            cy={24 - 8 * Math.cos(endAngle)}
            r="2.5" fill="#00ff88"
            style={{filter:'drop-shadow(0 0 3px rgba(0,255,136,0.9))'}} />
        </svg>
        {isDragging && (
          <div className="absolute inset-0 rounded-full" style={{boxShadow:'0 0 12px rgba(0,255,136,0.3)'}} />
        )}
      </div>
      <span className="font-mono text-[6px] font-black tracking-[0.2em] uppercase" style={{color:isDragging?'#00ff88':'#444455'}}>{label}</span>
    </div>
  );
}
