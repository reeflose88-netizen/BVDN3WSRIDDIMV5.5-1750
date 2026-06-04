# RIDDIM V5 Task

## CRITICAL BUG
- audio init useEffect has `[selectedPadIndex]` dep → disposes samplers on every click
- Fix: change to `[]` on lines ~238 (audio init) and ~372 (sequencer)
- Also analyser loop at ~230

## FIXES NEEDED
1. [x] Change `}, [selectedPadIndex])` → `}, [])` on audio init (line ~238)
2. [x] Change `}, [selectedPadIndex])` → `}, [])` on sequencer (line ~372)  
3. [x] Change analyser loop dep to `[]` (~line 230)
4. [x] Fix spurious [selectedPadIndex] in useCallbacks
5. [ ] Remove debug console.logs from addTrackSample onload and playPad

## NEW FEATURES
6. [ ] Settings modal (theme, accent, pad layout, velocity curve, buffer size, metronome, autosave toggle)
7. [ ] Animations - pad flash spring, sequencer step slide, modal slide-up, BPM pulse
8. [ ] Pro features - sample reverse, pitch shift display, per-pad compressor, note repeat
9. [ ] Community share - "Share Beat" → base64 URL + copy clipboard
10. [ ] Professional waveform - RMS+peak dual layer, gradient, zero line, playhead, loop handles
11. [ ] Deploy ready - vite.config base path, meta tags, build check

## STATUS
- Server running on port 4200
- Backup at RiddimApp.tsx.bak4
