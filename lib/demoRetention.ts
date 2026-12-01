import fs from 'node:fs';
import path from 'node:path';

/**
 * Top-level files and directories in temp-demos/ that MUST NEVER be deleted by retention sweeps.
 * - evidence-archives/: immutable audit evidence & compressed replays (cannot be re-downloaded if Valve expires them)
 * - parser-validation.dem: local validation fixture
 */
export const PROTECTED_TEMP_DEMO_ENTRIES = new Set(['evidence-archives', 'parser-validation.dem']);

export interface RetentionResult {
  scanned: number;
  removed: string[];
  keptProtected: string[];
  freedBytes: number;
}

export function cleanupTempDemos(
  dir: string,
  options: { maxAgeMs?: number; dryRun?: boolean; nowMs?: number } = {},
): RetentionResult {
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const dryRun = options.dryRun ?? false;
  const nowMs = options.nowMs ?? Date.now();
  const result: RetentionResult = { scanned: 0, removed: [], keptProtected: [], freedBytes: 0 };

  if (!fs.existsSync(dir)) return result;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (PROTECTED_TEMP_DEMO_ENTRIES.has(entry.name) || entry.isDirectory()) {
      result.keptProtected.push(entry.name);
      continue;
    }
    // Only clean temporary partial downloads (.part) and unpacked scratch demos (.dem)
    if (!entry.name.endsWith('.part') && !entry.name.endsWith('.dem')) continue;

    result.scanned++;
    const full = path.join(dir, entry.name);
    const st = fs.statSync(full);
    if (nowMs - st.mtimeMs >= maxAgeMs) {
      if (!dryRun) {
        fs.unlinkSync(full);
      }
      result.removed.push(entry.name);
      result.freedBytes += st.size;
    }
  }
  return result;
}

export function inspectTempDemos(dir: string) {
  let tempFiles = 0;
  let tempBytes = 0;
  let hasEvidenceArchives = false;
  if (fs.existsSync(dir)) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'evidence-archives' && entry.isDirectory()) {
        hasEvidenceArchives = true;
        continue;
      }
      if (entry.isDirectory() || PROTECTED_TEMP_DEMO_ENTRIES.has(entry.name)) continue;
      if (entry.name.endsWith('.part') || entry.name.endsWith('.dem')) {
        tempFiles++;
        tempBytes += fs.statSync(path.join(dir, entry.name)).size;
      }
    }
  }
  return { tempFiles, tempBytes, hasEvidenceArchives };
}
