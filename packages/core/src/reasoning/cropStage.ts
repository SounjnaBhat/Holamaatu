import type {
  CropStageResult,
  MaizeGrowthStageId,
  MaizeStageRangeConfig,
  MaizeSubStage,
  PhenologyStageKey
} from '../contracts/types';

/**
 * Configurable maize growth stage thresholds (Days After Sowing).
 * Can be overridden with locally validated KVK / UAS Dharwad recommendations.
 */
export const DEFAULT_MAIZE_STAGE_CONFIG: MaizeStageRangeConfig[] = [
  {
    id: 'sowing_establishment',
    minDas: 0,
    maxDas: 15,
    labelEn: 'Sowing / Establishment Stage',
    labelKn: 'ಬಿತ್ತನೆ / ಸಸಿ ಹಂತ',
    rangeLabelEn: '0–15 days',
    rangeLabelKn: '0–15 ದಿನಗಳು'
  },
  {
    id: 'vegetative',
    minDas: 16,
    maxDas: 45,
    labelEn: 'Vegetative Stage',
    labelKn: 'ಬೆಳವಣಿಗೆ ಹಂತ',
    rangeLabelEn: '16–45 days',
    rangeLabelKn: '16–45 ದಿನಗಳು'
  },
  {
    id: 'flowering',
    minDas: 46,
    maxDas: 65,
    labelEn: 'Flowering Stage',
    labelKn: 'ಹೂವು ಮತ್ತು ತೆನೆ ಹಂತ',
    rangeLabelEn: '46–65 days',
    rangeLabelKn: '46–65 ದಿನಗಳು'
  },
  {
    id: 'maturity',
    minDas: 66,
    maxDas: null,
    labelEn: 'Maturity Stage',
    labelKn: 'ಕಾಳು ತುಂಬುವ / ಕೊಯ್ಲು ಹಂತ',
    rangeLabelEn: '66–90+ days',
    rangeLabelKn: '66–90+ ದಿನಗಳು'
  }
];

function toCalendarUtcMs(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Parses an ISO (YYYY-MM-DD) or common date string into a calendar-safe Date.
 */
export function parseCalendarDate(dateStr?: string | null): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(y, m - 1, d);
      if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
        return dt;
      }
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(y, m - 1, d);
      if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
        return dt;
      }
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calculates Days After Sowing (DAS) from a sowing date relative to referenceDate.
 */
export function calculateDASFromSowingDate(sowingDate?: string | null, referenceDate: Date = new Date()): number | null {
  const parsed = parseCalendarDate(sowingDate);
  if (!parsed) return null;
  const diffDays = Math.floor((toCalendarUtcMs(referenceDate) - toCalendarUtcMs(parsed)) / 86400000);
  return Math.max(0, diffDays);
}

/**
 * Computes effective sowing date (YYYY-MM-DD) from a DAS integer.
 */
export function calculateSowingDateFromDAS(das: number, referenceDate: Date = new Date()): string {
  const clamped = Math.max(0, Math.round(das));
  const dt = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  dt.setDate(dt.getDate() - clamped);
  return formatIsoDate(dt);
}

/**
 * Maps DAS to sub-stage (VE, V4, V8, VT, R1, R3, R6) and legacy phenology stage key.
 */
export function mapDASToSubStage(das: number): { subStage: MaizeSubStage; phenologyStage: PhenologyStageKey } {
  if (das <= 15) return { subStage: 'VE', phenologyStage: 'sowing' };
  if (das <= 30) return { subStage: 'V4', phenologyStage: 'vegetative' };
  if (das <= 45) return { subStage: 'V8', phenologyStage: 'vegetative' };
  if (das <= 55) return { subStage: 'VT', phenologyStage: 'flowering' };
  if (das <= 65) return { subStage: 'R1', phenologyStage: 'flowering' };
  if (das <= 80) return { subStage: 'R3', phenologyStage: 'yield_formation' };
  return { subStage: 'R6', phenologyStage: 'ripening' };
}

/**
 * Classifies DAS into one of the configurable maize growth stages.
 */
export function classifyStageFromDAS(
  das: number,
  config: MaizeStageRangeConfig[] = DEFAULT_MAIZE_STAGE_CONFIG,
  source: 'sowing_date' | 'das' = 'das',
  sowingDate?: string
): CropStageResult {
  const safeDas = Math.max(0, Math.round(das));
  const matched =
    config.find((cfg) => safeDas >= cfg.minDas && (cfg.maxDas === null || safeDas <= cfg.maxDas)) ||
    config[config.length - 1];

  const { subStage, phenologyStage } = mapDASToSubStage(safeDas);

  return {
    stageId: matched.id,
    labelEn: matched.labelEn,
    labelKn: matched.labelKn,
    das: safeDas,
    sowingDate,
    rangeLabelEn: matched.rangeLabelEn,
    rangeLabelKn: matched.rangeLabelKn,
    subStage,
    phenologyStage,
    source
  };
}

function mapStageStringToResult(
  stageStr: string,
  config: MaizeStageRangeConfig[] = DEFAULT_MAIZE_STAGE_CONFIG
): CropStageResult | null {
  const s = stageStr.toLowerCase().trim();
  if (!s) return null;

  // Check if string contains explicit days (e.g., "30 days", "45d")
  const daysMatch = s.match(/(\d+)\s*(?:days?|das|d\b|ದಿನ)/i);
  if (daysMatch) {
    const das = parseInt(daysMatch[1], 10);
    if (!Number.isNaN(das)) {
      return classifyStageFromDAS(das, config, 'das');
    }
  }

  let stageId: MaizeGrowthStageId | null = null;
  let subStage: MaizeSubStage = 'V4';
  let phenologyStage: PhenologyStageKey = 'vegetative';

  if (s.includes('sow') || s.includes('seed') || s.includes('establish') || s === 've' || s.includes('ಬಿತ್ತನೆ') || s.includes('ಸಸಿ')) {
    stageId = 'sowing_establishment';
    subStage = 'VE';
    phenologyStage = 'sowing';
  } else if (s.includes('flower') || s.includes('tassel') || s.includes('silk') || s === 'vt' || s === 'r1' || s.includes('ಹೂವು') || s.includes('ತೆನೆ')) {
    stageId = 'flowering';
    subStage = s === 'r1' || s.includes('silk') ? 'R1' : 'VT';
    phenologyStage = 'flowering';
  } else if (s.includes('matur') || s.includes('grain') || s.includes('harvest') || s.includes('ripe') || s.includes('yield') || s === 'r3' || s === 'r6' || s.includes('ಕಾಳು') || s.includes('ಕೊಯ್ಲು')) {
    stageId = 'maturity';
    subStage = s === 'r6' || s.includes('harvest') || s.includes('ripe') ? 'R6' : 'R3';
    phenologyStage = subStage === 'R6' ? 'ripening' : 'yield_formation';
  } else if (s.includes('veg') || s.includes('growth') || /^v\d+/i.test(s) || s.includes('ಬೆಳವಣಿಗೆ')) {
    stageId = 'vegetative';
    subStage = s === 'v8' || s === 'v6' ? 'V8' : 'V4';
    phenologyStage = 'vegetative';
  }

  if (!stageId) return null;

  const cfg = config.find((c) => c.id === stageId) || config[0];
  return {
    stageId: cfg.id,
    labelEn: cfg.labelEn,
    labelKn: cfg.labelKn,
    das: null,
    rangeLabelEn: cfg.rangeLabelEn,
    rangeLabelKn: cfg.rangeLabelKn,
    subStage,
    phenologyStage,
    source: 'manual_stage'
  };
}

export interface DetectStageInput {
  sowingDate?: string | null;
  daysAfterSowing?: number | null;
  dasRecordedDate?: string | null;
  stageOverride?: string | null;
  allowManualStageFallback?: boolean;
  referenceDate?: Date;
  config?: MaizeStageRangeConfig[];
}

/**
 * Dynamic Maize Growth Stage Detector.
 * Priority:
 * 1. Sowing date (auto-calculates DAS dynamically against referenceDate)
 * 2. Days After Sowing (DAS) (advances automatically if dasRecordedDate is present)
 * 3. Explicit manual stage override ONLY when allowManualStageFallback is true
 * Never silently defaults to Sowing when sowing info is absent.
 */
export function detectMaizeGrowthStage(input: DetectStageInput): CropStageResult | null {
  const refDate = input.referenceDate || new Date();
  const cfg = input.config || DEFAULT_MAIZE_STAGE_CONFIG;

  if (input.sowingDate) {
    const das = calculateDASFromSowingDate(input.sowingDate, refDate);
    if (das !== null) {
      return classifyStageFromDAS(das, cfg, 'sowing_date', input.sowingDate);
    }
  }

  if (input.daysAfterSowing !== undefined && input.daysAfterSowing !== null && !Number.isNaN(Number(input.daysAfterSowing))) {
    let effectiveDas = Math.max(0, Math.round(Number(input.daysAfterSowing)));
    if (input.dasRecordedDate) {
      const elapsedSinceRecord = calculateDASFromSowingDate(input.dasRecordedDate, refDate);
      if (elapsedSinceRecord !== null && elapsedSinceRecord > 0) {
        effectiveDas += elapsedSinceRecord;
      }
    }
    const derivedSowingDate = calculateSowingDateFromDAS(effectiveDas, refDate);
    return classifyStageFromDAS(effectiveDas, cfg, 'das', derivedSowingDate);
  }

  if (input.allowManualStageFallback && input.stageOverride) {
    return mapStageStringToResult(input.stageOverride, cfg);
  }

  return null;
}

export interface ParsedSowingInfo {
  sowingDate?: string;
  daysAfterSowing?: number;
  dasRecordedDate?: string;
  source: 'sowing_date' | 'das';
}

const MONTH_NAMES: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11
};

/**
 * Extracts sowing date or DAS from natural-language farmer messages (English & Kannada).
 * Set `allowBareNumber` to true when the system specifically asked the user for sowing date/DAS.
 */
export function parseSowingInput(
  text: string,
  options: { allowBareNumber?: boolean; referenceDate?: Date } = {}
): ParsedSowingInfo | null {
  if (!text || typeof text !== 'string') return null;
  const refDate = options.referenceDate || new Date();
  const todayIso = formatIsoDate(refDate);
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  // 1. ISO date YYYY-MM-DD
  const isoMatch = trimmed.match(/\b(\d{4}-\d{1,2}-\d{1,2})\b/);
  if (isoMatch) {
    const dt = parseCalendarDate(isoMatch[1]);
    if (dt && toCalendarUtcMs(dt) <= toCalendarUtcMs(refDate)) {
      const iso = formatIsoDate(dt);
      const das = calculateDASFromSowingDate(iso, refDate);
      return { sowingDate: iso, daysAfterSowing: das ?? undefined, source: 'sowing_date' };
    }
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\b/);
  if (dmyMatch) {
    const dt = parseCalendarDate(dmyMatch[1]);
    if (dt && toCalendarUtcMs(dt) <= toCalendarUtcMs(refDate)) {
      const iso = formatIsoDate(dt);
      const das = calculateDASFromSowingDate(iso, refDate);
      return { sowingDate: iso, daysAfterSowing: das ?? undefined, source: 'sowing_date' };
    }
  }

  // 3. Natural month formats: "5 Nov", "Nov 5", "15 November 2026"
  const monthDayMatch = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(\d{4}))?\b/);
  const dayMonthMatch = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\b/);
  if (monthDayMatch || dayMonthMatch) {
    const day = Number(monthDayMatch ? monthDayMatch[1] : dayMonthMatch![2]);
    const monthName = monthDayMatch ? monthDayMatch[2] : dayMonthMatch![1];
    const yearStr = monthDayMatch ? monthDayMatch[3] : dayMonthMatch![3];
    const monthIdx = MONTH_NAMES[monthName];
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      let year = yearStr ? Number(yearStr) : refDate.getFullYear();
      let candidate = new Date(year, monthIdx, day);
      if (!yearStr && toCalendarUtcMs(candidate) > toCalendarUtcMs(refDate)) {
        candidate = new Date(year - 1, monthIdx, day);
      }
      if (toCalendarUtcMs(candidate) <= toCalendarUtcMs(refDate)) {
        const iso = formatIsoDate(candidate);
        const das = calculateDASFromSowingDate(iso, refDate);
        return { sowingDate: iso, daysAfterSowing: das ?? undefined, source: 'sowing_date' };
      }
    }
  }

  // 4. Relative words: today / yesterday
  if (/\b(sowed?\s+today|planted\s+today)\b/.test(lower) || (options.allowBareNumber && (lower === 'today' || lower === 'ಇಂದು'))) {
    return { sowingDate: todayIso, daysAfterSowing: 0, dasRecordedDate: todayIso, source: 'sowing_date' };
  }
  if (/\b(sowed?\s+yesterday|planted\s+yesterday)\b/.test(lower) || (options.allowBareNumber && (lower === 'yesterday' || lower === 'ನಿನ್ನೆ' || lower === 'ನೆನ್ನೆ'))) {
    const sowingDate = calculateSowingDateFromDAS(1, refDate);
    return { sowingDate, daysAfterSowing: 1, dasRecordedDate: todayIso, source: 'das' };
  }

  // 5. Explicit DAS / days patterns (English & Kannada)
  // Avoid matching "next 3 days", "72 hours", "next 24h", "60 mm", "15%"
  const cleanedForDays = lower
    .replace(/next\s+\d+\s*(?:days?|hours?|h|hrs?)/g, '')
    .replace(/\b(?:24|48|72)\s*(?:h|hr|hrs|hours)\b/g, '')
    .replace(/\d+(?:\.\d+)?\s*(?:mm|%|kg|g|ml|litre|liter|km\/h|kph|c|°c)\b/g, '');

  const dasPatterns = [
    /(?:sown|planted|sowing|seeded|crop\s+is|maize\s+is|it\s+is|been)?\s*(\d{1,3})\s*(?:days?\s*(?:ago|old|since\s+sowing|after\s+sowing)?|das\b)/i,
    /(\d{1,3})\s*(?:ದಿನಗಳ\s*ಹಿಂದೆ|ದಿನಗಳು|ದಿನದ|ದಿನ)/
  ];

  for (const pat of dasPatterns) {
    const m = cleanedForDays.match(pat);
    if (m) {
      const das = parseInt(m[1], 10);
      if (!Number.isNaN(das) && das >= 0 && das <= 150) {
        return {
          sowingDate: calculateSowingDateFromDAS(das, refDate),
          daysAfterSowing: das,
          dasRecordedDate: todayIso,
          source: 'das'
        };
      }
    }
  }

  // 6. Weeks or months ago
  const weeksMatch = cleanedForDays.match(/(\d{1,2})\s*(?:weeks?\s*(?:ago|old)?|ವಾರ(?:ಗಳ)?\s*(?:ಹಿಂದೆ)?)/i);
  if (weeksMatch) {
    const das = parseInt(weeksMatch[1], 10) * 7;
    if (das >= 0 && das <= 150) {
      return {
        sowingDate: calculateSowingDateFromDAS(das, refDate),
        daysAfterSowing: das,
        dasRecordedDate: todayIso,
        source: 'das'
      };
    }
  }

  const monthsMatch = cleanedForDays.match(/(\d)\s*(?:months?\s*(?:ago|old)?|ತಿಂಗಳ(?:ು)?\s*(?:ಹಿಂದೆ)?)/i);
  if (monthsMatch) {
    const das = parseInt(monthsMatch[1], 10) * 30;
    if (das >= 0 && das <= 150) {
      return {
        sowingDate: calculateSowingDateFromDAS(das, refDate),
        daysAfterSowing: das,
        dasRecordedDate: todayIso,
        source: 'das'
      };
    }
  }

  // 7. Bare number only when the system specifically prompted for sowing date / DAS
  if (options.allowBareNumber) {
    const bare = trimmed.match(/^(\d{1,3})$/);
    if (bare) {
      const das = parseInt(bare[1], 10);
      if (das >= 0 && das <= 150) {
        return {
          sowingDate: calculateSowingDateFromDAS(das, refDate),
          daysAfterSowing: das,
          dasRecordedDate: todayIso,
          source: 'das'
        };
      }
    }
  }

  return null;
}
