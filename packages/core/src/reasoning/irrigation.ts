import type {
  Advisory,
  AdvisoryInput,
  AdviceAction,
  Confidence,
  CropStageResult,
  SoilMoistureStatus,
  SoilTypeNormalized,
  WeatherAnalysis
} from '../contracts/types';
import type { Rule } from './rules';
import { ParameterResolver } from './resolver';

const resolver = new ParameterResolver();

export function normalizeSoilType(soil?: string): SoilTypeNormalized {
  if (!soil) return 'unknown';
  const s = soil.toLowerCase();
  if (s.includes('black') || s.includes('ಕಪ್ಪು')) return 'black';
  if (s.includes('red') || s.includes('ಕೆಂಪು')) return 'red';
  if (s.includes('loam') || s.includes('ಎರಡು')) return 'loamy';
  return 'unknown';
}

export function soilLabelEn(soil: SoilTypeNormalized): string {
  switch (soil) {
    case 'black': return 'Black Soil';
    case 'red': return 'Red Soil';
    case 'loamy': return 'Loamy Soil';
    default: return 'Soil type not specified';
  }
}

export function soilLabelKn(soil: SoilTypeNormalized): string {
  switch (soil) {
    case 'black': return 'ಕಪ್ಪು ಮಣ್ಣು';
    case 'red': return 'ಕೆಂಪು ಮಣ್ಣು';
    case 'loamy': return 'ಎರಡುಮಣ್ಣು';
    default: return 'ಮಣ್ಣಿನ ವಿಧ ನಮೂದಿಸಿಲ್ಲ';
  }
}

export function soilMoistureLabelEn(status: SoilMoistureStatus): string {
  switch (status) {
    case 'adequate': return 'Adequate moisture';
    case 'moderate': return 'Moderate / slightly dry';
    case 'dry': return 'Low / dry (moisture deficit)';
    case 'waterlogged': return 'Excess moisture / waterlogged';
    default: return 'Not measured / unknown';
  }
}

export function soilMoistureLabelKn(status: SoilMoistureStatus): string {
  switch (status) {
    case 'adequate': return 'ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ';
    case 'moderate': return 'ಮಧ್ಯಮ ತೇವಾಂಶ (ಸ್ವಲ್ಪ ಒಣಗುತ್ತಿದೆ)';
    case 'dry': return 'ತೇವಾಂಶ ಕಡಿಮೆ / ಮಣ್ಣು ಒಣಗಿದೆ';
    case 'waterlogged': return 'ಅತಿಯಾದ ತೇವಾಂಶ / ನೀರು ನಿಂತಿದೆ';
    default: return 'ಅಳೆಯಲಾಗಿಲ್ಲ / ತಿಳಿದಿಲ್ಲ';
  }
}

function getStageKc(stage: CropStageResult): number {
  const das = stage.das;
  if (stage.stageId === 'sowing_establishment') return 0.30;
  if (stage.stageId === 'vegetative') {
    if (das !== null && das >= 32) return 0.85;
    return 0.55;
  }
  if (stage.stageId === 'flowering') return 1.20;
  // Maturity
  if (das !== null && das >= 80) return 0.40;
  return 0.85;
}

function getSoilWaterParams(soil: SoilTypeNormalized, stage: CropStageResult): { tawMm: number; madFraction: number } {
  // Effective root depth increases by stage (0.3m sowing -> 0.7m veg -> 1.0m flowering/maturity)
  const rootDepthFactor =
    stage.stageId === 'sowing_establishment' ? 0.35 :
    stage.stageId === 'vegetative' ? 0.75 : 1.0;

  // Available water capacity by Dharwad soil types (approx mm/m: black ~130, loamy ~110, red ~80)
  const baseTaw =
    soil === 'black' ? 120 :
    soil === 'loamy' ? 100 :
    soil === 'red' ? 75 : 95;

  const tawMm = Math.round(baseTaw * rootDepthFactor);
  // Tighter MAD at critical flowering stage (0.40 vs 0.55 standard FAO-56)
  const madFraction = stage.stageId === 'flowering' ? 0.40 : 0.55;
  return { tawMm, madFraction };
}

/**
 * Stage-based, weather-aware maize irrigation advisory generator.
 * Never defaults to a hardcoded 60 mm recommendation across all farmers.
 */
export function generateIrrigationAdvisory(
  input: AdvisoryInput,
  stage: CropStageResult,
  weather: WeatherAnalysis
): Advisory {
  const district = (input.district || 'Dharwad').replace(/\(.*\)/g, '').trim();
  const soil = normalizeSoilType(input.soilType);
  const soilMoisture: SoilMoistureStatus = input.soilMoisture || 'unknown';
  const { tawMm, madFraction } = getSoilWaterParams(soil, stage);
  const rawMm = input.raw !== undefined ? input.raw : Math.round(tawMm * madFraction);

  const kc = getStageKc(stage);
  const dailyEtc = weather.et0MmDay !== null ? Math.round(weather.et0MmDay * kc * 10) / 10 : null;

  const rain24 = weather.forecastRain24hMm ?? 0;
  const rain72 = weather.forecastRain72hMm ?? 0;
  const rainReceived = weather.rainfallReceivedMm ?? 0;
  const hasExplicitDepletion = input.dToday !== undefined && input.dToday !== null;

  const limitationsEn: string[] = [];
  const limitationsKn: string[] = [];

  if (!weather.isAvailable) {
    limitationsEn.push('Live weather and rainfall forecast are unavailable; advice is based on crop stage and available farm information.');
    limitationsKn.push('ನೇರ ಹವಾಮಾನ ಮತ್ತು ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ; ಬೆಳೆಯ ಹಂತ ಮತ್ತು ಲಭ್ಯವಿರುವ ಜಮೀನಿನ ಮಾಹಿತಿಯನ್ನು ಆಧರಿಸಿ ಸಲಹೆ ನೀಡಲಾಗಿದೆ.');
  }
  if (soil === 'unknown') {
    limitationsEn.push('Soil type is not specified; water retention varies between black, red, and loamy soils.');
    limitationsKn.push('ಮಣ್ಣಿನ ವಿಧ ನಮೂದಿಸಿಲ್ಲ; ಕಪ್ಪು, ಕೆಂಪು ಮತ್ತು ಎರಡುಮಣ್ಣಿನಲ್ಲಿ ನೀರು ಹಿಡಿದಿಡುವ ಸಾಮರ್ಥ್ಯ ಭಿನ್ನವಾಗಿರುತ್ತದೆ.');
  }
  if (soilMoisture === 'unknown' && !hasExplicitDepletion) {
    limitationsEn.push('Current field soil moisture was not measured; check topsoil/root-zone moisture manually before irrigating.');
    limitationsKn.push('ಪ್ರಸ್ತುತ ಹೊಲದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಅಳೆಯಲಾಗಿಲ್ಲ; ನೀರು ಹಾಕುವ ಮೊದಲು ಬೇರು ವಲಯದ ಮಣ್ಣಿನ ತೇವಾಂಶವನ್ನು ಕೈಯಿಂದ ಪರೀಕ್ಷಿಸಿ.');
  }

  let action: AdviceAction = 'WAIT';
  let riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'LOW';
  let confidence: Confidence = (weather.isAvailable && (soilMoisture !== 'unknown' || hasExplicitDepletion)) ? 'HIGH' : 'MEDIUM';
  if (!weather.isAvailable && soilMoisture === 'unknown' && !hasExplicitDepletion) {
    confidence = 'LOW';
  }

  let recEn = '';
  let recKn = '';
  let expEn = '';
  let expKn = '';
  const precautionsEn: string[] = [];
  const precautionsKn: string[] = [];

  const dasLabel = stage.das !== null ? `${stage.das} DAS` : stage.rangeLabelEn;
  const dasLabelKn = stage.das !== null ? `${stage.das} ದಿನಗಳು` : stage.rangeLabelKn;

  // ── 1. Waterlogging / Heavy Rainfall Guard (all stages) ──
  if (soilMoisture === 'waterlogged' || (weather.isAvailable && (weather.waterloggingRisk || rainReceived >= 30))) {
    action = 'WAIT';
    riskLevel = 'HIGH';
    recEn = 'Do NOT irrigate. Excess moisture or heavy rainfall increases waterlogging risk — ensure open field drainage channels.';
    recKn = 'ನೀರು ಹಾಕಬೇಡಿ. ಅತಿಯಾದ ತೇವಾಂಶ ಅಥವಾ ಭಾರಿ ಮಳೆಯಿಂದ ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ — ತಕ್ಷಣ ಬಸಿಗಾಲುವೆ ತೆರೆದು ಹೆಚ್ಚುವರಿ ನೀರನ್ನು ಹೊರಹಾಕಿ.';
    expEn = `At ${stage.labelEn} (${dasLabel}), saturated root zones deprive maize roots of oxygen, stunting growth and inviting root rot${soil === 'black' ? ', especially in heavy black soil' : ''}.`;
    expKn = `${stage.labelKn} (${dasLabelKn}) ಹಂತದಲ್ಲಿ ಮಣ್ಣಿನಲ್ಲಿ ಅತಿಯಾದ ನೀರು ನಿಂತರೆ ಬೇರುಗಳಿಗೆ ಗಾಳಿ ಸಿಗದೆ ಬೆಳವಣಿಗೆ ಕುಂಠಿತವಾಗುತ್ತದೆ ಮತ್ತು ಬೇರು ಕೊಳೆ ರೋಗ ಬರಬಹುದು.`;
    precautionsEn.push('Clear field drainage furrows immediately so rainwater does not stagnate around maize roots.');
    precautionsKn.push('ಬೆಳೆಯ ಬುಡದಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಜಮೀನಿನ ಬಸಿಗಾಲುವೆಗಳನ್ನು ತಕ್ಷಣ ಸ್ವಚ್ಛಗೊಳಿಸಿ.');
  }
  // ── 2. Explicit Quantitative Water Balance Mode (when dToday is supplied by model/sensor/tests) ──
  else if (hasExplicitDepletion) {
    const dToday = Number(input.dToday);
    const rainThreshold = resolver.resolve<number>('irrigation_rain_threshold', { location: district }).value || 20;
    const isCritical = stage.stageId === 'flowering';
    const criticalThreshold = input.raw !== undefined ? 0.8 * rawMm : rawMm;

    if (dToday >= rawMm) {
      if (weather.isAvailable && rain72 >= rainThreshold && !(isCritical && rain24 < 5 && weather.heatStress)) {
        action = 'WAIT';
        riskLevel = 'MODERATE';
        recEn = `Postpone irrigation for 24–48 hours. Soil deficit is ${Math.round(dToday)} mm, but ${rain72} mm of rain is forecast over the next 72 hours.`;
        recKn = `24–48 ಗಂಟೆಗಳ ಕಾಲ ನೀರಾವರಿಯನ್ನು ಮುಂದೂಡಿ. ಮಣ್ಣಿನ ನೀರಿನ ಕೊರತೆ ${Math.round(dToday)} ಮಿ.ಮೀ ಇದ್ದರೂ, ಮುಂದಿನ 72 ಗಂಟೆಗಳಲ್ಲಿ ${rain72} ಮಿ.ಮೀ ಮಳೆ ನಿರೀಕ್ಷಿಸಲಾಗಿದೆ.`;
        expEn = 'Upcoming rainfall can replenish the root-zone moisture deficit and avoid wasted water or waterlogging.';
        expKn = 'ನಿರೀಕ್ಷಿತ ಮಳೆಯು ಬೇರು ವಲಯದ ತೇವಾಂಶವನ್ನು ಮರುಪೂರಣಗೊಳಿಸುವುದರಿಂದ ಹೆಚ್ಚುವರಿ ನೀರಿನ ವೆಚ್ಚ ಮತ್ತು ಜಲಾವೃತವನ್ನು ತಡೆಯಬಹುದು.';
      } else {
        action = 'IRRIGATE';
        riskLevel = isCritical ? 'CRITICAL' : 'HIGH';
        const targetMm = stage.stageId === 'sowing_establishment' ? Math.min(25, Math.round(dToday)) : Math.round(dToday);
        recEn = `Irrigate today with approximately ${targetMm} mm (${stage.stageId === 'sowing_establishment' ? 'light irrigation' : 'root-zone replenishment'}) as soil moisture deficit (${Math.round(dToday)} mm) has reached the threshold (${rawMm} mm).`;
        recKn = `ಮಣ್ಣಿನ ನೀರಿನ ಕೊರತೆ (${Math.round(dToday)} ಮಿ.ಮೀ) ಸುರಕ್ಷಿತ ಮಿತಿಯನ್ನು (${rawMm} ಮಿ.ಮೀ) ತಲುಪಿರುವುದರಿಂದ ಇಂದು ಸುಮಾರು ${targetMm} ಮಿ.ಮೀ ${stage.stageId === 'sowing_establishment' ? 'ಹಗುರ ನೀರಾವರಿ' : 'ನೀರು'} ಒದಗಿಸಿ.`;
        expEn = `At ${stage.labelEn}, soil depletion exceeds the allowable limit${dailyEtc ? ` (estimated crop water use ~${dailyEtc} mm/day)` : ''}.`;
        expKn = `${stage.labelKn} ಹಂತದಲ್ಲಿ ಮಣ್ಣಿನ ತೇವಾಂಶ ಕೊರತೆ ಮಿತಿಯನ್ನು ಮೀರಿದೆ${dailyEtc ? ` (ದೈನಂದಿನ ಬೆಳೆ ನೀರಿನ ಬೇಡಿಕೆ ಸುಮಾರು ${dailyEtc} ಮಿ.ಮೀ/ದಿನ)` : ''}.`;
      }
    } else if (isCritical && dToday >= criticalThreshold && (!weather.isAvailable || rain24 < 10)) {
      action = 'IRRIGATE';
      riskLevel = 'HIGH';
      const targetMm = Math.round(dToday);
      recEn = `Irrigate promptly (~${targetMm} mm). Maize is in the critical Flowering Stage (${dasLabel}) where early water stress harms pollination.`;
      recKn = `ತಕ್ಷಣ ಸುಮಾರು ${targetMm} ಮಿ.ಮೀ ನೀರು ನೀಡಿ. ಮೆಕ್ಕೆಜೋಳವು ನಿರ್ಣಾಯಕ ಹೂವು/ತೆನೆ ಹಂತದಲ್ಲಿದೆ (${dasLabelKn}), ಈ ಸಮಯದಲ್ಲಿ ನೀರಿನ ಕೊರತೆಯಾದರೆ ಕಾಳು ಕಟ್ಟುವಿಕೆಗೆ ಹಾನಿಯಾಗುತ್ತದೆ.`;
      expEn = 'Flowering (tasseling and silking) has a tighter water-stress threshold (80% of standard RAW) to prevent barren cobs and yield loss.';
      expKn = 'ಹೂವು ಮತ್ತು ತೆನೆ ಬರುವ ಹಂತದಲ್ಲಿ ಸ್ವಲ್ಪ ತೇವಾಂಶ ಕೊರತೆಯಾದರೂ ಪರಾಗಸ್ಪರ್ಶಕ್ಕೆ ತೊಂದರೆಯಾಗಿ ಇಳುವರಿ ಕಡಿಮೆಯಾಗುತ್ತದೆ.';
    } else {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `No irrigation needed today. Current soil moisture deficit (${Math.round(dToday)} mm) is within safe limits (${rawMm} mm).`;
      recKn = `ಇಂದು ನೀರು ಹಾಕುವ ಅಗತ್ಯವಿಲ್ಲ. ಪ್ರಸ್ತುತ ಮಣ್ಣಿನ ತೇವಾಂಶ ಕೊರತೆ (${Math.round(dToday)} ಮಿ.ಮೀ) ಸುರಕ್ಷಿತ ಮಿತಿಯ (${rawMm} ಮಿ.ಮೀ) ಒಳಗಿದೆ.`;
      expEn = 'Root-zone moisture remains adequate for current crop demand.';
      expKn = 'ಪ್ರಸ್ತುತ ಬೆಳೆಯ ಬೆಳವಣಿಗೆಗೆ ಮಣ್ಣಿನಲ್ಲಿ ಸಾಕಷ್ಟು ತೇವಾಂಶ ಲಭ್ಯವಿದೆ.';
    }
  }
  // ── 3. Stage-Specific Dynamic Decision Tree (qualitative soil moisture + live weather) ──
  else if (stage.stageId === 'sowing_establishment') {
    if (weather.isAvailable && (rain24 >= 10 || rain72 >= 15)) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Do not irrigate right now. Upcoming rainfall (${rain24} mm in 24h; ${rain72} mm in 72h) is expected to support germination and seedling establishment.`;
      recKn = `ಈಗ ನೀರು ಹಾಕಬೇಡಿ. ಮುಂದಿನ ಮಳೆ (${rain24} ಮಿ.ಮೀ / 24 ಗಂ; ${rain72} ಮಿ.ಮೀ / 72 ಗಂ) ಬೀಜ ಮೊಳಕೆಯೊಡೆಯಲು ಮತ್ತು ಸಸಿ ಬೆಳವಣಿಗೆಗೆ ಸಾಕಾಗಲಿದೆ.`;
      expEn = 'During 0–15 DAS, excess water causes soil crusting, poor aeration, and seed rotting.';
      expKn = 'ಬಿತ್ತನೆಯ 0–15 ದಿನಗಳ ಹಂತದಲ್ಲಿ ಹೆಚ್ಚು ನೀರು ಹಾಕಿದರೆ ಮಣ್ಣು ಗಟ್ಟಿಯಾಗಿ ಮೊಳಕೆ ಒಡೆಯಲು ತೊಂದರೆಯಾಗಬಹುದು ಅಥವಾ ಬೀಜ ಕೊಳೆಯಬಹುದು.';
    } else if (soilMoisture === 'adequate') {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = 'Avoid unnecessary heavy irrigation. Current soil moisture is adequate for germination and early seedling root growth.';
      recKn = 'ಅನಾವಶ್ಯಕವಾಗಿ ಭಾರಿ ನೀರಾವರಿ ನೀಡಬೇಡಿ. ಬೀಜ ಮೊಳಕೆಯೊಡೆಯಲು ಮತ್ತು ಸಸಿ ಬೇರು ಬಿಡಲು ಮಣ್ಣಿನಲ್ಲಿ ಸಾಕಷ್ಟು ತೇವಾಂಶವಿದೆ.';
      expEn = 'Maize at 0–15 DAS has shallow roots and low water demand (Kc ≈ 0.30). Over-irrigation lowers soil temperature and risks damping-off.';
      expKn = '0–15 ದಿನಗಳ ಹಂತದಲ್ಲಿ ಮೆಕ್ಕೆಜೋಳದ ಬೇರುಗಳು ಆಳವಾಗಿರುವುದಿಲ್ಲ ಮತ್ತು ನೀರಿನ ಬೇಡಿಕೆ ಕಡಿಮೆ ಇರುತ್ತದೆ. ಹೆಚ್ಚು ನೀರು ಹಾಕಿದರೆ ಸಸಿ ಕೊಳೆಯುವ ಅಪಾಯವಿರುತ್ತದೆ.';
    } else if (soilMoisture === 'dry' || (soilMoisture === 'moderate' && weather.heatStress && rain72 < 5)) {
      action = 'IRRIGATE';
      riskLevel = weather.heatStress ? 'HIGH' : 'MODERATE';
      const lightRange = soil === 'red' ? '15–20 mm' : '20–25 mm';
      recEn = `Give a light irrigation only (${lightRange}, avoiding flooding) to ensure uniform seed germination and seedling survival.`;
      recKn = `ಮೊಳಕೆ ಮತ್ತು ಸಸಿ ಉಳಿವಿಗಾಗಿ ಕೇವಲ ಹಗುರ ನೀರಾವರಿ (${lightRange}, ಹೊಲದಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ) ಮಾತ್ರ ನೀಡಿ.`;
      expEn = `Soil is dry${weather.heatStress ? ' under high temperatures' : ''} and no significant rain is expected${weather.isAvailable ? ` (${rain72} mm in 72h)` : ''}. Light wetting keeps the top 5–8 cm moist without waterlogging.`;
      expKn = `ಮಣ್ಣು ಒಣಗಿದ್ದು${weather.heatStress ? ' ಬಿಸಿಲು ಹೆಚ್ಚಿರುವುದರಿಂದ' : ''} ಮಳೆಯ ನಿರೀಕ್ಷೆಯೂ ಕಡಿಮೆ ಇದೆ. ಹಗುರ ನೀರಾವರಿಯು ಮೇಲ್ಪದರದ ಮಣ್ಣನ್ನು ತೇವವಾಗಿರಿಸುತ್ತದೆ.`;
    } else {
      action = 'SCOUT';
      riskLevel = 'LOW';
      recEn = 'Check topsoil moisture (5–7 cm depth) before irrigating. At Sowing/Establishment (0–15 DAS), apply only a light irrigation if the seedbed is dry; skip if moist.';
      recKn = 'ನೀರು ಹಾಕುವ ಮೊದಲು 5–7 ಸೆಂ.ಮೀ ಆಳದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರೀಕ್ಷಿಸಿ. ಬಿತ್ತನೆ ಹಂತದಲ್ಲಿ (0–15 ದಿನ) ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಮಾತ್ರ ಹಗುರ ನೀರು ನೀಡಿ; ತೇವವಿದ್ದರೆ ಬೇಡ.';
      expEn = 'Without measured soil moisture, heavy irrigation at 0–15 DAS must be avoided to protect germinating seeds.';
      expKn = 'ಮಣ್ಣಿನ ತೇವಾಂಶ ಖಚಿತವಾಗದೆ ಬಿತ್ತನೆ ಹಂತದಲ್ಲಿ ಭಾರಿ ನೀರು ನೀಡುವುದನ್ನು ತಪ್ಪಿಸಬೇಕು.';
    }
  } else if (stage.stageId === 'vegetative') {
    const roughRange = soil === 'black' ? '40–50 mm' : soil === 'red' ? '30–35 mm' : '35–45 mm';
    if (weather.isAvailable && (rain24 >= 12 || rain72 >= 20)) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Postpone irrigation and monitor rainfall. ${rain24} mm in 24h (${rain72} mm in 72h) is forecast, which should meet vegetative water needs.`;
      recKn = `ನೀರಾವರಿಯನ್ನು ಮುಂದೂಡಿ ಮತ್ತು ಮಳೆಯನ್ನು ಗಮನಿಸಿ. ಮುಂದಿನ 24 ಗಂಟೆಗಳಲ್ಲಿ ${rain24} ಮಿ.ಮೀ (72 ಗಂ: ${rain72} ಮಿ.ಮೀ) ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಇದೆ.`;
      expEn = `During Vegetative Stage (${dasLabel}), moderate rainfall replenishes the expanding root zone and saves irrigation.`;
      expKn = `ಬೆಳವಣಿಗೆ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ನಿರೀಕ್ಷಿತ ಮಳೆಯು ಬೇರು ವಲಯದ ತೇವಾಂಶವನ್ನು ಕಾಪಾಡುತ್ತದೆ.`;
    } else if (soilMoisture === 'adequate') {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = 'No irrigation needed right now. Soil moisture is adequate for vegetative leaf and root growth; recheck in 3–4 days.';
      recKn = 'ಈಗ ನೀರು ಹಾಕುವ ಅಗತ್ಯವಿಲ್ಲ. ಎಲೆ ಮತ್ತು ಬೇರು ಬೆಳವಣಿಗೆಗೆ ಮಣ್ಣಿನಲ್ಲಿ ಸಾಕಷ್ಟು ತೇವಾಂಶವಿದೆ; 3–4 ದಿನಗಳ ನಂತರ ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.';
      expEn = `Adequate moisture supports steady root elongation${dailyEtc ? ` (current crop ETc ≈ ${dailyEtc} mm/day)` : ''}.`;
      expKn = `ಸಾಕಷ್ಟು ತೇವಾಂಶವಿರುವುದರಿಂದ ಬೇರುಗಳು ಚೆನ್ನಾಗಿ ಬೆಳೆಯುತ್ತವೆ${dailyEtc ? ` (ಪ್ರಸ್ತುತ ಬೆಳೆ ನೀರಿನ ಬಳಕೆ ≈ ${dailyEtc} ಮಿ.ಮೀ/ದಿನ)` : ''}.`;
    } else if (soilMoisture === 'dry' || (soilMoisture === 'moderate' && (weather.heatStress || weather.moderateHeat) && rain72 < 10)) {
      action = 'IRRIGATE';
      riskLevel = weather.heatStress ? 'HIGH' : 'MODERATE';
      recEn = `Irrigate in furrows (provisional guide ~${roughRange} for ${soilLabelEn(soil)}, adjusted to field soak) to relieve vegetative moisture deficit.`;
      recKn = `ಬೆಳವಣಿಗೆ ಹಂತದ ನೀರಿನ ಕೊರತೆ ನೀಗಿಸಲು ಸಾಲುಗಳಲ್ಲಿ ನೀರು ಹಾಯಿಸಿ (${soilLabelKn(soil)} ಗೆ ತಾತ್ಕಾಲಿಕ ಅಂದಾಜು ~${roughRange}, ಹೊಲದ ಹೀರುವಿಕೆಗೆ ತಕ್ಕಂತೆ).`;
      expEn = `Low soil moisture combined with ${weather.isAvailable ? `${weather.currentTempC}°C temperature and low 72h rain (${rain72} mm)` : 'dry field conditions'} restricts leaf expansion and stalk vigor.`;
      expKn = `ಮಣ್ಣಿನ ತೇವಾಂಶ ಕಡಿಮೆಯಿದ್ದು${weather.isAvailable ? ` ${weather.currentTempC}°C ತಾಪಮಾನ ಮತ್ತು ಕಡಿಮೆ ಮಳೆ ಮುನ್ಸೂಚನೆ (${rain72} ಮಿ.ಮೀ)` : ''} ಇರುವುದರಿಂದ ಕಾಂಡ ಮತ್ತು ಎಲೆಗಳ ಬೆಳವಣಿಗೆಗೆ ನೀರು ಅಗತ್ಯ.`;
    } else {
      action = 'SCOUT';
      riskLevel = weather.heatStress ? 'MODERATE' : 'LOW';
      recEn = `Check soil moisture at 15 cm root depth before deciding. ${dailyEtc ? `Estimated crop water demand is ~${dailyEtc} mm/day. ` : ''}Irrigate only if soil feels dry and crumbles without holding shape.`;
      recKn = `ನಿರ್ಧರಿಸುವ ಮೊದಲು 15 ಸೆಂ.ಮೀ ಆಳದ ಮಣ್ಣಿನ ತೇವಾಂಶವನ್ನು ಪರೀಕ್ಷಿಸಿ. ${dailyEtc ? `ಅಂದಾಜು ದೈನಂದಿನ ನೀರಿನ ಬೇಡಿಕೆ ~${dailyEtc} ಮಿ.ಮೀ. ` : ''}ಮಣ್ಣು ಒಣಗಿ ಪುಡಿಯಾಗುತ್ತಿದ್ದರೆ ಮಾತ್ರ ನೀರು ಕೊಡಿ.`;
      expEn = 'Because exact soil moisture is unknown, avoid applying a fixed depth without checking root-zone moisture.';
      expKn = 'ನಿಖರ ಮಣ್ಣಿನ ತೇವಾಂಶ ತಿಳಿದಿಲ್ಲದ ಕಾರಣ, ಹೊಲವನ್ನು ಪರೀಕ್ಷಿಸದೆ ಒಂದೇ ಪ್ರಮಾಣದ ನೀರು ಹಾಕಬಾರದು.';
    }
  } else if (stage.stageId === 'flowering') {
    const floweringRange = soil === 'black' ? '45–55 mm' : soil === 'red' ? '30–40 mm' : '35–45 mm';
    // Flowering is critical: do not delay irrigation on dry/moderate stress unless strong immediate rain (<24h) is arriving
    if (weather.isAvailable && rain24 >= 15 && soilMoisture !== 'dry') {
      action = 'WAIT';
      riskLevel = 'MODERATE';
      recEn = `Hold irrigation for 24 hours and verify rainfall. ${rain24} mm of rain is forecast within 24 hours. If rain fails, irrigate immediately.`;
      recKn = `24 ಗಂಟೆಗಳ ಕಾಲ ನೀರಾವರಿಯನ್ನು ತಡೆಹಿಡಿದು ಮಳೆಯನ್ನು ಗಮನಿಸಿ (${rain24} ಮಿ.ಮೀ ನಿರೀಕ್ಷಿತ). ಮಳೆ ಬರದಿದ್ದರೆ ತಕ್ಷಣ ನೀರು ನೀಡಿ.`;
      expEn = 'Flowering Stage (46–65 DAS) is highly sensitive to water stress, so only imminent 24h rainfall justifies waiting.';
      expKn = 'ಹೂವು ಮತ್ತು ತೆನೆ ಹಂತ (46–65 ದಿನ) ನೀರಿನ ಕೊರತೆಗೆ ಅತ್ಯಂತ ಸೂಕ್ಷ್ಮವಾಗಿದೆ; ಮುಂದಿನ 24 ಗಂಟೆಗಳಲ್ಲಿ ಖಚಿತ ಮಳೆ ಇದ್ದರೆ ಮಾತ್ರ ಕಾಯಬಹುದು.';
    } else if (soilMoisture === 'adequate' && !weather.heatStress) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = 'Soil moisture is currently adequate for flowering; monitor daily, especially if temperatures rise above 32°C.';
      recKn = 'ಹೂವು ಹಂತಕ್ಕೆ ಸದ್ಯಕ್ಕೆ ಮಣ್ಣಿನಲ್ಲಿ ತೇವಾಂಶ ಸಾಕಾಗಿದೆ; ತಾಪಮಾನ 32°C ಮೀರಿದರೆ ಪ್ರತಿದಿನ ತೇವಾಂಶವನ್ನು ಗಮನಿಸಿ.';
      expEn = `Crop water demand peaks at Flowering (Kc ≈ 1.20${dailyEtc ? `, ETc ≈ ${dailyEtc} mm/day` : ''}).`;
      expKn = `ಹೂವು/ತೆನೆ ಹಂತದಲ್ಲಿ ಮೆಕ್ಕೆಜೋಳದ ನೀರಿನ ಬೇಡಿಕೆ ಗರಿಷ್ಠ ಮಟ್ಟದಲ್ಲಿರುತ್ತದೆ${dailyEtc ? ` (ETc ≈ ${dailyEtc} ಮಿ.ಮೀ/ದಿನ)` : ''}.`;
    } else if (soilMoisture === 'dry' || soilMoisture === 'moderate' || (weather.heatStress && rain24 < 5)) {
      action = 'IRRIGATE';
      riskLevel = (soilMoisture === 'dry' || weather.heatStress) ? 'CRITICAL' : 'HIGH';
      recEn = `Irrigate without delay (~${floweringRange} provisional guide for ${soilLabelEn(soil)}, or until root zone is evenly moist). Avoid water stress during tasseling/silking.`;
      recKn = `ವಿಳಂಬ ಮಾಡದೆ ನೀರು ನೀಡಿ (${soilLabelKn(soil)} ಗೆ ತಾತ್ಕಾಲಿಕ ಅಂದಾಜು ~${floweringRange}). ತೆನೆ ಮತ್ತು ರೇಷ್ಮೆ ಬರುವ ಹಂತದಲ್ಲಿ ನೀರಿನ ಕೊರತೆಯಾಗದಂತೆ ನೋಡಿಕೊಳ್ಳಿ.`;
      expEn = `Flowering (46–65 DAS) is the most drought-sensitive stage of maize; high temperature${weather.isAvailable && weather.currentTempC !== null ? ` (${weather.currentTempC}°C)` : ''} and moisture deficit cause poor pollination and unfilled cobs.`;
      expKn = `ಹೂವು/ತೆನೆ ಹಂತದಲ್ಲಿ ನೀರಿನ ಕೊರತೆಯಾದರೆ ಪರಾಗಸ್ಪರ್ಶಕ್ಕೆ ಧಕ್ಕೆಯಾಗಿ ತೆನೆಗಳಲ್ಲಿ ಕಾಳುಗಳು ಕಟ್ಟುವುದಿಲ್ಲ ಮತ್ತು ಇಳುವರಿ ಭಾರಿ ಪ್ರಮಾಣದಲ್ಲಿ ಕುಸಿಯುತ್ತದೆ.`;
      precautionsEn.push('Prefer light, uniform irrigation (alternate-furrow if needed) rather than delaying until leaves roll.');
      precautionsKn.push('ಎಲೆಗಳು ಸುರುಳಿಯಾಗುವವರೆಗೆ ಕಾಯದೆ ಸಮವಾಗಿ ನೀರು ಹಾಯಿಸಿ.');
    } else {
      action = 'SCOUT';
      riskLevel = 'HIGH';
      recEn = `Inspect field moisture immediately (15–20 cm depth). Because maize is in the critical Flowering Stage (${dasLabel}), irrigate promptly if soil is even moderately dry${weather.isAvailable && rain24 < 10 ? ' and 24h rain forecast is low' : ''}.`;
      recKn = `ತಕ್ಷಣ ಹೊಲದ ಮಣ್ಣಿನ ತೇವಾಂಶ (15–20 ಸೆಂ.ಮೀ ಆಳ) ಪರಿಶೀಲಿಸಿ. ಬೆಳೆಯು ನಿರ್ಣಾಯಕ ಹೂವು ಹಂತದಲ್ಲಿರುವುದರಿಂದ (${dasLabelKn}) ಮಣ್ಣು ಸ್ವಲ್ಪ ಒಣಗಿದ್ದರೂ ತಕ್ಷಣ ನೀರು ನೀಡಿ.`;
      expEn = `At flowering, crop evapotranspiration is at peak (${dailyEtc ? `~${dailyEtc} mm/day` : 'Kc ≈ 1.20'}). Water stress must be prevented immediately.`;
      expKn = `ಈ ಹಂತದಲ್ಲಿ ಬೆಳೆಯ ನೀರಿನ ಬಳಕೆ ಗರಿಷ್ಠವಾಗಿರುವುದರಿಂದ ನೀರಿನ ಕೊರತೆಯನ್ನು ತಕ್ಷಣ ತಪ್ಪಿಸಬೇಕು.`;
    }
  } else {
    // ── Maturity Stage (66–90+ DAS) ──
    const isLateDryDown = stage.das !== null && stage.das >= 80;
    if (isLateDryDown) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Do not irrigate (${dasLabel}). Maize is nearing physiological maturity/harvest; withhold water to allow natural grain dry-down.`;
      recKn = `ನೀರು ಹಾಕಬೇಡಿ (${dasLabelKn}). ಬೆಳೆಯು ಕೊಯ್ಲು / ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿದೆ; ಕಾಳುಗಳು ಒಣಗಲು ನೀರಾವರಿಯನ್ನು ನಿಲ್ಲಿಸಿ.`;
      expEn = 'Irrigation after ~80 DAS does not add grain weight and can delay harvesting, promote cob rot, or cause lodging.';
      expKn = '80 ದಿನಗಳ ನಂತರ ನೀರು ಹಾಕುವುದರಿಂದ ಕಾಳಿನ ತೂಕ ಹೆಚ್ಚಾಗುವುದಿಲ್ಲ; ಬದಲಾಗಿ ಕೊಯ್ಲು ವಿಳಂಬವಾಗಿ ತೆನೆ ಕೊಳೆಯಬಹುದು ಅಥವಾ ಗಿಡ ಬೀಳಬಹುದು.';
    } else if (weather.isAvailable && (rain24 >= 10 || rain72 >= 15)) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Skip irrigation. Upcoming rainfall (${rain72} mm over 72h) will cover remaining grain-filling moisture needs.`;
      recKn = `ನೀರಾವರಿ ಬೇಡ. ಮುಂದಿನ 72 ಗಂಟೆಗಳಲ್ಲಿ ${rain72} ಮಿ.ಮೀ ಮಳೆ ನಿರೀಕ್ಷಿಸಿರುವುದರಿಂದ ಕಾಳು ತುಂಬಲು ಅಗತ್ಯ ತೇವಾಂಶ ಸಿಗಲಿದೆ.`;
      expEn = 'Remaining crop water demand drops steadily during grain filling and maturity (66–90+ DAS).';
      expKn = 'ಕಾಳು ತುಂಬುವ ಮತ್ತು ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿ ಬೆಳೆಯ ನೀರಿನ ಬೇಡಿಕೆ ಕ್ರಮೇಣ ಕಡಿಮೆಯಾಗುತ್ತದೆ.';
    } else if (soilMoisture === 'dry' && !isLateDryDown && (!weather.isAvailable || rain72 < 5)) {
      action = 'IRRIGATE';
      riskLevel = 'MODERATE';
      const lightMature = soil === 'red' ? '25–30 mm' : '30–35 mm';
      recEn = `Give one light irrigation (~${lightMature}) only if grains are still in soft/dough stage and soil is dry; stop irrigation once milk-line nears maturity.`;
      recKn = `ಕಾಳುಗಳು ಇನ್ನೂ ಹಾಲು/ಮೃದು ಹಂತದಲ್ಲಿದ್ದು ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಮಾತ್ರ ಒಂದು ಹಗುರ ನೀರಾವರಿ (~${lightMature}) ನೀಡಿ; ನಂತರ ನೀರು ನಿಲ್ಲಿಸಿ.`;
      expEn = `At ${dasLabel}, mild soil moisture helps complete grain filling if soil is severely dry, but heavy watering is unnecessary.`;
      expKn = `${dasLabelKn} ಹಂತದಲ್ಲಿ ಮಣ್ಣು ತೀರಾ ಒಣಗಿದ್ದರೆ ಕಾಳು ಪೂರ್ಣವಾಗಿ ತುಂಬಲು ಹಗುರ ನೀರಾವರಿ ಸಹಾಯಕ; ಭಾರಿ ನೀರಾವರಿ ಅಗತ್ಯವಿಲ್ಲ.`;
    } else {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Avoid unnecessary irrigation at Maturity Stage (${dasLabel}). Existing moisture is normally sufficient unless early grain-fill shows severe wilting.`;
      recKn = `ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ಅನಾವಶ್ಯಕ ನೀರಾವರಿ ತಪ್ಪಿಸಿ. ಗಿಡಗಳು ತೀವ್ರವಾಗಿ ಬಾಡಿದರೆ ಹೊರತು ಹೆಚ್ಚಿನ ನೀರು ಅಗತ್ಯವಿಲ್ಲ.`;
      expEn = 'Over-irrigating during late grain fill wastes water and increases lodging and fungal cob rot risk.';
      expKn = 'ಕಾಳು ಪಕ್ವವಾಗುವ ಸಮಯದಲ್ಲಿ ಹೆಚ್ಚು ನೀರು ಹಾಕಿದರೆ ಗಿಡ ಬೀಳುವ ಮತ್ತು ಶಿಲೀಂಧ್ರ ರೋಗದ ಅಪಾಯ ಹೆಚ್ಚುತ್ತದೆ.';
    }
  }

  // Common weather precautions
  if (weather.isAvailable) {
    if (weather.heatStress) {
      precautionsEn.push(`High temperature (${weather.currentTempC ?? weather.maxTempC}°C) increases evaporation — irrigate in early morning or late evening.`);
      precautionsKn.push(`ಹೆಚ್ಚಿನ ತಾಪಮಾನ (${weather.currentTempC ?? weather.maxTempC}°C) ಆವಿಯಾಗುವಿಕೆಯನ್ನು ಹೆಚ್ಚಿಸುತ್ತದೆ — ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ವೇಳೆ ನೀರು ಹಾಯಿಸಿ.`);
    }
    if (rain72 > 0 && action === 'IRRIGATE') {
      precautionsEn.push(`Keep an eye on forecast rain (${rain72} mm / 72h); reduce irrigation depth if rain starts earlier.`);
      precautionsKn.push(`ಮಳೆ ಮುನ್ಸೂಚನೆ (${rain72} ಮಿ.ಮೀ / 72 ಗಂ) ಗಮನಿಸಿ; ಮಳೆ ಬೇಗನೆ ಬಂದರೆ ನೀರು ಹಾಯಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ.`);
    }
  } else {
    precautionsEn.push('Live weather was not reachable; check local sky and RSK weather bulletin before irrigating.');
    precautionsKn.push('ನೇರ ಹವಾಮಾನ ಮಾಹಿತಿ ಸಿಗದ ಕಾರಣ ನೀರು ಹಾಕುವ ಮೊದಲು ಸ್ಥಳೀಯ ಮಳೆ ಸೂಚನೆಯನ್ನು ಗಮನಿಸಿ.');
  }

  if (precautionsEn.length === 0) {
    precautionsEn.push('Check root-zone moisture by hand (15 cm depth) before starting irrigation.');
    precautionsKn.push('ನೀರು ಹಾಯಿಸುವ ಮೊದಲು 15 ಸೆಂ.ಮೀ ಆಳದ ಮಣ್ಣಿನ ತೇವಾಂಶವನ್ನು ಕೈಯಿಂದ ಪರೀಕ್ಷಿಸಿ.');
  }

  const facts: Advisory['facts'] = [
    { label: 'Crop Stage', value: `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}`, source: 'Dynamic Phenology' },
    { label: 'Location', value: district, source: 'Farm Profile' },
    { label: 'Soil Type', value: soilLabelEn(soil), source: 'Farm Profile' },
    {
      label: 'Soil Moisture',
      value: hasExplicitDepletion ? `${Math.round(Number(input.dToday))} mm deficit` : soilMoistureLabelEn(soilMoisture),
      source: hasExplicitDepletion ? 'Water Balance' : 'Field Input'
    },
    {
      label: 'Current Weather',
      value: weather.isAvailable ? weather.currentSummaryEn : 'Unavailable',
      source: weather.isAvailable ? 'Weather API' : 'System'
    },
    {
      label: 'Rainfall Forecast',
      value: weather.isAvailable ? weather.forecastSummaryEn : 'Unavailable',
      source: weather.isAvailable ? 'Weather API' : 'System'
    },
    { label: 'Risk Level', value: riskLevel, source: 'Irrigation Engine' }
  ];

  if (dailyEtc !== null) {
    facts.push({ label: 'Estimated Crop ETc', value: `${dailyEtc} mm/day`, source: 'Hargreaves + FAO-56 Kc' });
  }

  return {
    intent: 'irrigation_advice',
    headline: action,
    facts,
    confidence,
    evidence: {
      ruleIds: [`irrigation_${stage.stageId}_v2`],
      featureSnapshot: {
        stage: `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}`,
        das: stage.das,
        location: district,
        soil: soilLabelEn(soil),
        soilMoisture,
        currentTempC: weather.currentTempC,
        humidityPct: weather.humidityPct,
        windKph: weather.windKph,
        forecastRain24hMm: weather.forecastRain24hMm,
        forecastRain72hMm: weather.forecastRain72hMm,
        et0MmDay: weather.et0MmDay,
        dailyEtc,
        weatherAvailable: weather.isAvailable
      }
    },
    cautions: precautionsEn,
    nextCheck: null,
    templateId: 'irrigation_dynamic_v2',
    suggestedFollowUps:
      action === 'IRRIGATE'
        ? ['Why?', 'What if it rains?', 'What fertilizer at this stage?']
        : ['Why?', 'How to check soil moisture?', 'What if it does not rain?'],
    titleEn: `Irrigation Advisory — ${district}`,
    titleKn: `ನೀರಾವರಿ ಸಲಹೆ – ${district}`,
    riskLevel,
    stageInfo: stage,
    weatherSummary: {
      available: weather.isAvailable,
      currentEn: weather.currentSummaryEn,
      currentKn: weather.currentSummaryKn,
      forecastEn: weather.forecastSummaryEn,
      forecastKn: weather.forecastSummaryKn
    },
    recommendationEn: recEn,
    recommendationKn: recKn,
    explanationEn: expEn,
    explanationKn: expKn,
    precautionsEn,
    precautionsKn,
    limitationsEn,
    limitationsKn,
    needsClarification: soilMoisture === 'unknown' && !hasExplicitDepletion ? ['soil_moisture'] : undefined,
    isProvisional: !weather.isAvailable || soil === 'unknown' || (soilMoisture === 'unknown' && !hasExplicitDepletion)
  };
}

/**
 * Legacy Rule wrapper kept compatible with unit tests (rules.test.ts / scenarios.test.ts).
 */
export const irrigationRule: Rule = {
  id: 'irrigation_rule_v1',
  intent: 'irrigation_advice',
  priority: 100,
  evaluate: (_frame, features) => {
    if (!features.location) throw new Error('MISSING_FEATURE:location');
    if (!features.stage && !features.sowingDate && features.daysAfterSowing === undefined) {
      throw new Error('MISSING_FEATURE:stage');
    }
    return true;
  },
  generateAdvisory: (_frame, features) => {
    const rawStage = String(features.stage || '30 days');
    const isFlowering = /vt|r1|flower|4[6-9]|5\d|6[0-5]/i.test(rawStage);
    const stageResult: CropStageResult = {
      stageId: isFlowering ? 'flowering' : 'vegetative',
      labelEn: isFlowering ? 'Flowering Stage' : 'Vegetative Stage',
      labelKn: isFlowering ? 'ಹೂವು ಮತ್ತು ತೆನೆ ಹಂತ' : 'ಬೆಳವಣಿಗೆ ಹಂತ',
      das: null,
      rangeLabelEn: isFlowering ? '46–65 days' : '16–45 days',
      rangeLabelKn: isFlowering ? '46–65 ದಿನಗಳು' : '16–45 ದಿನಗಳು',
      subStage: isFlowering ? 'VT' : 'V4',
      phenologyStage: isFlowering ? 'flowering' : 'vegetative',
      source: 'manual_stage'
    };
    const weatherAnalysis: WeatherAnalysis = {
      isAvailable: true,
      isLive: false,
      source: 'cached',
      currentTempC: features.currentTempC ?? 29,
      minTempC: features.minTempC ?? 21,
      maxTempC: features.maxTempC ?? 31,
      conditionText: features.conditionText ?? 'Clear',
      humidityPct: features.humidityPct ?? 60,
      windKph: features.windKph ?? 10,
      rainfallReceivedMm: features.rainfallReceivedMm ?? 0,
      forecastRain24hMm: features.forecastRain24hMm ?? 0,
      forecastRain48to72hMm: features.forecastRain72h ?? 0,
      forecastRain72hMm: features.forecastRain72h ?? 0,
      rainChance24h: 10,
      et0MmDay: 4.5,
      heatStress: false,
      moderateHeat: false,
      lowTemp: false,
      highHumidity: false,
      highWind: false,
      heavyRain24h: false,
      significantRain24h: false,
      heavyRain72h: (features.forecastRain72h ?? 0) >= 25,
      significantRain72h: (features.forecastRain72h ?? 0) >= 15,
      waterloggingRisk: false,
      sprayingSuitable: true,
      leachingRisk: false,
      fawWeatherRisk: 'MODERATE',
      currentSummaryEn: 'Weather data active',
      currentSummaryKn: 'ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿದೆ',
      forecastSummaryEn: `72h total: ${features.forecastRain72h ?? 0} mm`,
      forecastSummaryKn: `ಒಟ್ಟು 72 ಗಂಟೆ: ${features.forecastRain72h ?? 0} ಮಿ.ಮೀ`
    };
    return generateIrrigationAdvisory(
      {
        district: features.location,
        soilType: features.soil,
        dToday: features.dToday,
        raw: features.raw,
        taw: features.taw
      },
      stageResult,
      weatherAnalysis
    );
  }
};
