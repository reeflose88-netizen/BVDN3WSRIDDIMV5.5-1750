/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Enhanced Audio Effects Chain for BVD N3WS RIDDIM
 */

import * as Tone from 'tone';

export interface EffectsConfig {
  reverb: {
    enabled: boolean;
    decay: number;
    wet: number;
  };
  delay: {
    enabled: boolean;
    feedback: number;
    wet: number;
    delayTime: string;
  };
  filter: {
    enabled: boolean;
    frequency: number;
    resonance: number;
  };
  compression: {
    enabled: boolean;
    threshold: number;
    ratio: number;
    attack: number;
    release: number;
  };
  saturation: {
    enabled: boolean;
    drive: number;
  };
}

export const DEFAULT_EFFECTS_CONFIG: EffectsConfig = {
  reverb: {
    enabled: false,
    decay: 1.5,
    wet: 0.3,
  },
  delay: {
    enabled: false,
    feedback: 0.3,
    wet: 0.35,
    delayTime: '4n',
  },
  filter: {
    enabled: false,
    frequency: 10000,
    resonance: 1,
  },
  compression: {
    enabled: false,
    threshold: -30,
    ratio: 4,
    attack: 0.003,
    release: 0.25,
  },
  saturation: {
    enabled: false,
    drive: 1,
  },
};

export class EffectsChain {
  private filterNode: Tone.Filter;
  private delayNode: Tone.FeedbackDelay;
  private reverbNode: Tone.Reverb;
  private compressorNode: Tone.Compressor;
  private saturatorNode: Tone.Distortion;
  private dryWetMix: Tone.Gain;
  private masterGain: Tone.Gain;

  constructor() {
    // Create all effect nodes
    this.filterNode = new Tone.Filter({
      frequency: 20000,
      Q: 1,
      type: 'lowpass',
    });

    this.delayNode = new Tone.FeedbackDelay({
      delayTime: '4n',
      feedback: 0.3,
      wet: 0,
    });

    this.reverbNode = new Tone.Reverb({
      decay: 1.5,
      wet: 0,
    });

    this.compressorNode = new Tone.Compressor({
      threshold: -30,
      ratio: 4,
      attack: 0.003,
      release: 0.25,
    });

    this.saturatorNode = new Tone.Distortion({
      distortion: 0,
    });

    this.dryWetMix = new Tone.Gain(1);
    this.masterGain = new Tone.Gain(-10);

    // Wire effects chain: Input → Filter → Delay → Reverb → Compressor → Saturation → Master → Destination
    this.filterNode.connect(this.delayNode);
    this.delayNode.connect(this.reverbNode);
    this.reverbNode.connect(this.compressorNode);
    this.compressorNode.connect(this.saturatorNode);
    this.saturatorNode.connect(this.masterGain);
    this.masterGain.toDestination();
  }

  /**
   * Get the input node (where to connect samplers/players)
   */
  getInput(): Tone.ToneAudioNode {
    return this.filterNode;
  }

  /**
   * Update effects configuration
   */
  updateConfig(config: Partial<EffectsConfig>): void {
    if (config.filter) {
      this.setFilter(config.filter);
    }
    if (config.delay) {
      this.setDelay(config.delay);
    }
    if (config.reverb) {
      this.setReverb(config.reverb);
    }
    if (config.compression) {
      this.setCompression(config.compression);
    }
    if (config.saturation) {
      this.setSaturation(config.saturation);
    }
  }

  private setFilter(config: EffectsConfig['filter']): void {
    if (config.enabled) {
      this.filterNode.frequency.value = config.frequency;
      this.filterNode.Q.value = config.resonance;
    } else {
      this.filterNode.frequency.value = 20000; // Bypass
    }
  }

  private setDelay(config: EffectsConfig['delay']): void {
    this.delayNode.delayTime.value = config.delayTime;
    this.delayNode.feedback.value = config.feedback;
    this.delayNode.wet.value = config.enabled ? config.wet : 0;
  }

  private setReverb(config: EffectsConfig['reverb']): void {
    this.reverbNode.decay = config.decay;
    this.reverbNode.wet.value = config.enabled ? config.wet : 0;
  }

  private setCompression(config: EffectsConfig['compression']): void {
    if (config.enabled) {
      this.compressorNode.threshold.value = config.threshold;
      this.compressorNode.ratio.value = config.ratio;
      this.compressorNode.attack.value = config.attack;
      this.compressorNode.release.value = config.release;
    }
  }

  private setSaturation(config: EffectsConfig['saturation']): void {
    this.saturatorNode.distortion = config.enabled ? config.drive : 0;
  }

  /**
   * Set master output level
   */
  setMasterVolume(dB: number): void {
    this.masterGain.gain.value = dB;
  }

  /**
   * Get current master volume
   */
  getMasterVolume(): number {
    return this.masterGain.gain.value;
  }

  /**
   * Dispose all nodes
   */
  dispose(): void {
    this.filterNode.dispose();
    this.delayNode.dispose();
    this.reverbNode.dispose();
    this.compressorNode.dispose();
    this.saturatorNode.dispose();
    this.dryWetMix.dispose();
    this.masterGain.dispose();
  }
}
