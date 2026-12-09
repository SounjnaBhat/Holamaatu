import type { Advisory } from '../contracts/types';

export function getVariantIndex(sessionId: string, turnIndex: number, variantCount: number): number {
  let hash = 0;
  const str = `${sessionId}_${turnIndex}`;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % variantCount;
}

export const PEST_TRANSLATIONS: Record<string, string> = {
  'faw': 'ಲದ್ದಿ ಹುಳು (Fall Armyworm)',
  'fall armyworm': 'ಲದ್ದಿ ಹುಳು (Fall Armyworm)',
  'fall army': 'ಲದ್ದಿ ಹುಳು (Fall Armyworm)',
  'pests': 'ಕೀಟಗಳು',
};

export const RISK_TRANSLATIONS: Record<string, string> = {
  'CRITICAL': 'ಅತಿ ಹೆಚ್ಚಿನ ಅಪಾಯ',
  'HIGH': 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
  'MODERATE': 'ಮಧ್ಯಮ ಅಪಾಯ',
  'LOW': 'ಕಡಿಮೆ ಅಪಾಯ',
  'UNKNOWN': 'ಅನಿಶ್ಚಿತ',
};

export const CHEMICAL_TRANSLATIONS: Record<string, string> = {
  'Scout first — consult RSK before spraying': 'ಮೊದಲು ಹೊಲ ಪರಿಶೀಲಿಸಿ — ಸಿಂಪಡಿಸುವ ಮುನ್ನ ಸ್ಥಳೀಯ ರೈತ ಸಂಪರ್ಕ ಕೇಂದ್ರ (RSK) ಸಂಪರ್ಕಿಸಿ',
  'Emamectin benzoate 5% SG (0.4 g/litre)': 'ಎಮಾಮೆಕ್ಟಿನ್ ಬೆಂಜೋಯೆಟ್ 5% SG (ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ 0.4 ಗ್ರಾಂ)',
  'Spinetoram 11.7% SC (0.5 ml/litre)': 'ಸ್ಪಿನೆಟೋರಮ್ 11.7% SC (ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ 0.5 ಮಿ.ಲೀ)',
  'Chlorantraniliprole 18.5% SC (0.4 ml/litre)': 'ಕ್ಲೋರಾಂಟ್ರಾನಿಲಿಪ್ರೋಲ್ 18.5% SC (ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ 0.4 ಮಿ.ಲೀ)',
};

export const LOCATION_TRANSLATIONS: Record<string, string> = {
  'DHARWAD': 'ಧಾರವಾಡ',
  'Dharwad': 'ಧಾರವಾಡ',
  'HUBLI': 'ಹುಬ್ಬಳ್ಳಿ',
  'Hubli': 'ಹುಬ್ಬಳ್ಳಿ',
  'BELAGAVI': 'ಬೆಳಗಾವಿ',
  'Belagavi': 'ಬೆಳಗಾವಿ',
  'HAVERI': 'ಹಾವೇರಿ',
  'Haveri': 'ಹಾವೇರಿ',
  'GADAG': 'ಗದಗ',
  'Gadag': 'ಗದಗ',
};

export const STAGE_TRANSLATIONS: Record<string, string> = {
  'sowing': 'ಬಿತ್ತನೆ / ಸಸಿ ಹಂತ (0–15 ದಿನಗಳು)',
  'sowing / establishment stage': 'ಬಿತ್ತನೆ / ಸಸಿ ಹಂತ (0–15 ದಿನಗಳು)',
  'seedling': 'ಬಿತ್ತನೆ / ಸಸಿ ಹಂತ (0–15 ದಿನಗಳು)',
  'vegetative': 'ಬೆಳವಣಿಗೆ ಹಂತ (16–45 ದಿನಗಳು)',
  'vegetative stage': 'ಬೆಳವಣಿಗೆ ಹಂತ (16–45 ದಿನಗಳು)',
  'flowering': 'ಹೂವು ಮತ್ತು ತೆನೆ ಹಂತ (46–65 ದಿನಗಳು)',
  'flowering stage': 'ಹೂವು ಮತ್ತು ತೆನೆ ಹಂತ (46–65 ದಿನಗಳು)',
  'maturity': 'ಕಾಳು ತುಂಬುವ / ಕೊಯ್ಲು ಹಂತ (66–90+ ದಿನಗಳು)',
  'maturity stage': 'ಕಾಳು ತುಂಬುವ / ಕೊಯ್ಲು ಹಂತ (66–90+ ದಿನಗಳು)',
  'v4': 'ಬೆಳವಣಿಗೆ ಹಂತ (V4)',
  'v6': 'ಬೆಳವಣಿಗೆ ಹಂತ (V6)',
  'v8': 'ಬೆಳವಣಿಗೆ ಹಂತ (V8)',
  'vt': 'ಹೂವು / ತೆನೆ ಹಂತ (VT)',
  'r1': 'ರೇಷ್ಮೆ ಹಂತ (R1)',
};

export function translateStage(stage: string, lang: string): string {
  if (lang !== 'kn' || !stage) return stage;
  const key = stage.toLowerCase().trim();
  if (STAGE_TRANSLATIONS[key]) return STAGE_TRANSLATIONS[key];
  for (const [k, v] of Object.entries(STAGE_TRANSLATIONS)) {
    if (key.includes(k)) return v;
  }
  return stage;
}

export function translateLocation(loc: string, lang: string): string {
  if (lang !== 'kn' || !loc) return loc;
  return LOCATION_TRANSLATIONS[loc] || LOCATION_TRANSLATIONS[loc.toUpperCase()] || loc;
}

export function translateText(text: string, lang: string): string {
  if (lang !== 'kn' || !text) return text;
  if (CHEMICAL_TRANSLATIONS[text]) return CHEMICAL_TRANSLATIONS[text];
  if (RISK_TRANSLATIONS[text]) return RISK_TRANSLATIONS[text];
  if (PEST_TRANSLATIONS[text.toLowerCase()]) return PEST_TRANSLATIONS[text.toLowerCase()];
  if (LOCATION_TRANSLATIONS[text]) return LOCATION_TRANSLATIONS[text];
  return text;
}

/**
 * Renders any structured advisory into the standardized 8-section body
 * (plus follow-up questions appended by MaizeAdvisorCore) in English or Kannada.
 */
export function renderAdvisoryTemplate(
  advisory: Advisory,
  sessionId: string,
  turnIndex: number,
  stageFallback: string,
  lang: string = 'en'
): string {
  const isKn = lang === 'kn';
  const locationFact = advisory.facts.find((f) => f.label === 'Location');
  const rawLocation = locationFact ? String(locationFact.value) : 'Dharwad';
  const location = translateLocation(rawLocation, lang);

  // Use rich structured fields from the new dynamic advisory modules
  if (advisory.recommendationEn || advisory.recommendationKn) {
    const rawTitle = isKn ? (advisory.titleKn || advisory.titleEn || '') : (advisory.titleEn || '');
    const title = isKn ? rawTitle.replace(rawLocation, location) : rawTitle;

    const stageStr = advisory.stageInfo
      ? (isKn
        ? `${advisory.stageInfo.labelKn}${advisory.stageInfo.das !== null ? ` (${advisory.stageInfo.das} ದಿನಗಳು)` : ` (${advisory.stageInfo.rangeLabelKn})`}`
        : `${advisory.stageInfo.labelEn}${advisory.stageInfo.das !== null ? ` (${advisory.stageInfo.das} DAS)` : ` (${advisory.stageInfo.rangeLabelEn})`}`)
      : (isKn ? translateStage(stageFallback, 'kn') : stageFallback);

    const weatherLine = advisory.weatherSummary
      ? (isKn ? advisory.weatherSummary.currentKn : advisory.weatherSummary.currentEn)
      : (isKn ? 'ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ' : 'Weather data unavailable');

    const rainLine = advisory.weatherSummary
      ? (isKn ? advisory.weatherSummary.forecastKn : advisory.weatherSummary.forecastEn)
      : (isKn ? 'ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ' : 'Rainfall forecast unavailable');

    const lines: string[] = [];
    if (title) lines.push(`**${title}**`);
    lines.push('');
    lines.push(isKn ? `**ಪ್ರಸ್ತುತ ಬೆಳೆ ಹಂತ:** ${stageStr}` : `**Current crop stage:** ${stageStr}`);
    lines.push(isKn ? `**ಪ್ರಸ್ತುತ ಹವಾಮಾನ:** ${weatherLine}` : `**Current weather:** ${weatherLine}`);
    lines.push(isKn ? `**ಮಳೆ ಮುನ್ಸೂಚನೆ:** ${rainLine}` : `**Expected rainfall:** ${rainLine}`);

    const soilMoistureFact = advisory.facts.find((f) => f.label === 'Soil Moisture');
    if (soilMoistureFact) {
      const smVal = String(soilMoistureFact.value);
      lines.push(isKn ? `**ಮಣ್ಣಿನ ತೇವಾಂಶ:** ${translateSoilMoistureValueKn(smVal)}` : `**Soil moisture status:** ${smVal}`);
    }

    if (advisory.riskLevel) {
      const riskDisplay = isKn ? (RISK_TRANSLATIONS[advisory.riskLevel] || advisory.riskLevel) : advisory.riskLevel;
      lines.push(isKn ? `**ಅಪಾಯದ ಮಟ್ಟ:** ${riskDisplay}` : `**Risk level:** ${riskDisplay}`);
    }

    const rec = isKn ? (advisory.recommendationKn || advisory.recommendationEn) : advisory.recommendationEn;
    if (rec) {
      lines.push('');
      lines.push(isKn ? '**ಶಿಫಾರಸು:**' : '**Recommendation:**');
      lines.push(rec);
    }

    const exp = isKn ? (advisory.explanationKn || advisory.explanationEn) : advisory.explanationEn;
    if (exp) {
      lines.push('');
      lines.push(isKn ? '**ಏಕೆ ಈ ಸಲಹೆ?**' : '**Why this advice?**');
      lines.push(exp);
    }

    const precautions = isKn
      ? (advisory.precautionsKn && advisory.precautionsKn.length > 0 ? advisory.precautionsKn : advisory.cautions)
      : (advisory.precautionsEn && advisory.precautionsEn.length > 0 ? advisory.precautionsEn : advisory.cautions);

    if (precautions && precautions.length > 0) {
      lines.push('');
      lines.push(isKn ? '**ಮುನ್ನೆಚ್ಚರಿಕೆ:**' : '**Precautions:**');
      for (const p of precautions) {
        lines.push(`- ${p}`);
      }
    }

    const limitations = isKn ? advisory.limitationsKn : advisory.limitationsEn;
    if (limitations && limitations.length > 0) {
      lines.push('');
      lines.push(isKn ? '**ಗಮನಿಸಬೇಕಾದ ಮಿತಿಗಳು:**' : '**Data limitations:**');
      for (const l of limitations) {
        lines.push(`- ${l}`);
      }
    }

    return lines.join('\n');
  }

  // Fallback for minimal/legacy advisory fixtures
  const _variant = getVariantIndex(sessionId, turnIndex, 2);
  void _variant;
  return isKn ? `ಶಿಫಾರಸು (${location}): ${advisory.headline}.` : `Recommendation (${location}): ${advisory.headline}.`;
}

function translateSoilMoistureValueKn(val: string): string {
  const lower = val.toLowerCase();
  if (lower.includes('adequate')) return 'ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ';
  if (lower.includes('moderate')) return 'ಮಧ್ಯಮ ತೇವಾಂಶ (ಸ್ವಲ್ಪ ಒಣಗುತ್ತಿದೆ)';
  if (lower.includes('waterlogged') || lower.includes('excess')) return 'ಅತಿಯಾದ ತೇವಾಂಶ / ನೀರು ನಿಂತಿದೆ';
  if (lower.includes('low') || lower.includes('dry')) return 'ತೇವಾಂಶ ಕಡಿಮೆ / ಮಣ್ಣು ಒಣಗಿದೆ';
  if (lower.includes('not measured') || lower.includes('unknown')) return 'ಅಳೆಯಲಾಗಿಲ್ಲ (ಹೊಲದಲ್ಲಿ ಕೈಯಿಂದ ಪರೀಕ್ಷಿಸಿ)';
  if (lower.includes('deficit')) return val.replace('mm deficit', 'ಮಿ.ಮೀ ನೀರಿನ ಕೊರತೆ');
  return val;
}
