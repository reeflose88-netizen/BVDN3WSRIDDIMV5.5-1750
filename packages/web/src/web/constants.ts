export const DRUM_SAMPLES = [
  { id: 'kick1', name: 'KICK 808', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/kick.mp3', color: 'bg-red-600', bank: 'A' },
  { id: 'kick2', name: 'KICK 909', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/909/kick.mp3', color: 'bg-red-600', bank: 'A' },
  { id: 'snare1', name: 'SNARE 808', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/snare.mp3', color: 'bg-orange-600', bank: 'A' },
  { id: 'snare2', name: 'SNARE 909', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/909/snare.mp3', color: 'bg-orange-600', bank: 'A' },
  { id: 'clap', name: 'CLAP', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/clap.mp3', color: 'bg-amber-600', bank: 'A' },
  { id: 'rim', name: 'RIM', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/rim.mp3', color: 'bg-yellow-600', bank: 'A' },
  { id: 'hihat_cl', name: 'HH CL', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/hihat.mp3', color: 'bg-lime-600', bank: 'A' },
  { id: 'hihat_op', name: 'HH OP', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/openhat.mp3', color: 'bg-green-600', bank: 'A' },
  { id: 'tom1', name: 'TOM 1', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom1.mp3', color: 'bg-emerald-600', bank: 'A' },
  { id: 'tom2', name: 'TOM 2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom2.mp3', color: 'bg-teal-600', bank: 'A' },
  { id: 'tom3', name: 'TOM 3', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom3.mp3', color: 'bg-cyan-600', bank: 'A' },
  { id: 'conga', name: 'CONGA', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/conga/mid.mp3', color: 'bg-sky-600', bank: 'A' },
  { id: 'cowbell', name: 'COWBELL', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/cowbell.mp3', color: 'bg-blue-600', bank: 'A' },
  { id: 'shaker', name: 'SHAKER', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/hihat.mp3', color: 'bg-indigo-600', bank: 'A' },
  { id: 'perch_1', name: 'PERC 1', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/clap.mp3', color: 'bg-violet-600', bank: 'A' },
  { id: 'perch_2', name: 'PERC 2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/rim.mp3', color: 'bg-purple-600', bank: 'A' },
];

export const LOOPS = [
  { id: 'l1', name: 'Urban Shadows', author: 'Looperman_Fan', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/chords.mp3', bpm: 90, genre: 'Lofi' },
  { id: 'l2', name: 'Midnight Keys', author: 'PianoMaster', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/piano.mp3', bpm: 120, genre: 'Jazz' },
  { id: 'l3', name: 'Dusty Break', author: 'DrummerBoy', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/rhythm.mp3', bpm: 95, genre: 'Hip Hop' },
  { id: 'l4', name: 'Synth Wave', author: 'RetroKeys', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/swish.mp3', bpm: 110, genre: 'Synthwave' },
];

export type CategoryType = 'Drums' | 'Bass' | 'Synths' | 'FX' | 'Perc' | 'Trap' | 'Lofi';

export interface SampleInfo {
  id: string;
  name: string;
  url: string;
  category: CategoryType;
}

export const SAMPLE_LIBRARY: SampleInfo[] = [
  // Drums
  { id: 'kick_heavy', name: 'Heavy Kick 808', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/kick.mp3', category: 'Drums' },
  { id: 'kick_909', name: 'Punchy Kick 909', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/909/kick.mp3', category: 'Drums' },
  { id: 'snare_sharp', name: 'Sharp Snare 808', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/snare.mp3', category: 'Drums' },
  { id: 'snare_909', name: 'Cracking Snare 909', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/909/snare.mp3', category: 'Drums' },
  { id: 'clap_tight', name: 'Tight Clap', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/clap.mp3', category: 'Drums' },
  { id: 'hh_closed', name: 'Closed HiHat', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/hihat.mp3', category: 'Drums' },
  { id: 'hh_open', name: 'Open HiHat', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/openhat.mp3', category: 'Drums' },
  { id: 'rim_shot', name: 'Rim Shot', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/rim.mp3', category: 'Drums' },
  { id: 'cowbell_808', name: 'Cowbell 808', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/cowbell.mp3', category: 'Drums' },
  { id: 'tom_low', name: 'Low Tom', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom1.mp3', category: 'Drums' },
  { id: 'tom_mid', name: 'Mid Tom', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom2.mp3', category: 'Drums' },
  { id: 'tom_hi', name: 'Hi Tom', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/tom3.mp3', category: 'Drums' },

  // Perc
  { id: 'conga_low', name: 'Low Conga', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/conga/low.mp3', category: 'Perc' },
  { id: 'conga_mid', name: 'Mid Conga', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/conga/mid.mp3', category: 'Perc' },
  { id: 'conga_hi', name: 'Hi Conga', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/conga/hi.mp3', category: 'Perc' },
  { id: 'floortom', name: 'Floor Tom', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/floortom/tom1.mp3', category: 'Perc' },
  { id: 'floortom2', name: 'Floor Tom 2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/floortom/tom2.mp3', category: 'Perc' },

  // Trap
  { id: 'trap_kick', name: 'Trap Kick', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/kick.mp3', category: 'Trap' },
  { id: 'trap_snare', name: 'Trap Snare', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/909/snare.mp3', category: 'Trap' },
  { id: 'trap_hh', name: 'Trap HH Roll', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/hihat.mp3', category: 'Trap' },
  { id: 'trap_clap', name: 'Trap Clap', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/808/clap.mp3', category: 'Trap' },

  // Bass
  { id: 'bass_sub', name: 'Sub Bass C2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/salamander/C2.mp3', category: 'Bass' },
  { id: 'bass_deep', name: 'Deep Moog A1', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/salamander/A1.mp3', category: 'Bass' },
  { id: 'bass_e2', name: 'Bass E2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/salamander/E2.mp3', category: 'Bass' },

  // Synths
  { id: 'synth_glass', name: 'Glass Pad', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/berimbau/berimbau_0.mp3', category: 'Synths' },
  { id: 'synth_pluck', name: 'Bell Pluck', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/casio/A1.mp3', category: 'Synths' },
  { id: 'synth_casio_c', name: 'Casio C2', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/casio/C2.mp3', category: 'Synths' },
  { id: 'synth_casio_e', name: 'Casio E3', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/casio/E3.mp3', category: 'Synths' },
  { id: 'piano_a4', name: 'Piano A4', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/salamander/A4.mp3', category: 'Synths' },
  { id: 'piano_c3', name: 'Piano C3', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/salamander/C3.mp3', category: 'Synths' },

  // Lofi
  { id: 'lofi_piano', name: 'Lo-fi Piano', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/piano.mp3', category: 'Lofi' },
  { id: 'lofi_chords', name: 'Lo-fi Chords', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/chords.mp3', category: 'Lofi' },

  // FX
  { id: 'fx_sweep', name: 'Noise Sweep', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/conga/low.mp3', category: 'FX' },
  { id: 'fx_impact', name: 'Metal Impact', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/drum-samples/floortom/tom1.mp3', category: 'FX' },
  { id: 'fx_swish', name: 'Swish FX', url: 'https://raw.githubusercontent.com/Tonejs/audio/gh-pages/loop/swish.mp3', category: 'FX' },
];

// Preset AI beat patterns (semitone offsets per step)
export const AI_PRESET_PATTERNS: Record<string, { name: string; bpm: number; swing: number; pattern: boolean[][]; description: string }> = {
  trap: {
    name: 'TRAP BANGER',
    bpm: 140,
    swing: 20,
    description: 'Heavy 808 kick on 1&3, clap on 2&4, rapid hi-hat rolls',
    pattern: [
      [true,false,false,false, false,false,true,false, false,false,false,false, false,false,true,false],  // Kick
      [false,false,false,false, true,false,false,false, false,false,false,false, true,false,false,false], // Snare
      [true,true,true,false, true,false,true,true, false,true,true,false, true,true,false,true],          // HH
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
    ]
  },
  lofi: {
    name: 'LO-FI CHILL',
    bpm: 85,
    swing: 40,
    description: 'Dusty boom-bap groove with swung hi-hats',
    pattern: [
      [true,false,false,false, false,false,false,false, true,false,false,false, false,false,false,false],  // Kick
      [false,false,false,false, true,false,false,false, false,false,false,false, true,false,false,true],  // Snare
      [false,true,false,true, false,true,false,true, false,true,false,true, false,true,false,false],      // HH
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
    ]
  },
  dnb: {
    name: 'DRUM & BASS',
    bpm: 174,
    swing: 10,
    description: 'Amen-style break with rolling snare fills',
    pattern: [
      [true,false,false,false, false,false,false,false, false,false,true,false, false,false,false,false],  // Kick
      [false,false,false,false, false,false,false,true, false,false,false,false, true,false,false,true],   // Snare
      [true,false,true,false, true,false,true,false, true,false,true,false, true,false,true,false],        // HH
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
    ]
  },
  hiphop: {
    name: 'HIP HOP CLASSIC',
    bpm: 95,
    swing: 55,
    description: 'Classic boom-bap with heavy swing',
    pattern: [
      [true,false,false,true, false,false,false,false, true,false,false,false, false,true,false,false],   // Kick
      [false,false,false,false, true,false,false,false, false,false,false,false, true,false,false,false], // Snare
      [true,false,true,false, false,true,false,false, true,false,false,true, false,false,true,false],     // HH
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
    ]
  },
  riddim: {
    name: 'RIDDIM DUBSTEP',
    bpm: 140,
    swing: 0,
    description: 'Half-time dubstep riddim pattern',
    pattern: [
      [true,false,false,false, false,false,false,false, false,true,false,false, false,false,true,false],  // Kick
      [false,false,false,false, false,false,false,true, false,false,false,false, false,false,false,false], // Snare
      [false,true,false,true, true,false,true,false, false,true,false,true, true,false,false,true],       // HH
      [true,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false], // 808
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
      [false,false,false,false, false,false,false,false, false,false,false,false, false,false,false,false],
    ]
  }
};
