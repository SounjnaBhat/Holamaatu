import type {
  Advisory,
  AdvisoryInput,
  AdviceAction,
  Confidence,
  CropStageResult,
  PestObservation,
  WeatherAnalysis
} from '../contracts/types';
import { ParameterResolver } from './resolver';
import { KNOWLEDGE } from '../knowledge_compiled';

const resolver = new ParameterResolver();

function getStageEtlThreshold(stage: CropStageResult, district: string): number {
  const regionId = `KA_${district.toUpperCase()}`;
  const regionDef = (KNOWLEDGE.regions as Record<string, any>)[regionId];
  const isEndemic = regionDef?.pest_pressure?.fall_armyworm === 'endemic' || regionDef?.pest_pressure === 'endemic';
  const regionResolved = resolver.resolve<number>('faw_etl', { location: district });
  const regionalBase = isEndemic ? 10 : (regionResolved.value || 10);

  // Early whorl (Sowing/Establishment & early Vegetative <= 25 DAS) is more sensitive (5-10%)
  if (stage.stageId === 'sowing_establishment') return Math.min(regionalBase, 5);
  if (stage.stageId === 'vegetative') {
    if (stage.das !== null && stage.das <= 25) return Math.min(regionalBase, 10);
    return regionalBase; // 10% for endemic Dharwad, 10-20% general
  }
  if (stage.stageId === 'flowering') return Math.max(regionalBase, 10);
  return 20; // Maturity
}

function getStageFocusEn(stage: CropStageResult): string {
  switch (stage.stageId) {
    case 'sowing_establishment':
      return 'Inspect seedlings (10 plants across 5 spots) for cut stems, window-pane scraping, and egg masses under leaves.';
    case 'vegetative':
      return 'Check deep inside the leaf whorl for shot-holes, fresh sawdust-like frass, egg masses, and young larvae.';
    case 'flowering':
      return 'Scout upper leaves, tassels, and emerging silks/cobs; avoid unnecessary sprays during pollination.';
    case 'maturity':
      return 'Check cob tips only to see if damage affects maturing grain; late spraying is usually uneconomical.';
  }
}

function getStageFocusKn(stage: CropStageResult): string {
  switch (stage.stageId) {
    case 'sowing_establishment':
      return 'ಹೊಲದ 5 ಕಡೆ ತಲಾ 10 ಸಸಿಗಳನ್ನು ಪರೀಕ್ಷಿಸಿ — ಸಸಿ ಕತ್ತರಿಸಿದ ಲಕ್ಷಣ, ಎಲೆಯ ಕೆಳಭಾಗದಲ್ಲಿ ಮೊಟ್ಟೆ ಗುಂಪುಗಳು ಮತ್ತು ಹಗುರ ಗೀರುಗಳನ್ನು ಗಮನಿಸಿ.';
    case 'vegetative':
      return 'ಗಿಡದ ಸುಳಿಯ ಒಳಭಾಗದಲ್ಲಿ ರಂಧ್ರಗಳು (shot-holes), ಮರದ ಪುಡಿಯಂತಹ ಹಿಕ್ಕೆ ಮತ್ತು ಲದ್ದಿ ಹುಳುಗಳಿವೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.';
    case 'flowering':
      return 'ಮೇಲಿನ ಎಲೆಗಳು, ಗಂಡು ತೆನೆ ಮತ್ತು ರೇಷ್ಮೆ/ಕದಿರು ಭಾಗಗಳನ್ನು ಪರೀಕ್ಷಿಸಿ; ಪರಾಗಸ್ಪರ್ಶ ಸಮಯದಲ್ಲಿ ಅನಾವಶ್ಯಕ ಸಿಂಪಡಣೆ ತಪ್ಪಿಸಿ.';
    case 'maturity':
      return 'ತೆನೆಯ ತುದಿಯಲ್ಲಿ ಮಾತ್ರ ಹಾನಿ ಇದೆಯೇ ಎಂದು ನೋಡಿ; ಕೊಯ್ಲಿಗೆ ಹತ್ತಿರವಿರುವ ಹಂತದಲ್ಲಿ ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆ ಸಾಮಾನ್ಯವಾಗಿ ಲಾಭದಾಯಕವಲ್ಲ.';
  }
}

/**
 * Stage-based, weather-aware Fall Armyworm & pest advisory generator.
 * Never automatically recommends chemical spraying without scouting/ETL confirmation and weather checks.
 */
export function generatePestAdvisory(
  input: AdvisoryInput,
  stage: CropStageResult,
  weather: WeatherAnalysis,
  pestNameRaw: string = 'Fall Armyworm'
): Advisory {
  const district = (input.district || 'Dharwad').replace(/\(.*\)/g, '').trim();
  const obs: PestObservation = input.pestObservation || {};
  const pestName = pestNameRaw || obs.pestName || 'Fall Armyworm';
  const etlPct = getStageEtlThreshold(stage, district);
  const dasLabel = stage.das !== null ? `${stage.das} DAS` : stage.rangeLabelEn;
  const dasLabelKn = stage.das !== null ? `${stage.das} ದಿನಗಳು` : stage.rangeLabelKn;

  const isConfirmedAbsence = obs.symptomsObserved === false || (obs.incidencePct !== undefined && obs.incidencePct !== null && obs.incidencePct === 0);
  const hasKnownIncidence = obs.incidencePct !== undefined && obs.incidencePct !== null;
  const hasObservedSymptomsOnly = obs.symptomsObserved === true && !hasKnownIncidence && obs.severity !== 'high';
  const isHighSeverityFlag = obs.severity === 'high';
  const incidence = hasKnownIncidence ? Number(obs.incidencePct) : null;

  // Determine combined risk level (distinguishing regional weather risk vs confirmed infestation)
  let riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' =
    weather.fawWeatherRisk === 'UNKNOWN' ? 'MODERATE' : weather.fawWeatherRisk;

  if (stage.stageId === 'maturity') {
    riskLevel = 'LOW';
  }
  if (incidence !== null) {
    if (incidence >= etlPct * 2) riskLevel = 'CRITICAL';
    else if (incidence >= etlPct) riskLevel = 'HIGH';
    else if (incidence > 0) riskLevel = 'MODERATE';
    else riskLevel = 'LOW';
  } else if (obs.symptomsObserved === true) {
    riskLevel = isHighSeverityFlag ? 'HIGH' : 'MODERATE';
  }

  // Fetch registered product from KB (never invent dosages)
  const doseResolved = resolver.resolve<string>('pesticide_doses', {
    location: district,
    pest_name: 'faw'
  });
  const registeredAgent = doseResolved.value;

  const limitationsEn: string[] = [];
  const limitationsKn: string[] = [];
  if (!weather.isAvailable) {
    limitationsEn.push('Live weather (rain/wind/humidity) is unavailable; verify dry, calm weather locally before any field spray.');
    limitationsKn.push('ನೇರ ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ; ಯಾವುದೇ ಸಿಂಪಡಣೆ ಮಾಡುವ ಮೊದಲು ಸ್ಥಳೀಯ ಮಳೆ ಮತ್ತು ಗಾಳಿಯ ಪರಿಸ್ಥಿತಿಯನ್ನು ಗಮನಿಸಿ.');
  }
  if (!hasKnownIncidence && obs.symptomsObserved === undefined) {
    limitationsEn.push('Actual field pest incidence (%) is unknown; pest risk is estimated from crop stage and regional weather only.');
    limitationsKn.push('ಹೊಲದಲ್ಲಿ ನಿಖರ ಕೀಟ ಬಾಧೆ (%) ತಿಳಿದಿಲ್ಲ; ಪ್ರಸ್ತುತ ಅಪಾಯವು ಬೆಳೆಯ ಹಂತ ಮತ್ತು ಹವಾಮಾನದ ಅಂದಾಜನ್ನು ಮಾತ್ರ ಆಧರಿಸಿದೆ.');
  }

  let action: AdviceAction = 'SCOUT';
  let confidence: Confidence = weather.isAvailable ? 'MEDIUM' : 'LOW';
  let recEn = '';
  let recKn = '';
  let expEn = '';
  let expKn = '';
  const precautionsEn: string[] = [];
  const precautionsKn: string[] = [];
  let needsClarification: string[] | undefined = undefined;

  const rain24 = weather.forecastRain24hMm ?? 0;
  const rain72 = weather.forecastRain72hMm ?? 0;
  const wind = weather.windKph ?? 0;
  const isRainRiskForSpray = weather.isAvailable && (rain24 >= 5 || (weather.rainChance24h ?? 0) >= 60);
  const isWindUnsafe = weather.isAvailable && wind >= 15;

  // ── Case 1: Maturity Stage (66–90+ DAS) ──
  if (stage.stageId === 'maturity') {
    const lateMaturity = stage.das !== null && stage.das >= 75;
    action = 'WAIT';
    confidence = 'HIGH';
    if (lateMaturity) {
      recEn = `Do NOT spray chemical pesticides at Maturity Stage (${dasLabel}). With harvest approaching, chemical intervention is not economically justified and risks pesticide residues (pre-harvest interval).`;
      recKn = `ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ರಾಸಾಯನಿಕ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸಬೇಡಿ. ಕೊಯ್ಲು ಸಮೀಪಿಸುತ್ತಿರುವುದರಿಂದ ಸಿಂಪಡಣೆ ಆರ್ಥಿಕವಾಗಿ ಲಾಭದಾಯಕವಲ್ಲ ಮತ್ತು ಕಾಳುಗಳಲ್ಲಿ ಔಷಧಿ ಅಂಶ ಉಳಿಯುವ ಅಪಾಯವಿರುತ್ತದೆ.`;
    } else {
      recEn = `Inspect cob tips rather than spraying routinely (${dasLabel}). Chemical spray is generally avoided in grain-fill/maturity; consult your local Raitha Samparka Kendra (RSK) only if severe cob feeding threatens yield.`;
      recKn = `ಈ ಹಂತದಲ್ಲಿ (${dasLabelKn}) ನಿಯಮಿತವಾಗಿ ಸಿಂಪಡಿಸದೆ ತೆನೆಯ ತುದಿಗಳನ್ನು ಮಾತ್ರ ಪರಿಶೀಲಿಸಿ. ಕಾಳು ಬಲಿಯುವ ಹಂತದಲ್ಲಿ ಸಿಂಪಡಣೆ ಅಗತ್ಯವಿಲ್ಲ; ತೀವ್ರ ಹಾನಿಯಿದ್ದರೆ ಮಾತ್ರ RSK ತಜ್ಞರನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
    }
    expEn = 'During Maturity (66–90+ DAS), maize leaves are tough and cob husks protect grain; FAW foliar damage rarely lowers final yield enough to recover spray cost.';
    expKn = '66–90+ ದಿನಗಳ ಹಂತದಲ್ಲಿ ಎಲೆಗಳು ಗಟ್ಟಿಯಾಗಿರುತ್ತವೆ ಮತ್ತು ಕಾಳುಗಳು ಸಿಪ್ಪೆಯೊಳಗೆ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ; ಆದ್ದರಿಂದ ಕೀಟನಾಶಕ ಸಿಂಪಡಣೆಯ ವೆಚ್ಚ ಲಾಭದಾಯಕವಾಗಿರುವುದಿಲ್ಲ.';
  }
  // ── Case 2: Confirmed NO symptoms / 0% incidence ──
  else if (isConfirmedAbsence || (incidence !== null && incidence < etlPct)) {
    action = 'WAIT';
    confidence = weather.isAvailable ? 'HIGH' : 'MEDIUM';
    const incTextEn = incidence !== null ? `${incidence}%` : 'below threshold';
    const incTextKn = incidence !== null ? `${incidence}%` : 'ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿಗಿಂತ ಕಡಿಮೆ';
    recEn = `No pesticide spray needed (${incTextEn}, below the ${etlPct}% economic threshold). Continue field scouting every 4–5 days and use IPM traps (4–5 pheromone traps/acre) plus manual crushing of egg masses.`;
    recKn = `ಈಗ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸುವ ಅಗತ್ಯವಿಲ್ಲ (ಬಾಧೆ ${incTextKn}, ಇದು ${etlPct}% ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿಗಿಂತ ಕಡಿಮೆ). ಪ್ರತಿ 4–5 ದಿನಕ್ಕೊಮ್ಮೆ ಹೊಲ ಪರಿಶೀಲಿಸಿ, ಎಕರೆಗೆ 4–5 ಫೆರೋಮೋನ್ ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ ಮತ್ತು ಮೊಟ್ಟೆ ಗುಂಪುಗಳನ್ನು ಕೈಯಿಂದ ನಾಶಪಡಿಸಿ.`;
    expEn = `Spraying below the ${etlPct}% economic threshold wastes money, kills beneficial predators, and accelerates pesticide resistance. ${getStageFocusEn(stage)}`;
    expKn = `${etlPct}% ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿಗಿಂತ ಕಡಿಮೆ ಇದ್ದಾಗ ಸಿಂಪಡಿಸಿದರೆ ಹಣ ವ್ಯರ್ಥವಾಗುತ್ತದೆ ಮತ್ತು ಬೆಳೆಗೆ ಸಹಾಯಕವಾದ ಮಿತ್ರ ಕೀಟಗಳು ನಾಶವಾಗುತ್ತವೆ.`;
  }
  // ── Case 3: Pest incidence UNKNOWN -> Ask to scout first! Never auto-spray ──
  else if (incidence === null && !isHighSeverityFlag) {
    action = 'SCOUT';
    needsClarification = ['pest_incidence'];
    const weatherRiskNoteEn = weather.isAvailable
      ? (weather.fawWeatherRisk === 'HIGH'
        ? `Current warm, humid conditions (${weather.currentTempC}°C, ${weather.humidityPct}% RH) favor FAW egg-laying — increase scouting frequency, though this does NOT mean an infestation is confirmed.`
        : `Weather risk is ${weather.fawWeatherRisk} (${weather.currentTempC}°C, ${weather.humidityPct}% RH, ${rain24} mm 24h rain forecast).`)
      : 'Regional FAW pressure in Dharwad is endemic during warm weather.';
    const weatherRiskNoteKn = weather.isAvailable
      ? (weather.fawWeatherRisk === 'HIGH'
        ? `ಪ್ರಸ್ತುತ ಬೆಚ್ಚಗಿನ ಮತ್ತು ತೇವಾಂಶಯುಕ್ತ ಹವಾಮಾನ (${weather.currentTempC}°C, ${weather.humidityPct}% ತೇವಾಂಶ) ಲದ್ದಿ ಹುಳು ಬೆಳವಣಿಗೆಗೆ ಪೂರಕವಾಗಿದೆ — ಆದ್ದರಿಂದ ಹೊಲ ಪರಿಶೀಲನೆ ಹೆಚ್ಚಿಸಿ (ಇದು ಕೀಟ ಬಾಧೆ ಖಚಿತವಾಗಿದೆ ಎಂದರ್ಥವಲ್ಲ).`
        : `ಪ್ರಸ್ತುತ ಹವಾಮಾನದ ಅಪಾಯ ${weather.fawWeatherRisk === 'LOW' ? 'ಕಡಿಮೆ' : 'ಮಧ್ಯಮ'} ಇದೆ (${weather.currentTempC}°C, ${weather.humidityPct}% ತೇವಾಂಶ).`)
      : 'ಧಾರವಾಡ ಪ್ರದೇಶದಲ್ಲಿ ಲದ್ದಿ ಹುಳು ಬಾಧೆ ಸಾಮಾನ್ಯವಾಗಿ ಕಂಡುಬರುವುದರಿಂದ ನಿಯಮಿತ ಪರಿಶೀಲನೆ ಅಗತ್ಯ.';

    recEn = `Scout your field first before any spraying. ${getStageFocusEn(stage)} Tell me what % of plants show fresh whorl/leaf damage (threshold at this stage is ${etlPct}%). Start with IPM: hand-crush egg masses and install 4–5 pheromone traps/acre.`;
    recKn = `ಯಾವುದೇ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸುವ ಮೊದಲು ಹೊಲವನ್ನು ಪರಿಶೀಲಿಸಿ. ${getStageFocusKn(stage)} ಎಷ್ಟು ಶೇಕಡಾ (%) ಗಿಡಗಳಲ್ಲಿ ತಾಜಾ ಹಾನಿ ಕಂಡುಬಂದಿದೆ ಎಂದು ತಿಳಿಸಿ (ಈ ಹಂತದ ಆರ್ಥಿಕ ಮಿತಿ: ${etlPct}%). ಮೊದಲು ಸಮಗ್ರ ಕೀಟ ನಿರ್ವಹಣೆ (IPM) ಅನುಸರಿಸಿ: ಮೊಟ್ಟೆ ಗುಂಪುಗಳನ್ನು ನಾಶಪಡಿಸಿ ಮತ್ತು ಎಕರೆಗೆ 4–5 ಫೆರೋಮೋನ್ ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ.`;

    if (hasObservedSymptomsOnly) {
      recEn = `You reported pest symptoms, but % incidence is unknown. Check 50 plants (10 plants at 5 spots). If <${etlPct}% are damaged, use IPM (neem oil 10,000 ppm at 2 ml/litre or Bt); if >=${etlPct}%, tell me the % for targeted guidance or consult RSK.`;
      recKn = `ಕೀಟ ಲಕ್ಷಣಗಳು ಕಂಡುಬಂದಿರುವುದರಿಂದ, ಹೊಲದ 50 ಗಿಡಗಳನ್ನು (5 ಕಡೆ ತಲಾ 10) ಪರೀಕ್ಷಿಸಿ. ಹಾನಿ ${etlPct}% ಕ್ಕಿಂತ ಕಡಿಮೆಯಿದ್ದರೆ ಬೇವಿನ ಎಣ್ಣೆ (2 ಮಿ.ಲೀ/ಲೀಟರ್) ಅಥವಾ Bt ಬಳಸಿ; ${etlPct}% ಅಥವಾ ಅದಕ್ಕಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ನಿಖರ ಶೇಕಡಾವಾರು ತಿಳಿಸಿ ಅಥವಾ RSK ಸಂಪರ್ಕಿಸಿ.`;
    }

    expEn = `${weatherRiskNoteEn} Do not spray blindly without confirming whether damage has crossed the ${etlPct}% Economic Threshold Level (ETL).`;
    expKn = `${weatherRiskNoteKn} ಹಾನಿಯು ${etlPct}% ಆರ್ಥಿಕ ಮಿತಿಯನ್ನು ದಾಟಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳದೆ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸಬಾರದು.`;
  }
  // ── Case 4: Confirmed Infestation >= ETL (or High Severity) ──
  else {
    confidence = weather.isAvailable ? 'HIGH' : 'MEDIUM';
    const pctTextEn = incidence !== null ? `${incidence}% plant/whorl damage` : 'high pest severity';
    const pctTextKn = incidence !== null ? `${incidence}% ಗಿಡಗಳಲ್ಲಿ ಹಾನಿ` : 'ತೀವ್ರ ಕೀಟ ಬಾಧೆ';

    // Check weather suitability BEFORE recommending spray!
    if (isRainRiskForSpray) {
      action = 'WAIT';
      recEn = `Confirmed infestation (${pctTextEn} ≥ ${etlPct}% ETL), but DO NOT spray right now because rain is expected (${rain24} mm in 24h${weather.rainChance24h !== null ? `, ${weather.rainChance24h}% chance` : ''}). Rain will wash off the spray. Reassess and spray in a clear dry window, or consult RSK.`;
      recKn = `ಕೀಟ ಬಾಧೆ ಆರ್ಥಿಕ ಮಿತಿಯನ್ನು ಮೀರಿದೆ (${pctTextKn} ≥ ${etlPct}%), ಆದರೆ ಮುಂದಿನ 24 ಗಂಟೆಗಳಲ್ಲಿ ಮಳೆ ನಿರೀಕ್ಷಿಸಿರುವುದರಿಂದ (${rain24} ಮಿ.ಮೀ) ಈಗ ಸಿಂಪಡಿಸಬೇಡಿ. ಮಳೆ ನೀರಿನಲ್ಲಿ ಔಷಧಿ ಕೊಚ್ಚಿಹೋಗುತ್ತದೆ. ಮಳೆ ನಿಂತು ಹವಾಮಾನ ತಿಳಿಯಾದ ನಂತರ ಸಿಂಪಡಿಸಿ ಅಥವಾ RSK ಸಂಪರ್ಕಿಸಿ.`;
      expEn = 'Applying foliar sprays within 6–24 hours before rainfall causes washoff, poor larval control, and wasted chemical cost.';
      expKn = 'ಮಳೆ ಬರುವ ಮುನ್ನ ಸಿಂಪಡಿಸಿದರೆ ಔಷಧಿ ಎಲೆಗಳಿಂದ ತೊಳೆದುಹೋಗಿ ಕೀಟ ನಿಯಂತ್ರಣ ವಿಫಲವಾಗುತ್ತದೆ.';
    } else if (isWindUnsafe) {
      action = 'WAIT';
      recEn = `Confirmed infestation (${pctTextEn} ≥ ${etlPct}% ETL), but current wind speed (${wind} km/h) is too high for safe spraying. Wait for calm early-morning or evening winds (<15 km/h) and verify dosage with your local RSK.`;
      recKn = `ಕೀಟ ಬಾಧೆ ಆರ್ಥಿಕ ಮಿತಿಯನ್ನು ಮೀರಿದೆ (${pctTextKn} ≥ ${etlPct}%), ಆದರೆ ಈಗ ಗಾಳಿಯ ವೇಗ ಹೆಚ್ಚಿರುವುದರಿಂದ (${wind} km/h) ಸಿಂಪಡಣೆ ಸುರಕ್ಷಿತವಲ್ಲ. ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ಗಾಳಿ ಕಡಿಮೆಯಾದಾಗ (<15 km/h) ಸಿಂಪಡಿಸಿ.`;
      expEn = 'Spraying in wind ≥15 km/h causes spray drift, uneven whorl deposition, and operator exposure risk.';
      expKn = '15 km/h ಗಿಂತ ಹೆಚ್ಚು ಗಾಳಿ ಬೀಸುವಾಗ ಸಿಂಪಡಿಸಿದರೆ ಔಷಧಿ ಹಾರಿಹೋಗಿ ಸುಳಿಗೆ ಸರಿಯಾಗಿ ತಲುಪುವುದಿಲ್ಲ ಮತ್ತು ಆರೋಗ್ಯಕ್ಕೂ ಅಪಾಯಕಾರಿ.';
    } else if (stage.stageId === 'flowering') {
      action = 'APPLY';
      recEn = `Infestation (${pctTextEn}) exceeds the ${etlPct}% threshold at Flowering Stage (${dasLabel}). Prioritize IPM/biopesticide (Bacillus thuringiensis or Neem 10,000 ppm at 2 ml/litre) or verify a selective registered option like ${registeredAgent} with your local Raitha Samparka Kendra (RSK) to protect pollinators.`;
      recKn = `ಹೂವು ಹಂತದಲ್ಲಿ (${dasLabelKn}) ಹಾನಿ ${etlPct}% ಮಿತಿಯನ್ನು ಮೀರಿದೆ (${pctTextKn}). ಪರಾಗಸ್ಪರ್ಶ ಮಾಡುವ ಜೇನುನೊಣಗಳ ರಕ್ಷಣೆಗಾಗಿ ಮೊದಲು Bt / ಬೇವಿನ ಎಣ್ಣೆ (2 ಮಿ.ಲೀ/ಲೀಟರ್) ಬಳಸಿ ಅಥವಾ ಸ್ಥಳೀಯ ರೈತ ಸಂಪರ್ಕ ಕೇಂದ್ರದ (RSK) ಸಲಹೆಯಂತೆ ${registeredAgent} ಬಳಸುವುದನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.`;
      expEn = 'At Flowering (46–65 DAS), larvae can damage silks/cobs, but broad spraying during morning pollination harms honeybees. Targeted whorl/cob-zone evening application or RSK guidance is essential.';
      expKn = 'ಹೂವು ಮತ್ತು ರೇಷ್ಮೆ ಹಂತದಲ್ಲಿ ಕೀಟ ಹಾನಿಯನ್ನು ತಡೆಯುವುದರ ಜೊತೆಗೆ ಜೇನುನೊಣಗಳನ್ನು ರಕ್ಷಿಸಲು ಸಂಜೆ ವೇಳೆ RSK ಮಾರ್ಗದರ್ಶನದಲ್ಲಿ ಸುರಕ್ಷಿತ ಕ್ರಮ ಕೈಗೊಳ್ಳಬೇಕು.';
    } else {
      action = 'APPLY';
      recEn = `Confirmed infestation (${pctTextEn}) exceeds the ${etlPct}% economic threshold for ${stage.labelEn}. Start with IPM (hand-collect egg masses; neem/Bt for small larvae), and for chemical control use locally registered ${registeredAgent} directed into the whorl. Confirm exact product label & safety with your local Raitha Samparka Kendra (RSK).`;
      recKn = `${stage.labelKn} ಹಂತದಲ್ಲಿ ಕೀಟ ಬಾಧೆ (${pctTextKn}) ${etlPct}% ಆರ್ಥಿಕ ಮಿತಿಯನ್ನು ದಾಟಿದೆ. ಮೊದಲು ಮೊಟ್ಟೆ ಗುಂಪುಗಳನ್ನು ನಾಶಪಡಿಸಿ; ರಾಸಾಯನಿಕ ನಿಯಂತ್ರಣಕ್ಕಾಗಿ ಸ್ಥಳೀಯ ರೈತ ಸಂಪರ್ಕ ಕೇಂದ್ರದಿಂದ (RSK) ದೃಢೀಕರಿಸಿ, ನೋಂದಾಯಿತ ಔಷಧಿ **${registeredAgent}** ಅನ್ನು ಸುಳಿಯ ಒಳಭಾಗಕ್ಕೆ ಸಿಂಪಡಿಸಿ.`;
      expEn = `At ${stage.labelEn} (${dasLabel}), when FAW whorl damage reaches ≥${etlPct}%, targeted whorl application stops stem/growing-point loss while avoiding overuse.`;
      expKn = `${stage.labelKn} (${dasLabelKn}) ಹಂತದಲ್ಲಿ ಹಾನಿ ${etlPct}% ಮೀರಿದಾಗ ಸುಳಿಯೊಳಗೆ ಗುರಿಯಿಟ್ಟು ಸಿಂಪಡಿಸುವುದರಿಂದ ಬೆಳೆ ನಷ್ಟವನ್ನು ತಡೆಯಬಹುದು.`;
    }
  }

  // Spray safety & weather precautions
  if (weather.isAvailable && weather.heatStress) {
    precautionsEn.push(`High temperature (${weather.currentTempC}°C): never spray in midday heat; spray only early morning or late evening.`);
    precautionsKn.push(`ಹೆಚ್ಚಿನ ತಾಪಮಾನ (${weather.currentTempC}°C): ಮಧ್ಯಾಹ್ನದ ಬಿಸಿಲಿನಲ್ಲಿ ಸಿಂಪಡಿಸಬೇಡಿ; ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ಮಾತ್ರ ಸಿಂಪಡಿಸಿ.`);
  }
  precautionsEn.push('Wear protective gloves, mask, and full sleeves while handling any pesticide; verify exact label instructions at RSK.');
  precautionsKn.push('ಯಾವುದೇ ಕೀಟನಾಶಕ ಬಳಸುವಾಗ ಕೈಗವಸು, ಮುಖವಾಡ ಧರಿಸಿ ಮತ್ತು ಸ್ಥಳೀಯ RSK ಯಲ್ಲಿ ಲೇಬಲ್ ಸೂಚನೆಗಳನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.');

  if (rain72 >= 15 && action === 'APPLY') {
    precautionsEn.push(`Rain (${rain72} mm) is forecast in 48–72h — ensure at least a 6-hour dry window after spraying.`);
    precautionsKn.push(`ಮುಂದಿನ 48–72 ಗಂಟೆಗಳಲ್ಲಿ ಮಳೆ (${rain72} ಮಿ.ಮೀ) ಸಾಧ್ಯತೆ ಇದೆ — ಸಿಂಪಡಿಸಿದ ನಂತರ ಕನಿಷ್ಠ 6 ಗಂಟೆ ಮಳೆ ಇಲ್ಲದ ಸಮಯವನ್ನು ಆರಿಸಿ.`);
  }

  const facts: Advisory['facts'] = [
    { label: 'Crop Stage', value: `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}`, source: 'Dynamic Phenology' },
    { label: 'Pest Name', value: pestName, source: 'Farmer Query' },
    { label: 'Location', value: district, source: 'Farm Profile' },
    { label: 'Treatment Threshold', value: `${etlPct}% damaged plants`, source: 'ICAR-IIMR / UAS Dharwad' },
    {
      label: 'Observed Incidence',
      value: incidence !== null ? `${incidence}%` : (obs.symptomsObserved === true ? 'Symptoms reported (% unknown)' : obs.symptomsObserved === false ? 'None observed' : 'Not yet scouted'),
      source: 'Field Scouting'
    },
    { label: 'Risk Level', value: riskLevel, source: 'Weather + Regional Model' },
    {
      label: 'Current Weather',
      value: weather.isAvailable ? weather.currentSummaryEn : 'Unavailable',
      source: weather.isAvailable ? 'Weather API' : 'System'
    },
    {
      label: 'Rainfall Forecast',
      value: weather.isAvailable ? weather.forecastSummaryEn : 'Unavailable',
      source: weather.isAvailable ? 'Weather API' : 'System'
    }
  ];

  if (action === 'APPLY') {
    facts.push({ label: 'Recommended Agent', value: `${registeredAgent} (verify at RSK)`, source: 'ICAR-IIMR Whitelist' });
  } else {
    facts.push({ label: 'Recommended Agent', value: 'Scout & IPM first — consult RSK before spraying', source: 'IPM Policy' });
  }

  return {
    intent: 'pest_management',
    headline: action,
    facts,
    confidence,
    evidence: {
      ruleIds: [`pest_faw_${stage.stageId}_v2`],
      featureSnapshot: {
        stage: `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}`,
        das: stage.das,
        location: district,
        pestObserved: pestName,
        infestationLevel: incidence !== null ? `${incidence}%` : 'Unknown',
        etlThreshold: `${etlPct}%`,
        fawWeatherRisk: weather.fawWeatherRisk,
        sprayingSuitable: weather.sprayingSuitable,
        windKph: weather.windKph,
        forecastRain24hMm: weather.forecastRain24hMm,
        weatherAvailable: weather.isAvailable
      }
    },
    cautions: precautionsEn,
    nextCheck: null,
    templateId: 'pest_dynamic_v2',
    suggestedFollowUps:
      action === 'SCOUT'
        ? ['My crop has 15% whorl damage', 'No pests seen', 'Is there an organic alternative?']
        : ['Is there an organic alternative?', 'What if it rains?', 'Why?'],
    titleEn: `Pest Management Advisory (${pestName}) — ${district}`,
    titleKn: `ಕೀಟ ಸಲಹೆ (ಲದ್ದಿ ಹುಳು) – ${district}`,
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
    isProvisional: !weather.isAvailable || !hasKnownIncidence
  };
}
