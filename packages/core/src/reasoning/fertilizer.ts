import type {
  Advisory,
  AdvisoryInput,
  AdviceAction,
  Confidence,
  CropStageResult,
  PreviousFertilizerStatus,
  SoilMoistureStatus,
  SoilTestResults,
  WeatherAnalysis
} from '../contracts/types';
import { ParameterResolver } from './resolver';
import { normalizeSoilType, soilLabelEn, soilLabelKn } from './irrigation';

const resolver = new ParameterResolver();

function formatNutrientVsProductEn(nKg: number, pKg: number, kKg: number, ureaKg: number, dapKg: number, mopKg: number): string {
  const nutrients = [`${nKg} kg N`, pKg > 0 ? `${pKg} kg P₂O₅` : null, kKg > 0 ? `${kKg} kg K₂O` : null].filter(Boolean).join(' + ');
  const products = [
    ureaKg > 0 ? `Urea ~${ureaKg} kg/acre` : null,
    dapKg > 0 ? `DAP ~${dapKg} kg/acre` : null,
    mopKg > 0 ? `MOP ~${mopKg} kg/acre` : null
  ].filter(Boolean).join(', ');
  return `Nutrient requirement: ${nutrients}/acre | Equivalent products: ${products}`;
}

function formatNutrientVsProductKn(nKg: number, pKg: number, kKg: number, ureaKg: number, dapKg: number, mopKg: number): string {
  const nutrients = [`${nKg} ಕೆ.ಜಿ ಸಾರಜನಕ (N)`, pKg > 0 ? `${pKg} ಕೆ.ಜಿ ರಂಜಕ (P₂O₅)` : null, kKg > 0 ? `${kKg} ಕೆ.ಜಿ ಪೊಟ್ಯಾಷ್ (K₂O)` : null].filter(Boolean).join(' + ');
  const products = [
    ureaKg > 0 ? `ಯೂರಿಯಾ ~${ureaKg} ಕೆ.ಜಿ/ಎಕರೆ` : null,
    dapKg > 0 ? `ಡಿಎಪಿ (DAP) ~${dapKg} ಕೆ.ಜಿ/ಎಕರೆ` : null,
    mopKg > 0 ? `ಎಂಒಪಿ (MOP) ~${mopKg} ಕೆ.ಜಿ/ಎಕರೆ` : null
  ].filter(Boolean).join(', ');
  return `ಪೋಷಕಾಂಶದ ಅಗತ್ಯ: ${nutrients}/ಎಕರೆ | ಗೊಬ್ಬರದ ಪ್ರಮಾಣ: ${products}`;
}

/**
 * Stage-based, weather-aware maize fertilizer advisory generator.
 * Separates nutrient requirements (N, P2O5, K2O) from fertilizer product quantities (Urea, DAP, MOP).
 * Never emits a fixed 65 kg/acre recommendation across all stages.
 */
export function generateFertilizerAdvisory(
  input: AdvisoryInput,
  stage: CropStageResult,
  weather: WeatherAnalysis
): Advisory {
  const district = (input.district || 'Dharwad').replace(/\(.*\)/g, '').trim();
  const soil = normalizeSoilType(input.soilType);
  const soilMoisture: SoilMoistureStatus = input.soilMoisture || 'unknown';
  const prevFert: PreviousFertilizerStatus = input.previousFertilizer || {};
  const soilTest: SoilTestResults = input.soilTest || {};
  const variety = input.varietyType || 'unknown';
  const das = stage.das;
  const dasLabel = das !== null ? `${das} DAS` : stage.rangeLabelEn;
  const dasLabelKn = das !== null ? `${das} ದಿನಗಳು` : stage.rangeLabelKn;

  const rain24 = weather.forecastRain24hMm ?? 0;
  const rain72 = weather.forecastRain72hMm ?? 0;

  const limitationsEn: string[] = [];
  const limitationsKn: string[] = [];

  if (!weather.isAvailable) {
    limitationsEn.push('Live weather & rainfall forecast are unavailable; check local rain forecast before applying fertilizer.');
    limitationsKn.push('ನೇರ ಹವಾಮಾನ ಮತ್ತು ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ; ಗೊಬ್ಬರ ಹಾಕುವ ಮೊದಲು ಸ್ಥಳೀಯ ಮಳೆ ಪರಿಸ್ಥಿತಿಯನ್ನು ಗಮನಿಸಿ.');
  }
  if (!soilTest.available) {
    limitationsEn.push('Soil test results (Soil Health Card) are not provided; doses are provisional UAS Dharwad baseline estimates.');
    limitationsKn.push('ಮಣ್ಣು ಪರೀಕ್ಷಾ ವರದಿ ಲಭ್ಯವಿಲ್ಲ; ಇವು ಧಾರವಾಡ ಕೃಷಿ ವಿಶ್ವವಿದ್ಯಾಲಯದ ತಾತ್ಕಾಲಿಕ ಅಂದಾಜು ಪ್ರಮಾಣಗಳಾಗಿವೆ.');
  }
  if (variety === 'unknown') {
    limitationsEn.push('Irrigated vs. rainfed hybrid variety is not specified; verify exact split with RSK.');
    limitationsKn.push('ನೀರಾವರಿ ಅಥವಾ ಮಳೆಯಾಶ್ರಿತ ತಳಿ ವಿವರ ನೀಡಿಲ್ಲ; ನಿಖರ ಪ್ರಮಾಣಕ್ಕಾಗಿ RSK ಸಂಪರ್ಕಿಸಿ.');
  }

  let action: AdviceAction = 'WAIT';
  let riskLevel: 'LOW' | 'MODERATE' | 'HIGH' = 'LOW';
  let confidence: Confidence = weather.isAvailable ? 'MEDIUM' : 'LOW';
  let recEn = '';
  let recKn = '';
  let expEn = '';
  let expKn = '';
  const precautionsEn: string[] = [];
  const precautionsKn: string[] = [];
  let needsClarification: string[] | undefined = undefined;

  let nutrientSummaryEn = '0 kg N / 0 kg P₂O₅ / 0 kg K₂O';
  let productSummaryEn = 'None right now (0 kg/acre)';

  const isHeavyRainLeach = weather.isAvailable && (rain24 >= 15 || rain72 >= 25 || weather.leachingRisk);
  const isWaterlogged = soilMoisture === 'waterlogged' || (weather.isAvailable && weather.waterloggingRisk);
  const isDrySoil = soilMoisture === 'dry';

  // Resolve stage-based N top-dressing dose from compiled KB (n_schedule)
  const kbSubStage = stage.subStage === 'V8' ? 'V6' : stage.subStage;
  let kbUreaKg = 0;
  try {
    kbUreaKg = resolver.resolve<number>('n_schedule', { location: district, stage: kbSubStage }).value || 0;
  } catch {
    kbUreaKg = stage.stageId === 'vegetative' ? 25 : stage.stageId === 'flowering' ? 10 : 0;
  }

  // ── 1. Maturity Stage (66–90+ DAS): never apply fertilizer ──
  if (stage.stageId === 'maturity') {
    action = 'WAIT';
    riskLevel = 'LOW';
    confidence = 'HIGH';
    recEn = `Do NOT apply fertilizer at Maturity Stage (${dasLabel}). Nutrient uptake for grain yield is largely complete; late nitrogen wastes input cost and delays harvest.`;
    recKn = `ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ರಸಗೊಬ್ಬರ ಹಾಕಬೇಡಿ. ಈ ಹಂತದಲ್ಲಿ ಬೆಳೆಗೆ ಹೆಚ್ಚಿನ ಪೋಷಕಾಂಶದ ಅಗತ್ಯವಿರುವುದಿಲ್ಲ; ತಡವಾಗಿ ಗೊಬ್ಬರ ಹಾಕುವುದರಿಂದ ಹಣ ವ್ಯರ್ಥವಾಗುತ್ತದೆ ಮತ್ತು ಕೊಯ್ಲು ವಿಳಂಬವಾಗುತ್ತದೆ.`;
    expEn = 'Applying Urea or NPK after 65 DAS cannot increase grain number or size, and excess late nitrogen promotes lodging and fungal diseases.';
    expKn = '65 ದಿನಗಳ ನಂತರ ಯೂರಿಯಾ ಅಥವಾ ಗೊಬ್ಬರ ನೀಡುವುದರಿಂದ ಕಾಳಿನ ತೂಕ ಹೆಚ್ಚಾಗುವುದಿಲ್ಲ; ಬದಲಾಗಿ ಗಿಡ ಬೀಳುವ ಮತ್ತು ರೋಗ ಬರುವ ಸಾಧ್ಯತೆ ಹೆಚ್ಚಾಗುತ್ತದೆ.';
    nutrientSummaryEn = '0 kg N, 0 kg P₂O₅, 0 kg K₂O';
    productSummaryEn = '0 kg/acre (Not recommended)';
  }
  // ── 2. Unsuitable Weather / Soil Moisture Guards (Heavy Rain / Waterlogging / Bone-Dry Soil) ──
  else if (isWaterlogged || isHeavyRainLeach) {
    action = 'WAIT';
    riskLevel = 'HIGH';
    recEn = `Postpone fertilizer application right now. ${isWaterlogged ? 'Soil is waterlogged' : `Heavy rainfall is forecast (${rain24} mm in 24h; ${rain72} mm in 72h)`}, which creates severe nutrient leaching and surface runoff risk.`;
    recKn = `ಈಗ ರಸಗೊಬ್ಬರ ಹಾಕುವುದನ್ನು ಮುಂದೂಡಿ. ${isWaterlogged ? 'ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಂತಿರುವುದರಿಂದ' : `ಭಾರಿ ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಇರುವುದರಿಂದ (${rain24} ಮಿ.ಮೀ / 24 ಗಂ; ${rain72} ಮಿ.ಮೀ / 72 ಗಂ)`} ಗೊಬ್ಬರ ಕೊಚ್ಚಿಹೋಗುವ ಮತ್ತು ಪೋಷಕಾಂಶ ನಷ್ಟವಾಗುವ ಅಪಾಯವಿದೆ.`;
    expEn = 'Nitrogen (Urea) dissolves rapidly and leaches below the maize root zone during heavy rainfall or waterlogged conditions.';
    expKn = 'ಭಾರಿ ಮಳೆ ಅಥವಾ ನೀರು ನಿಂತಿರುವಾಗ ಯೂರಿಯಾ ಗೊಬ್ಬರ ಬೇಗನೆ ಕರಗಿ ಬೇರುಗಳ ವ್ಯಾಪ್ತಿಯಿಂದ ಕೆಳಕ್ಕೆ ಇಳಿದು ಅಥವಾ ನೀರಿನೊಂದಿಗೆ ಹರಿದು ನಷ್ಟವಾಗುತ್ತದೆ.';
    precautionsEn.push('Wait until heavy rain passes and excess water drains, leaving moist (not saturated) soil.');
    precautionsKn.push('ಮಳೆ ನಿಂತು ಹೆಚ್ಚುವರಿ ನೀರು ಬಸಿದುಹೋಗಿ ಮಣ್ಣು ಹದವಾದ ತೇವಾಂಶಕ್ಕೆ ಬಂದ ನಂತರವೇ ಗೊಬ್ಬರ ಹಾಕಿ.');
  }
  // ── 3. Sowing / Establishment Stage (0–15 DAS) ──
  else if (stage.stageId === 'sowing_establishment') {
    if (prevFert.basalApplied === undefined || prevFert.basalApplied === null) {
      action = 'INFORM';
      riskLevel = 'MODERATE';
      needsClarification = ['previous_fertilizer'];
      recEn = `Before recommending fertilizer at Sowing/Establishment (${dasLabel}), please confirm: Did you already apply basal fertilizer (DAP/MOP/NPK) at sowing? Do NOT apply nitrogen top-dressing (Urea) during 0–15 DAS.`;
      recKn = `ಬಿತ್ತನೆ/ಸಸಿ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ಗೊಬ್ಬರ ಶಿಫಾರಸು ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ತಿಳಿಸಿ: ಬಿತ್ತನೆಯ ಸಮಯದಲ್ಲಿ ನೀವು ಮೂಲ ಗೊಬ್ಬರ (DAP/MOP/NPK) ಹಾಕಿದ್ದೀರಾ? 0–15 ದಿನಗಳ ಹಂತದಲ್ಲಿ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಬೇಡಿ.`;
      expEn = 'Basal phosphorus (P) and potassium (K) are needed at or near sowing for root establishment, whereas nitrogen top-dressing is only needed later (20–25+ DAS).';
      expKn = 'ಬೇರುಗಳ ಬೆಳವಣಿಗೆಗೆ ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ ರಂಜಕ (P) ಮತ್ತು ಪೊಟ್ಯಾಷ್ (K) ಮೂಲ ಗೊಬ್ಬರವಾಗಿ ಬೇಕಾಗುತ್ತದೆ; ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರವನ್ನು ನಂತರ (20–25+ ದಿನ) ಮಾತ್ರ ನೀಡಬೇಕು.';
      nutrientSummaryEn = 'Depends on basal status (avoid Urea top-dressing)';
      productSummaryEn = 'Confirm basal fertilizer status first';
    } else if (prevFert.basalApplied === true) {
      action = 'WAIT';
      riskLevel = 'LOW';
      confidence = weather.isAvailable ? 'HIGH' : 'MEDIUM';
      recEn = `No fertilizer needed right now (${dasLabel}). Since basal fertilizer was already applied, wait until 20–25 DAS (early Vegetative stage) for the first nitrogen top-dressing.`;
      recKn = `ಈಗ ಗೊಬ್ಬರ ಹಾಕುವ ಅಗತ್ಯವಿಲ್ಲ (${dasLabelKn}). ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಿರುವುದರಿಂದ, ಮೊದಲ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರಕ್ಕಾಗಿ 20–25 ದಿನಗಳ ಬೆಳವಣಿಗೆ ಹಂತದವರೆಗೆ ಕಾಯಿರಿ.`;
      expEn = 'Young seedlings (0–15 DAS) draw early nutrients from the seed and basal band; early Urea top-dressing causes seedling burn or leaching.';
      expKn = '0–15 ದಿನಗಳ ಸಸಿಗಳು ಮೂಲ ಗೊಬ್ಬರದಿಂದ ಪೋಷಕಾಂಶ ಪಡೆಯುತ್ತವೆ; ಈಗಲೇ ಯೂರಿಯಾ ಹಾಕಿದರೆ ಸಸಿಗಳು ಸುಟ್ಟುಹೋಗಬಹುದು ಅಥವಾ ನಷ್ಟವಾಗಬಹುದು.';
      nutrientSummaryEn = '0 kg N top-dress (Basal completed)';
      productSummaryEn = '0 kg/acre now (Wait until 20–25 DAS)';
    } else {
      // Basal was NOT applied yet
      if (isDrySoil) {
        action = 'WAIT';
        riskLevel = 'MODERATE';
        recEn = `Basal fertilizer is pending, but soil is currently dry. Ensure light moisture before band-placing basal DAP + MOP + starter Urea near the seedling row.`;
        recKn = `ಮೂಲ ಗೊಬ್ಬರ ಬಾಕಿ ಇದೆ, ಆದರೆ ಮಣ್ಣು ಒಣಗಿದೆ. ಸಸಿಗಳ ಸಾಲಿನ ಪಕ್ಕದಲ್ಲಿ ಮೂಲ ಗೊಬ್ಬರ (DAP + MOP + ಸ್ವಲ್ಪ ಯೂರಿಯಾ) ಹಾಕುವ ಮೊದಲು ಮಣ್ಣಿನಲ್ಲಿ ಸ್ವಲ್ಪ ತೇವಾಂಶ ಇರುವಂತೆ ನೋಡಿಕೊಳ್ಳಿ.`;
        expEn = 'Phosphorus and potassium need soil moisture to dissolve into the root zone without scorching young roots.';
        expKn = 'ರಂಜಕ ಮತ್ತು ಪೊಟ್ಯಾಷ್ ಬೇರುಗಳಿಗೆ ಸುಲಭವಾಗಿ ಸಿಗಲು ಮಣ್ಣಿನಲ್ಲಿ ಹದವಾದ ತೇವಾಂಶ ಅಗತ್ಯ.';
      } else {
        const isIrrigated = variety === 'irrigated_hybrid';
        const nKg = isIrrigated ? 19 : 11;
        const pKg = isIrrigated ? 30 : 20;
        const kKg = isIrrigated ? 15 : 10;
        const dapKg = isIrrigated ? 65 : 43;
        const mopKg = isIrrigated ? 25 : 17;
        const ureaKg = isIrrigated ? 15 : 8;
        action = 'APPLY_FERTILIZER';
        riskLevel = 'MODERATE';
        nutrientSummaryEn = `${nKg} kg N + ${pKg} kg P₂O₅ + ${kKg} kg K₂O / acre`;
        productSummaryEn = `DAP ~${dapKg} kg + MOP ~${mopKg} kg + Urea ~${ureaKg} kg / acre`;
        recEn = `Apply missed basal dose by side-band placement (3–5 cm away from seedlings, covered with moist soil) — ${formatNutrientVsProductEn(nKg, pKg, kKg, ureaKg, dapKg, mopKg)}. (Provisional ${isIrrigated ? 'irrigated' : 'rainfed baseline'} guide; adjust with soil test/RSK).`;
        recKn = `ತಪ್ಪಿದ ಮೂಲ ಗೊಬ್ಬರವನ್ನು ಸಸಿಗಳಿಂದ 3–5 ಸೆಂ.ಮೀ ದೂರದಲ್ಲಿ ಸಾಲಿನ ಪಕ್ಕದಲ್ಲಿ ಹಾಕಿ ಮಣ್ಣು ಮುಚ್ಚಿ — ${formatNutrientVsProductKn(nKg, pKg, kKg, ureaKg, dapKg, mopKg)}. (ಮಣ್ಣು ಪರೀಕ್ಷೆ/RSK ಪ್ರಕಾರ ಪ್ರಮಾಣ ಹೊಂದಿಸಿ).`;
        expEn = 'Phosphorus (DAP) and potassium (MOP) are immobile in soil and must be placed near early roots; separate them from direct seed contact.';
        expKn = 'ರಂಜಕ (DAP) ಮತ್ತು ಪೊಟ್ಯಾಷ್ (MOP) ಮಣ್ಣಿನಲ್ಲಿ ಬೇಗ ಚಲಿಸದ ಕಾರಣ ಆರಂಭಿಕ ಬೇರುಗಳ ಹತ್ತಿರವೇ ಬದಿಯಲ್ಲಿ ಹಾಕುವುದು ಅಗತ್ಯ.';
      }
    }
  }
  // ── 4. Vegetative Stage (16–45 DAS) ──
  else if (stage.stageId === 'vegetative') {
    const effectiveDas = das ?? 30;
    const isFirstWindow = effectiveDas <= 32;
    const alreadyDoneForWindow = isFirstWindow ? prevFert.firstTopDressApplied : prevFert.secondTopDressApplied;
    const prevKnown = isFirstWindow
      ? (prevFert.firstTopDressApplied !== undefined && prevFert.firstTopDressApplied !== null)
      : (prevFert.secondTopDressApplied !== undefined && prevFert.secondTopDressApplied !== null);

    if (effectiveDas < 20) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Wait until 20–25 DAS before the first nitrogen top-dressing (crop is currently ${dasLabel}). Check whether basal DAP/MOP was applied earlier.`;
      recKn = `ಮೊದಲ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರಕ್ಕೆ 20–25 ದಿನಗಳವರೆಗೆ ಕಾಯಿರಿ (ಪ್ರಸ್ತುತ ${dasLabelKn}). ಮೊದಲು ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಲಾಗಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.`;
      expEn = 'Top-dressing Urea too early (16–19 DAS) before rapid stem elongation increases nitrogen loss.';
      expKn = '20 ದಿನಗಳಿಗಿಂತ ಮೊದಲೇ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಿದರೆ ಬೆಳೆ ಪೂರ್ಣವಾಗಿ ಹೀರಿಕೊಳ್ಳದೆ ನಷ್ಟವಾಗುತ್ತದೆ.';
    } else if (!prevKnown) {
      action = 'INFORM';
      riskLevel = 'MODERATE';
      needsClarification = ['previous_fertilizer'];
      const windowNameEn = isFirstWindow ? 'first nitrogen top-dressing (20–32 DAS)' : 'second nitrogen top-dressing (33–45 DAS)';
      const windowNameKn = isFirstWindow ? 'ಮೊದಲ ಸಾರಜನಕ ಮೇಲುಗೊಬ್ಬರ (20–32 ದಿನ)' : 'ಎರಡನೇ ಸಾರಜನಕ ಮೇಲುಗೊಬ್ಬರ (33–45 ದಿನ)';
      recEn = `Your maize is in Vegetative Stage (${dasLabel}). Before I confirm a dose, have you already applied basal fertilizer and the ${windowNameEn}? (Provisional UAS Dharwad split at this stage is ~${kbUreaKg} kg/acre Urea = ${Math.round(kbUreaKg * 0.46 * 10) / 10} kg N/acre, only if not already applied and soil is moist).`;
      recKn = `ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳ ಬೆಳವಣಿಗೆ ಹಂತದಲ್ಲಿದೆ (${dasLabelKn}). ನಿಖರ ಸಲಹೆ ನೀಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ತಿಳಿಸಿ: ನೀವು ಈಗಾಗಲೇ ಮೂಲ ಗೊಬ್ಬರ ಮತ್ತು ${windowNameKn} ಹಾಕಿದ್ದೀರಾ? (ಇನ್ನೂ ಹಾಕದಿದ್ದರೆ ಮತ್ತು ಮಣ್ಣು ತೇವವಿದ್ದರೆ ಧಾರವಾಡ POP ಪ್ರಕಾರ ತಾತ್ಕಾಲಿಕ ಪ್ರಮಾಣ ~${kbUreaKg} ಕೆ.ಜಿ/ಎಕರೆ ಯೂರಿಯಾ = ${Math.round(kbUreaKg * 0.46 * 10) / 10} ಕೆ.ಜಿ ಸಾರಜನಕ).`;
      expEn = 'Never apply nitrogen top-dressing automatically just because the crop is in the vegetative stage — duplicate splits burn crops and waste fertilizer.';
      expKn = 'ಬೆಳೆ ಬೆಳವಣಿಗೆ ಹಂತದಲ್ಲಿದೆ ಎಂಬ ಒಂದೇ ಕಾರಣಕ್ಕೆ ಹಿಂದಿನ ಗೊಬ್ಬರ ವಿವರ ತಿಳಿಯದೆ ಮತ್ತೆ ಯೂರಿಯಾ ಹಾಕಬಾರದು.';
      nutrientSummaryEn = `Provisional split: ~${Math.round(kbUreaKg * 0.46 * 10) / 10} kg N/acre (if due)`;
      productSummaryEn = `~${kbUreaKg} kg/acre Urea (confirm prior applications first)`;
    } else if (alreadyDoneForWindow === true) {
      action = 'WAIT';
      riskLevel = 'LOW';
      confidence = weather.isAvailable ? 'HIGH' : 'MEDIUM';
      recEn = `No fertilizer application needed right now (${dasLabel}). This vegetative top-dressing split has already been completed.${isFirstWindow ? ' Plan the next split around 35–42 DAS if soil moisture is adequate.' : ''}`;
      recKn = `ಈಗ ಗೊಬ್ಬರ ಹಾಕುವ ಅಗತ್ಯವಿಲ್ಲ (${dasLabelKn}). ಈ ಹಂತದ ಮೇಲುಗೊಬ್ಬರ ಈಗಾಗಲೇ ನೀಡಲಾಗಿದೆ.${isFirstWindow ? ' ಮುಂದಿನ ಮೇಲುಗೊಬ್ಬರವನ್ನು 35–42 ದಿನಗಳಲ್ಲಿ ಮಣ್ಣಿನ ತೇವಾಂಶ ನೋಡಿ ನೀಡಿ.' : ''}`;
      expEn = 'Avoid double-dosing Urea within the same vegetative window, which increases lodging and pest susceptibility (including Fall Armyworm on lush soft tissue).';
      expKn = 'ಒಂದೇ ಹಂತದಲ್ಲಿ ಎರಡು ಬಾರಿ ಯೂರಿಯಾ ಹಾಕಿದರೆ ಗಿಡ ಅತಿಯಾಗಿ ಮೃದುವಾಗಿ ಕೀಟ ಬಾಧೆ ಮತ್ತು ಬೀಳುವ ಅಪಾಯ ಹೆಚ್ಚಾಗುತ್ತದೆ.';
    } else if (isDrySoil) {
      action = 'WAIT';
      riskLevel = 'MODERATE';
      recEn = `Top-dressing is due (${dasLabel}), but soil is currently dry. Irrigate lightly or wait for light soaking rain before applying ~${kbUreaKg} kg/acre Urea (~${Math.round(kbUreaKg * 0.46 * 10) / 10} kg N/acre).`;
      recKn = `ಮೇಲುಗೊಬ್ಬರ ನೀಡುವ ಸಮಯವಾಗಿದೆ (${dasLabelKn}), ಆದರೆ ಮಣ್ಣು ಒಣಗಿದೆ. ~${kbUreaKg} ಕೆ.ಜಿ/ಎಕರೆ ಯೂರಿಯಾ (~${Math.round(kbUreaKg * 0.46 * 10) / 10} ಕೆ.ಜಿ N) ಹಾಕುವ ಮೊದಲು ಹಗುರ ನೀರು ಕೊಡಿ ಅಥವಾ ಮಳೆಗಾಗಿ ಕಾಯಿರಿ.`;
      expEn = 'Applying Urea on dry soil causes ammonia volatilization loss to the air and prevents nitrogen uptake.';
      expKn = 'ಒಣ ಮಣ್ಣಿನಲ್ಲಿ ಯೂರಿಯಾ ಹಾಕಿದರೆ ಸಾರಜನಕ ಗಾಳಿಯಲ್ಲಿ ಆವಿಯಾಗಿ ನಷ್ಟವಾಗುತ್ತದೆ ಮತ್ತು ಬೇರುಗಳಿಗೆ ಸಿಗುವುದಿಲ್ಲ.';
    } else {
      // Ready to apply top-dressing!
      const nKg = Math.round(kbUreaKg * 0.46 * 10) / 10;
      const ureaAdjusted = soilTest.nStatus === 'high' ? Math.round(kbUreaKg * 0.75) : kbUreaKg;
      const nAdjusted = Math.round(ureaAdjusted * 0.46 * 10) / 10;
      action = 'APPLY_FERTILIZER';
      riskLevel = 'LOW';
      confidence = (weather.isAvailable && soilMoisture !== 'unknown') ? 'HIGH' : 'MEDIUM';
      nutrientSummaryEn = `${nAdjusted} kg N / acre (top-dressing)`;
      productSummaryEn = `Urea ~${ureaAdjusted} kg / acre (0 kg DAP needed for top-dressing)`;
      recEn = `Apply ${isFirstWindow ? '1st' : '2nd'} nitrogen top-dressing (${dasLabel}) in moist soil near the root zone and cover lightly with soil — ${formatNutrientVsProductEn(nAdjusted, 0, 0, ureaAdjusted, 0, 0)}.${soilMoisture === 'unknown' ? ' Confirm soil is moist before application.' : ''}`;
      recKn = `ತೇವಾಂಶವಿರುವ ಮಣ್ಣಿನಲ್ಲಿ ಗಿಡದ ಬುಡದ ಹತ್ತಿರ ${isFirstWindow ? 'ಮೊದಲ' : 'ಎರಡನೇ'} ಸಾರಜನಕ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಿ ಮಣ್ಣಿನಿಂದ ಮುಚ್ಚಿ (${dasLabelKn}) — ${formatNutrientVsProductKn(nAdjusted, 0, 0, ureaAdjusted, 0, 0)}.`;
      expEn = `During ${isFirstWindow ? 'V4–V6' : 'V6–V8'} rapid vegetative growth, maize takes up peak nitrogen for stalk and ear-primordia formation. Applying split Urea (${ureaAdjusted} kg/acre ≈ ${nAdjusted} kg N) in moist ${soilLabelEn(soil)} maximizes uptake.`;
      expKn = `ಬೆಳವಣಿಗೆ ಹಂತದಲ್ಲಿ ಕಾಂಡ ಮತ್ತು ತೆನೆ ರಚನೆಗೆ ಸಾರಜನಕ ಅತ್ಯಗತ್ಯ. ತೇವಾಂಶವಿರುವ ${soilLabelKn(soil)} ನಲ್ಲಿ ಯೂರಿಯಾ (${ureaAdjusted} ಕೆ.ಜಿ/ಎಕರೆ ≈ ${nAdjusted} ಕೆ.ಜಿ N) ನೀಡುವುದರಿಂದ ಉತ್ತಮ ಇಳುವರಿ ಬರುತ್ತದೆ.`;
    }
  }
  // ── 5. Flowering Stage (46–65 DAS) ──
  else {
    const effectiveDas = das ?? 55;
    const pastSilking = effectiveDas > 55;
    const allEarlySplitsDone = prevFert.secondTopDressApplied === true;

    if (pastSilking) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `Avoid nitrogen top-dressing after silking (${dasLabel}). Focus on moisture conservation and pest scouting; foliar micronutrients only if RSK diagnoses deficiency.`;
      recKn = `ರೇಷ್ಮೆ ಬಂದ ನಂತರ (${dasLabelKn}) ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಬೇಡಿ. ಈಗ ತೇವಾಂಶ ಕಾಪಾಡುವುದು ಮತ್ತು ಕೀಟ ಪರಿಶೀಲನೆ ಮುಖ್ಯ; ಕೊರತೆ ಲಕ್ಷಣ ಕಂಡರೆ RSK ಸಲಹೆ ಪಡೆಯಿರಿ.`;
      expEn = 'After silking (>55 DAS), root nitrogen uptake drops and additional Urea rarely boosts yield.';
      expKn = 'ರೇಷ್ಮೆ ಹಂತದ ನಂತರ ಸಾರಜನಕ ಹೀರುವಿಕೆ ಕಡಿಮೆಯಾಗುತ್ತದೆ ಮತ್ತು ಹೆಚ್ಚುವರಿ ಯೂರಿಯಾ ಇಳುವರಿಯನ್ನು ಹೆಚ್ಚಿಸುವುದಿಲ್ಲ.';
    } else if (prevFert.secondTopDressApplied === undefined || prevFert.secondTopDressApplied === null) {
      action = 'INFORM';
      riskLevel = 'MODERATE';
      needsClarification = ['previous_fertilizer'];
      recEn = `Maize is in early Flowering Stage (${dasLabel}). Did you complete the 2nd vegetative nitrogen top-dressing and are leaves pale/yellowing? Only if a split was missed or N-deficiency (V-shaped yellowing on lower leaves) is visible, a small supplemental dose (~10 kg/acre Urea = 4.6 kg N/acre) may be justified.`;
      recKn = `ಮೆಕ್ಕೆಜೋಳ ಆರಂಭಿಕ ಹೂವು ಹಂತದಲ್ಲಿದೆ (${dasLabelKn}). ನೀವು 2ನೇ ಮೇಲುಗೊಬ್ಬರವನ್ನು ಈಗಾಗಲೇ ಹಾಕಿದ್ದೀರಾ ಮತ್ತು ಕೆಳಗಿನ ಎಲೆಗಳು ಹಳದಿಯಾಗಿವೆಯೇ? ಹಿಂದಿನ ಕಂತು ತಪ್ಪಿದ್ದರೆ ಅಥವಾ ಸಾರಜನಕ ಕೊರತೆ ಲಕ್ಷಣ ಕಂಡರೆ ಮಾತ್ರ ಸಣ್ಣ ಪ್ರಮಾಣ (~10 ಕೆ.ಜಿ/ಎಕರೆ ಯೂರಿಯಾ = 4.6 ಕೆ.ಜಿ N) ನೀಡಬಹುದು.`;
      expEn = 'At tasseling (46–55 DAS), extra fertilizer is only justified when prior splits were missed or deficiency symptoms appear.';
      expKn = 'ತೆನೆ ಬರುವ ಸಮಯದಲ್ಲಿ ಹಿಂದಿನ ಗೊಬ್ಬರ ಕಂತು ತಪ್ಪಿದ್ದರೆ ಅಥವಾ ಎಲೆ ಹಳದಿಯಾಗುವ ಕೊರತೆ ಇದ್ದರೆ ಮಾತ್ರ ಹೆಚ್ಚುವರಿ ಗೊಬ್ಬರ ಅಗತ್ಯ.';
      nutrientSummaryEn = '4.6 kg N/acre (only if prior split missed / deficient)';
      productSummaryEn = 'Up to 10 kg/acre Urea (confirm prior applications first)';
    } else if (allEarlySplitsDone) {
      action = 'WAIT';
      riskLevel = 'LOW';
      recEn = `No additional fertilizer needed (${dasLabel}). Earlier nitrogen splits are complete and further Urea can cause excessive vegetative softness.`;
      recKn = `ಹೆಚ್ಚುವರಿ ಗೊಬ್ಬರ ಅಗತ್ಯವಿಲ್ಲ (${dasLabelKn}). ಹಿಂದಿನ ಕಂತುಗಳು ಪೂರ್ಣಗೊಂಡಿರುವುದರಿಂದ ಮತ್ತೆ ಯೂರಿಯಾ ಹಾಕಬೇಡಿ.`;
      expEn = 'Recommended nitrogen splits are complete before full flowering.';
      expKn = 'ಶಿಫಾರಸು ಮಾಡಿದ ಸಾರಜನಕದ ಕಂತುಗಳು ಈಗಾಗಲೇ ಪೂರ್ಣಗೊಂಡಿವೆ.';
    } else if (isDrySoil) {
      action = 'WAIT';
      riskLevel = 'MODERATE';
      recEn = `Supplemental Urea (~10 kg/acre = 4.6 kg N/acre) can be applied before full silking, but soil is dry — irrigate lightly first.`;
      recKn = `ಹೂವು ಸಂಪೂರ್ಣವಾಗುವ ಮುನ್ನ ~10 ಕೆ.ಜಿ/ಎಕರೆ ಯೂರಿಯಾ (4.6 ಕೆ.ಜಿ N) ನೀಡಬಹುದು, ಆದರೆ ಮಣ್ಣು ಒಣಗಿದೆ — ಮೊದಲು ಹಗುರ ನೀರು ಹಾಯಿಸಿ.`;
      expEn = 'Moisture is mandatory for nitrogen uptake and avoiding root burn at flowering.';
      expKn = 'ಹೂವು ಹಂತದಲ್ಲಿ ಬೇರು ಸುಡದಂತೆ ತಡೆಯಲು ಮತ್ತು ಗೊಬ್ಬರ ಹೀರಲು ತೇವಾಂಶ ಅತ್ಯಗತ್ಯ.';
    } else {
      action = 'APPLY_FERTILIZER';
      riskLevel = 'LOW';
      nutrientSummaryEn = '4.6 kg N / acre (late supplemental split)';
      productSummaryEn = 'Urea ~10 kg / acre (only for missed split)';
      recEn = `Apply a light pre-tassel nitrogen supplement in moist soil — ${formatNutrientVsProductEn(4.6, 0, 0, 10, 0, 0)}. Do not apply heavy doses during flowering.`;
      recKn = `ತೇವಾಂಶವಿರುವ ಮಣ್ಣಿನಲ್ಲಿ ತೆನೆ ಹಂತದ ಸಣ್ಣ ಪೂರಕ ಗೊಬ್ಬರ ನೀಡಿ — ${formatNutrientVsProductKn(4.6, 0, 0, 10, 0, 0)}. ಭಾರಿ ಪ್ರಮಾಣದಲ್ಲಿ ಹಾಕಬೇಡಿ.`;
      expEn = 'A modest 10 kg/acre Urea (4.6 kg N/acre) finishes nitrogen nutrition before grain fill when earlier splits were missed.';
      expKn = 'ಹಿಂದಿನ ಕಂತು ತಪ್ಪಿದ್ದಾಗ 10 ಕೆ.ಜಿ/ಎಕರೆ ಯೂರಿಯಾ (4.6 ಕೆ.ಜಿ N) ಕಾಳು ಕಟ್ಟಲು ಪೂರಕವಾಗುತ್ತದೆ.';
    }
  }

  // Precautions
  if (weather.isAvailable && weather.heatStress) {
    precautionsEn.push(`High temperature (${weather.currentTempC}°C): incorporate Urea lightly into moist soil in evening to prevent volatilization loss.`);
    precautionsKn.push(`ಹೆಚ್ಚಿನ ತಾಪಮಾನ (${weather.currentTempC}°C): ಯೂರಿಯಾ ಆವಿಯಾಗದಂತೆ ಸಂಜೆ ವೇಳೆ ತೇವದ ಮಣ್ಣಿನಲ್ಲಿ ಹಾಕಿ ಮಣ್ಣು ಮುಚ್ಚಿ.`);
  }
  precautionsEn.push('Never broadcast Urea onto standing water or dry cracked soil; keep fertilizer away from whorl leaves to avoid leaf burn.');
  precautionsKn.push('ನಿಂತ ನೀರಿನಲ್ಲಿ ಅಥವಾ ಒಣಗಿದ ಬಿರುಕು ಬಿಟ್ಟ ಮಣ್ಣಿನಲ್ಲಿ ಯೂರಿಯಾ ಎರಚಬೇಡಿ; ಗಿಡದ ಸುಳಿಯೊಳಗೆ ಗೊಬ್ಬರ ಬೀಳದಂತೆ ಎಚ್ಚರವಹಿಸಿ.');

  const facts: Advisory['facts'] = [
    { label: 'Crop Stage', value: `${stage.labelEn}${das !== null ? ` (${das} DAS)` : ''}`, source: 'Dynamic Phenology' },
    { label: 'Location', value: district, source: 'Farm Profile' },
    { label: 'Soil Type', value: soilLabelEn(soil), source: 'Farm Profile' },
    { label: 'Nutrient Requirement', value: nutrientSummaryEn, source: 'UAS Dharwad POP' },
    { label: 'Product Dose', value: productSummaryEn, source: 'Calculated from Nutrient Split' },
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
    { label: 'Risk Level', value: riskLevel, source: 'Fertilizer Engine' }
  ];

  return {
    intent: 'fertilizer_dose',
    headline: action,
    facts,
    confidence,
    evidence: {
      ruleIds: [`fertilizer_${stage.stageId}_v2`],
      featureSnapshot: {
        stage: `${stage.labelEn}${das !== null ? ` (${das} DAS)` : ''}`,
        das,
        location: district,
        soil: soilLabelEn(soil),
        soilMoisture,
        basalApplied: prevFert.basalApplied ?? 'Unknown',
        firstTopDressApplied: prevFert.firstTopDressApplied ?? 'Unknown',
        secondTopDressApplied: prevFert.secondTopDressApplied ?? 'Unknown',
        forecastRain24hMm: weather.forecastRain24hMm,
        forecastRain72hMm: weather.forecastRain72hMm,
        weatherAvailable: weather.isAvailable
      }
    },
    cautions: precautionsEn,
    nextCheck: null,
    templateId: 'fertilizer_dynamic_v2',
    suggestedFollowUps:
      needsClarification
        ? ['Yes, basal fertilizer was applied', 'No fertilizer applied yet', 'Why?']
        : ['Why?', 'What if it rains?', 'Should I mix with DAP?'],
    titleEn: `Fertilizer Advisory — ${district}`,
    titleKn: `ರಸಗೊಬ್ಬರ ಸಲಹೆ – ${district}`,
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
    needsClarification,
    isProvisional: !weather.isAvailable || !soilTest.available || variety === 'unknown' || Boolean(needsClarification)
  };
}
