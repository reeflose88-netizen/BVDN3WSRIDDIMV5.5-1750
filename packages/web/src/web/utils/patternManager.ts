/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pattern Save/Load Manager for BVD N3WS RIDDIM
 */

export interface PatternData {
  id: string;
  name: string;
  patterns: boolean[][][]; // 4 patterns of 8x16 grid
  bpm: number;
  swing: number;
  timestamp: number;
  description?: string;
}

export interface ProjectData {
  id: string;
  name: string;
  patterns: PatternData[];
  tracks: any[]; // Track configuration
  effects: any; // Effects settings
  timestamp: number;
  version: string;
}

const STORAGE_KEY = 'BVD_RIDDIM_PATTERNS';
const PROJECT_STORAGE_KEY = 'BVD_RIDDIM_PROJECTS';

/**
 * Save a single pattern to localStorage
 */
export function savePattern(pattern: PatternData): void {
  try {
    const existing = getAllPatterns();
    const index = existing.findIndex(p => p.id === pattern.id);
    
    if (index >= 0) {
      existing[index] = { ...pattern, timestamp: Date.now() };
    } else {
      existing.push({ ...pattern, timestamp: Date.now() });
    }
    
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
    console.log(`✓ Pattern saved: ${pattern.name}`);
  } catch (err) {
    console.error('Error saving pattern:', err);
  }
}

/**
 * Load a pattern by ID
 */
export function loadPattern(id: string): PatternData | null {
  try {
    const patterns = getAllPatterns();
    return patterns.find(p => p.id === id) || null;
  } catch (err) {
    console.error('Error loading pattern:', err);
    return null;
  }
}

/**
 * Get all saved patterns
 */
export function getAllPatterns(): PatternData[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (err) {
    console.error('Error retrieving patterns:', err);
    return [];
  }
}

/**
 * Delete a pattern by ID
 */
export function deletePattern(id: string): void {
  try {
    const patterns = getAllPatterns();
    const filtered = patterns.filter(p => p.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    console.log(`✓ Pattern deleted: ${id}`);
  } catch (err) {
    console.error('Error deleting pattern:', err);
  }
}

/**
 * Export patterns as JSON file
 */
export function exportPatterns(patterns: PatternData[]): void {
  try {
    const dataStr = JSON.stringify(patterns, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BVD_RIDDIM_PATTERNS_${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    console.log(`✓ Patterns exported: ${patterns.length} patterns`);
  } catch (err) {
    console.error('Error exporting patterns:', err);
  }
}

/**
 * Import patterns from JSON file
 */
export async function importPatterns(file: File): Promise<PatternData[]> {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const patterns = JSON.parse(e.target?.result as string) as PatternData[];
          const existing = getAllPatterns();
          
          patterns.forEach(pattern => {
            const newPattern = { ...pattern, id: `${pattern.id}_import_${Date.now()}` };
            existing.push(newPattern);
          });
          
          localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
          console.log(`✓ ${patterns.length} patterns imported`);
          resolve(patterns);
        } catch (err) {
          reject(new Error('Invalid JSON format'));
        }
      };
      reader.readAsText(file);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Save entire project (patterns + settings)
 */
export function saveProject(project: ProjectData): void {
  try {
    const existing = getAllProjects();
    const index = existing.findIndex(p => p.id === project.id);
    
    if (index >= 0) {
      existing[index] = { ...project, timestamp: Date.now() };
    } else {
      existing.push({ ...project, timestamp: Date.now() });
    }
    
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(existing));
    console.log(`✓ Project saved: ${project.name}`);
  } catch (err) {
    console.error('Error saving project:', err);
  }
}

/**
 * Load project by ID
 */
export function loadProject(id: string): ProjectData | null {
  try {
    const projects = getAllProjects();
    return projects.find(p => p.id === id) || null;
  } catch (err) {
    console.error('Error loading project:', err);
    return null;
  }
}

/**
 * Get all saved projects
 */
export function getAllProjects(): ProjectData[] {
  try {
    const data = localStorage.getItem(PROJECT_STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (err) {
    console.error('Error retrieving projects:', err);
    return [];
  }
}

/**
 * Delete project by ID
 */
export function deleteProject(id: string): void {
  try {
    const projects = getAllProjects();
    const filtered = projects.filter(p => p.id !== id);
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(filtered));
    console.log(`✓ Project deleted: ${id}`);
  } catch (err) {
    console.error('Error deleting project:', err);
  }
}

/**
 * Export project as JSON file
 */
export function exportProject(project: ProjectData): void {
  try {
    const dataStr = JSON.stringify(project, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.name.replace(/\s+/g, '_')}_${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    console.log(`✓ Project exported: ${project.name}`);
  } catch (err) {
    console.error('Error exporting project:', err);
  }
}

/**
 * Import project from JSON file
 */
export async function importProject(file: File): Promise<ProjectData> {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const project = JSON.parse(e.target?.result as string) as ProjectData;
          project.id = `${project.id}_import_${Date.now()}`;
          saveProject(project);
          console.log(`✓ Project imported: ${project.name}`);
          resolve(project);
        } catch (err) {
          reject(new Error('Invalid project file'));
        }
      };
      reader.readAsText(file);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Create default pattern template
 */
export function createEmptyPattern(name: string = 'New Pattern'): PatternData {
  return {
    id: `pattern_${Date.now()}`,
    name,
    patterns: [
      Array(8).fill(null).map(() => Array(16).fill(false)),
      Array(8).fill(null).map(() => Array(16).fill(false)),
      Array(8).fill(null).map(() => Array(16).fill(false)),
      Array(8).fill(null).map(() => Array(16).fill(false)),
    ],
    bpm: 120,
    swing: 0,
    timestamp: Date.now(),
  };
}
