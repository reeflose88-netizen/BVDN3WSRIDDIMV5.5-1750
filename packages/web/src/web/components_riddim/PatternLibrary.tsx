/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pattern Library Component
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Save, Upload, Download, Trash2, Plus, Folder, Clock } from 'lucide-react';
import { PatternData, getAllPatterns, savePattern, deletePattern, exportPatterns, importPatterns, createEmptyPattern } from '../utils/patternManager';

interface PatternLibraryProps {
  onLoadPattern: (pattern: PatternData) => void;
  currentPatternName?: string;
}

export function PatternLibrary({ onLoadPattern, currentPatternName }: PatternLibraryProps) {
  const [patterns, setPatterns] = useState<PatternData[]>([]);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [newPatternName, setNewPatternName] = useState('');
  const [selectedPattern, setSelectedPattern] = useState<PatternData | null>(null);

  useEffect(() => {
    loadPatterns();
  }, []);

  const loadPatterns = () => {
    const saved = getAllPatterns();
    setPatterns(saved);
  };

  const handleSavePattern = (patterns: boolean[][][], bpm: number, swing: number) => {
    if (!newPatternName.trim()) return;
    
    const newPattern: PatternData = {
      id: `pattern_${Date.now()}`,
      name: newPatternName,
      patterns,
      bpm,
      swing,
      timestamp: Date.now(),
    };

    savePattern(newPattern);
    loadPatterns();
    setNewPatternName('');
    setShowSaveDialog(false);
  };

  const handleDeletePattern = (id: string) => {
    deletePattern(id);
    loadPatterns();
  };

  const handleExportPatterns = () => {
    if (patterns.length > 0) {
      exportPatterns(patterns);
    }
  };

  const handleImportPatterns = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        await importPatterns(file);
        loadPatterns();
      } catch (err) {
        alert('Error importing patterns');
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        {/* Action Buttons */}
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setShowSaveDialog(true)}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors text-sm font-bold"
          >
            <Save size={16} />
            Save Pattern
          </button>

          <label className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-bold cursor-pointer">
            <Upload size={16} />
            Import
            <input
              type="file"
              accept=".json"
              onChange={handleImportPatterns}
              className="hidden"
            />
          </label>

          <button
            onClick={handleExportPatterns}
            disabled={patterns.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-bold"
          >
            <Download size={16} />
            Export All
          </button>
        </div>

        {/* Save Dialog */}
        <AnimatePresence>
          {showSaveDialog && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="bg-zinc-900 p-4 rounded-lg border border-white/10 space-y-3"
            >
              <input
                type="text"
                placeholder="Pattern name..."
                value={newPatternName}
                onChange={(e) => setNewPatternName(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-800 text-white rounded border border-white/10 text-sm focus:outline-none focus:border-amber-500"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => setShowSaveDialog(false)}
                  className="flex-1 px-3 py-2 bg-zinc-700 text-white rounded text-sm hover:bg-zinc-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleSavePattern([], 120, 0)}
                  className="flex-1 px-3 py-2 bg-amber-600 text-white rounded text-sm hover:bg-amber-700 transition-colors font-bold"
                >
                  Save
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Patterns List */}
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {patterns.length === 0 ? (
            <div className="text-center py-6 text-zinc-500 text-sm">
              <Folder size={24} className="mx-auto mb-2 opacity-50" />
              No patterns saved yet
            </div>
          ) : (
            patterns.map((pattern) => (
              <motion.div
                key={pattern.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="flex items-center justify-between p-3 bg-zinc-800/50 rounded-lg border border-white/5 hover:border-amber-500/30 transition-all group"
              >
                <div className="flex-1 cursor-pointer" onClick={() => onLoadPattern(pattern)}>
                  <div className="font-bold text-white text-sm truncate">{pattern.name}</div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-500 mt-1">
                    <Clock size={12} />
                    {new Date(pattern.timestamp).toLocaleDateString()} - {pattern.bpm} BPM
                  </div>
                </div>
                <button
                  onClick={() => handleDeletePattern(pattern.id)}
                  className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </motion.div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
