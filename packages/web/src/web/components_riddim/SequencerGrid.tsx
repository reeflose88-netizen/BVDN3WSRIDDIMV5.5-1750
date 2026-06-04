/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Enhanced Sequencer Grid Component with Visual Feedback
 */

import React from 'react';
import { motion } from 'motion/react';

interface SequencerGridProps {
  sequence: boolean[][];
  currentStep: number;
  isPlaying: boolean;
  onToggleStep: (trackIndex: number, stepIndex: number) => void;
  tracks: Array<{ id: string; name: string; color: string }>;
  onClearSequence?: () => void;
}

export function SequencerGrid({
  sequence,
  currentStep,
  isPlaying,
  onToggleStep,
  tracks,
  onClearSequence,
}: SequencerGridProps) {
  return (
    <div className="space-y-4">
      {/* Sequencer Controls Header */}
      <div className="flex justify-between items-center px-4 py-2 bg-zinc-900/50 rounded-lg border border-white/5">
        <div className="flex items-center gap-4">
          <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Step Sequencer</span>
          {isPlaying && (
            <motion.div
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 0.6, repeat: Infinity }}
              className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]"
            />
          )}
        </div>
        {onClearSequence && (
          <button
            onClick={onClearSequence}
            className="px-3 py-1 text-xs font-bold bg-red-950/40 text-red-400 hover:bg-red-950/70 rounded border border-red-900/30 transition-all"
          >
            Clear
          </button>
        )}
      </div>

      {/* Step Position Indicator */}
      <div className="flex items-center gap-1 px-4 py-2 bg-black/40 rounded-lg">
        <span className="text-xs font-mono text-zinc-600 uppercase">Position:</span>
        <div className="flex gap-0.5">
          {Array.from({ length: 16 }).map((_, i) => (
            <div
              key={i}
              className={`w-3 h-2 rounded-sm transition-all ${
                i === currentStep
                  ? 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)] scale-110'
                  : 'bg-zinc-700'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Sequencer Grid */}
      <div className="bg-zinc-950/50 rounded-lg border border-white/5 p-4 overflow-x-auto">
        <div className="space-y-3 min-w-max">
          {/* Track Labels and Steps */}
          {sequence.map((trackSteps, trackIdx) => {
            const track = tracks[trackIdx];
            return (
              <div key={track?.id || trackIdx} className="flex items-center gap-3">
                {/* Track Label */}
                <div className="w-24 text-right">
                  <span className="text-xs font-bold text-zinc-400 uppercase truncate block">
                    {track?.name || `Track ${trackIdx + 1}`}
                  </span>
                </div>

                {/* Step Buttons */}
                <div className="flex gap-1">
                  {trackSteps.map((isActive, stepIdx) => {
                    const isCurrentStep = stepIdx === currentStep && isPlaying;
                    const isBeat = stepIdx % 4 === 0;

                    return (
                      <motion.button
                        key={`${trackIdx}-${stepIdx}`}
                        whileTap={{ scale: 0.85 }}
                        onClick={() => onToggleStep(trackIdx, stepIdx)}
                        className={`
                          w-8 h-8 rounded-md transition-all relative overflow-hidden
                          flex items-center justify-center font-bold text-xs
                          ${
                            isActive
                              ? `${track?.color || 'bg-amber-600'} shadow-[0_0_12px_rgba(245,158,11,0.5)] border border-white/20 text-white`
                              : `${isBeat ? 'bg-zinc-800 border border-zinc-700' : 'bg-zinc-900 border border-zinc-800'} text-zinc-600 hover:bg-zinc-800`
                          }
                          ${isCurrentStep ? 'ring-2 ring-white/50 scale-110 z-10' : ''}
                        `}
                      >
                        {isActive && (
                          <motion.div
                            animate={{ scale: [1, 1.3, 1] }}
                            transition={{ duration: 0.5, repeat: Infinity }}
                            className="absolute inset-0 border border-white/40 rounded-md"
                          />
                        )}

                        {isCurrentStep && (
                          <motion.div
                            animate={{ opacity: [0.5, 1, 0.5] }}
                            transition={{ duration: 0.6, repeat: Infinity }}
                            className="absolute inset-0 bg-white/20 rounded-md"
                          />
                        )}

                        <span className={isActive ? 'text-white font-black' : 'text-zinc-600'}>
                          {(stepIdx + 1) % 4 === 0 ? ((stepIdx + 1) / 4) : ''}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-6 px-4 py-2 text-[9px] text-zinc-600 uppercase font-mono">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-amber-600 shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
          <span>Active Step</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded ring-2 ring-white/50" />
          <span>Playing Now</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-zinc-800" />
          <span>Empty</span>
        </div>
      </div>
    </div>
  );
}
