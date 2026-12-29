import { NLUInferenceEngine } from './nlu/inference';
import { RuleEngine } from './reasoning/rules';
import { searchHybrid } from './retrieval/index';
import type {
  Advisory,
  AdvisoryInput,
  CropStageResult,
  Lang,
  PestObservation,
  PreviousFertilizerStatus,
  SoilMoistureStatus,
  WeatherAnalysis,
  WeatherInput
} from './contracts/types';
import { renderAdvisoryTemplate, translateLocation } from './expression/templates';
import { generateParaphrase } from './expression/generate';
import { NullGenerationPort, NullNLUPort, type GenerationPort, type NLUPort } from './network/ports';
import {
  DEFAULT_MAIZE_STAGE_CONFIG,
  calculateDASFromSowingDate,
  calculateSowingDateFromDAS,
  classifyStageFromDAS,
  detectMaizeGrowthStage,
  parseSowingInput
} from './reasoning/cropStage';
import { analyzeWeather } from './reasoning/weatherAnalysis';
import { generateAllDashboardAdvisories, generateDynamicAdvisory } from './reasoning/advisoryEngine';

export * from './contracts/types';
export {
  DEFAULT_MAIZE_STAGE_CONFIG,
  calculateDASFromSowingDate,
  calculateSowingDateFromDAS,
  classifyStageFromDAS,
  detectMaizeGrowthStage,
  parseSowingInput,
  analyzeWeather,
  generateDynamicAdvisory,
  generateAllDashboardAdvisories
};

export interface AppState {
  sessionId: string;
  turnIndex: number;
  farmerId: string;
  isGuest?: boolean;
  requireSowingInfo?: boolean;
  location?: string;
  stage?: string;
  sowingDate?: string;
  daysAfterSowing?: number | null;
  dasRecordedDate?: string;
  soil?: string;
  soilMoisture?: SoilMoistureStatus;
  previousFertilizer?: PreviousFertilizerStatus;
  pestObservation?: PestObservation;
  weatherFeatures: Record<string, any>;
  weatherData?: WeatherInput;
  previousAdvisory: Advisory | null;
  pendingIntent?: string;
  pendingUtterance?: string;
  pendingClarificationType?: 'sowing_info' | 'soil_moisture' | 'pest_incidence' | 'previous_fertilizer' | 'location';
  requireSoilMoistureInChat?: boolean;
  lang?: Lang;
}

export interface CoreConfig {
  generationEnabled: boolean;
  generationPort: GenerationPort;
  nluPort: NLUPort;
}

export interface ProcessUtteranceResult {
  text: string;
  advisory: Advisory | null;
  isDeterministic?: boolean;
  suggestedFollowUps?: string[];
  needsClarification?: 'sowing_info' | 'soil_moisture' | 'pest_incidence' | 'previous_fertilizer' | 'location';
  extractedSowing?: {
    sowingDate?: string;
    daysAfterSowing?: number;
    dasRecordedDate?: string;
    stageResult?: CropStageResult | null;
  };
}

const FOLLOW_UP_TRANSLATIONS_KN: Record<string, string> = {
  'Why?': 'ಏಕೆ ಈ ಸಲಹೆ?',
  'What if it rains?': 'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?',
  'What if it does not rain?': 'ಮಳೆ ಬರದಿದ್ದರೆ ಏನು ಮಾಡಬೇಕು?',
  'What fertilizer at this stage?': 'ಈ ಹಂತದಲ್ಲಿ ಯಾವ ಗೊಬ್ಬರ ಹಾಕಬೇಕು?',
  'How to check soil moisture?': 'ಮಣ್ಣಿನ ತೇವಾಂಶ ಹೇಗೆ ಪರೀಕ್ಷಿಸುವುದು?',
  'Is there an organic alternative?': 'ಸಾವಯವ ಪರ್ಯಾಯ ಕ್ರಮ ಯಾವುದು?',
  'My crop has 15% whorl damage': 'ನನ್ನ ಬೆಳೆಯಲ್ಲಿ 15% ಸುಳಿ ಹಾನಿ ಇದೆ',
  'No pests seen': 'ಯಾವುದೇ ಕೀಟ ಕಂಡುಬಂದಿಲ್ಲ',
  'Yes, basal fertilizer was applied': 'ಹೌದು, ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಿದ್ದೇನೆ',
  'No fertilizer applied yet': 'ಇನ್ನೂ ಗೊಬ್ಬರ ಹಾಕಿಲ್ಲ',
  'Should I mix with DAP?': 'ಇದರೊಂದಿಗೆ DAP ಬೆರೆಸಬಹುದೇ?',
  'Alternative?': 'ಪರ್ಯಾಯ ಔಷಧಿ ಯಾವುದು?',
  'Dharwad': 'ಧಾರವಾಡ',
  'Hubli': 'ಹುಬ್ಬಳ್ಳಿ',
  'Irrigation': 'ನೀರಾವರಿ',
  'Pest Control': 'ಕೀಟ ನಿಯಂತ್ರಣ',
  'Fertilizer': 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ',
};

const ASK_SOWING_EN = `To provide accurate farming advice, I need to know the current growth stage of your maize crop.

When did you sow your maize?

You can provide either:
1. Your sowing date.
2. The number of days since sowing.`;

const ASK_SOWING_KN = `ನಿಖರವಾದ ಕೃಷಿ ಸಲಹೆ ನೀಡಲು, ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳ ಬೆಳೆಯ ಪ್ರಸ್ತುತ ಬೆಳವಣಿಗೆಯ ಹಂತವನ್ನು ನಾನು ತಿಳಿದುಕೊಳ್ಳಬೇಕು.

ನೀವು ಮೆಕ್ಕೆಜೋಳವನ್ನು ಯಾವಾಗ ಬಿತ್ತನೆ ಮಾಡಿದ್ದೀರಿ?

ನೀವು ಇವುಗಳಲ್ಲಿ ಒಂದನ್ನು ನೀಡಬಹುದು:
1. ನಿಮ್ಮ ಬಿತ್ತನೆ ದಿನಾಂಕ.
2. ಬಿತ್ತನೆ ಮಾಡಿ ಕಳೆದಿರುವ ದಿನಗಳ ಸಂಖ್ಯೆ (DAS).`;

export class MaizeAdvisorCore {
  private nlu: NLUInferenceEngine;
  private ruleEngine: RuleEngine;
  private config: CoreConfig;

  constructor(config?: Partial<CoreConfig>) {
    this.config = {
      generationEnabled: config?.generationEnabled ?? false,
      generationPort: config?.generationPort ?? new NullGenerationPort(),
      nluPort: config?.nluPort ?? new NullNLUPort()
    };
    this.nlu = new NLUInferenceEngine(this.config.nluPort);
    this.ruleEngine = new RuleEngine();
  }

  async initialize() {
    await this.nlu.initialize('mock_path.onnx');
  }

  private getResolvedStage(state: AppState): CropStageResult | null {
    const allowManual =
      state.isGuest || state.requireSowingInfo
        ? false
        : Boolean(state.stage && !state.sowingDate && state.daysAfterSowing === undefined);

    return detectMaizeGrowthStage({
      sowingDate: state.sowingDate,
      daysAfterSowing: state.daysAfterSowing,
      dasRecordedDate: state.dasRecordedDate,
      stageOverride: state.stage,
      allowManualStageFallback: allowManual
    });
  }

  private getWeatherInput(state: AppState): WeatherInput | undefined {
    if (state.weatherData) return state.weatherData;
    const wf = state.weatherFeatures || {};
    if (
      wf.currentTempC !== undefined ||
      wf.forecastRain72h !== undefined ||
      wf.forecastRain24hMm !== undefined ||
      wf.weatherAvailable !== undefined
    ) {
      return {
        isAvailable: wf.weatherAvailable ?? true,
        source: wf.weatherSource ?? (wf.weatherAvailable === false ? 'unavailable' : 'live'),
        currentTempC: wf.currentTempC,
        minTempC: wf.minTempC,
        maxTempC: wf.maxTempC,
        conditionText: wf.conditionText,
        humidityPct: wf.humidityPct,
        windKph: wf.windKph,
        rainfallReceivedMm: wf.rainfallReceivedMm,
        forecastRain24hMm: wf.forecastRain24hMm,
        forecastRain48to72hMm: wf.forecastRain48to72hMm,
        forecastRain72hMm: wf.forecastRain72h,
        rainChance24h: wf.rainChance24h
      };
    }
    return undefined;
  }

  private applyExtractedSlots(frame: any, state: AppState): boolean {
    let stageUpdated = false;
    const slots = frame.slots || {};

    if (slots['location']?.value) {
      state.location = String(slots['location'].value);
    }
    if (slots['soil']?.value) {
      state.soil = String(slots['soil'].value);
      state.weatherFeatures['soil'] = state.soil;
    }
    if (slots['soil_moisture']?.value) {
      state.soilMoisture = slots['soil_moisture'].value as SoilMoistureStatus;
    }
    if (slots['sowing_info']?.value) {
      const sInfo = slots['sowing_info'].value;
      state.sowingDate = sInfo.sowingDate;
      state.daysAfterSowing = sInfo.daysAfterSowing;
      state.dasRecordedDate = sInfo.dasRecordedDate;
      const calc = this.getResolvedStage(state);
      if (calc) {
        state.stage = calc.das !== null ? `${calc.das} days` : calc.labelEn;
      }
      stageUpdated = true;
    } else if (slots['stage']?.value) {
      const parsedFromSlot = parseSowingInput(String(slots['stage'].value), { allowBareNumber: true });
      if (parsedFromSlot) {
        state.sowingDate = parsedFromSlot.sowingDate;
        state.daysAfterSowing = parsedFromSlot.daysAfterSowing;
        state.dasRecordedDate = parsedFromSlot.dasRecordedDate;
        state.stage = `${parsedFromSlot.daysAfterSowing} days`;
        stageUpdated = true;
      } else {
        state.stage = String(slots['stage'].value);
      }
    }

    if (slots['pest_incidence'] !== undefined) {
      state.pestObservation = {
        ...(state.pestObservation || {}),
        pestName: 'Fall Armyworm',
        incidencePct: Number(slots['pest_incidence'].value),
        symptomsObserved: Number(slots['pest_incidence'].value) > 0
      };
    } else if (slots['pest_symptoms'] !== undefined) {
      state.pestObservation = {
        ...(state.pestObservation || {}),
        pestName: 'Fall Armyworm',
        symptomsObserved: Boolean(slots['pest_symptoms'].value)
      };
    }

    if (slots['previous_fertilizer_none']?.value) {
      state.previousFertilizer = {
        basalApplied: false,
        firstTopDressApplied: false,
        secondTopDressApplied: false
      };
    } else {
      if (slots['basal_applied']?.value) {
        const cur = state.previousFertilizer || {};
        state.previousFertilizer = {
          ...cur,
          basalApplied: true,
          firstTopDressApplied: cur.firstTopDressApplied ?? (slots['first_top_dress_applied']?.value ? true : false)
        };
      }
      if (slots['first_top_dress_applied']?.value) {
        state.previousFertilizer = { ...(state.previousFertilizer || {}), basalApplied: true, firstTopDressApplied: true };
      }
      if (slots['second_top_dress_applied']?.value) {
        state.previousFertilizer = { ...(state.previousFertilizer || {}), basalApplied: true, firstTopDressApplied: true, secondTopDressApplied: true };
      }
    }

    return stageUpdated;
  }

  async processUtterance(utterance: string, state: AppState): Promise<ProcessUtteranceResult> {
    const expectSowing = state.pendingClarificationType === 'sowing_info';
    const expectSoilMoisture = state.pendingClarificationType === 'soil_moisture';
    const frame = await this.nlu.predict(utterance, { expectSowingInfo: expectSowing, expectSoilMoisture });

    const hasKannadaChar = /[\u0C80-\u0CFF]/.test(utterance);
    const effectiveLang: Lang = (hasKannadaChar || state.lang === 'kn' || frame.lang === 'kn') ? 'kn' : 'en';

    // Always extract & apply any farm/sowing slots present in the utterance
    const stageWasJustProvided = this.applyExtractedSlots(frame, state);
    let extractedSowingResult: ProcessUtteranceResult['extractedSowing'] = undefined;
    if (stageWasJustProvided) {
      extractedSowingResult = {
        sowingDate: state.sowingDate,
        daysAfterSowing: state.daysAfterSowing ?? undefined,
        dasRecordedDate: state.dasRecordedDate,
        stageResult: this.getResolvedStage(state)
      };
    }

    // 1. OOD / Unknown handling
    if (frame.intent === 'unknown' || frame.intentConfidence < 0.6) {
      if (stageWasJustProvided && state.pendingIntent) {
        frame.intent = state.pendingIntent as any;
        state.pendingIntent = undefined;
        state.pendingClarificationType = undefined;
      } else {
        const fallbackText = effectiveLang === 'kn'
          ? 'ನಾನು ನಿಮಗೆ ಮೆಕ್ಕೆಜೋಳದ ನೀರಾವರಿ ಯೋಜನೆ, ಕೀಟ ನಿಯಂತ್ರಣ (ಲದ್ದಿ ಹುಳು), ಮತ್ತು ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣದ ಬಗ್ಗೆ ಸಲಹೆ ನೀಡಬಲ್ಲೆ. ಇವುಗಳಲ್ಲಿ ಯಾವುದರ ಬಗ್ಗೆ ತಿಳಿಯಲು ಬಯಸುತ್ತೀರಿ?'
          : 'I can help you with irrigation planning, pest control (like Fall Armyworm), and fertilizer application. Would you like to ask about one of those?';
        return { text: fallbackText, advisory: null, extractedSowing: extractedSowingResult };
      }
    }

    // 2. Greeting (does NOT ask for sowing date)
    if (frame.intent === 'greeting_smalltalk') {
      return {
        text: effectiveLang === 'kn'
          ? 'ನಮಸ್ಕಾರ! ನೀವು ಕನ್ನಡದಲ್ಲಿಯೂ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಬಹುದು. ಮೆಕ್ಕೆಜೋಳದ ನೀರಾವರಿ, ಕೀಟ ನಿಯಂತ್ರಣ ಮತ್ತು ರಸಗೊಬ್ಬರದ ಬಗ್ಗೆ ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.'
          : 'Hello! I can answer your questions in English or Kannada. Ask me about irrigation, pests, or fertilizers for your maize crop.',
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ಧಾರವಾಡ ಹವಾಮಾನ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ']
          : ['Should I irrigate today?', 'Pest control', 'Dharwad weather', 'Fertilizer dose'],
        extractedSowing: extractedSowingResult
      };
    }

    // 2b. Soil moisture checking guide (can be asked anytime, even mid-irrigation clarification)
    if (frame.intent === 'soil_moisture_guide') {
      const stageNow = this.getResolvedStage(state);
      const guideText = buildSoilMoistureGuideResponse(stageNow, state.soil, effectiveLang);
      const moistureChips = effectiveLang === 'kn'
        ? ['ಮಣ್ಣು ಒಣಗಿದೆ', 'ಮಧ್ಯಮ ತೇವಾಂಶ', 'ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ', 'ನೀರು ನಿಂತಿದೆ']
        : ['Dry / low moisture', 'Moderate / slightly dry', 'Adequate / moist', 'Waterlogged'];
      return {
        text: guideText,
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: moistureChips,
        extractedSowing: extractedSowingResult
      };
    }

    // 2c. Fertilizer mixing guide ("Should I mix with DAP?")
    if (frame.intent === 'fertilizer_mixing') {
      const stageNow = this.getResolvedStage(state);
      const mixText = buildFertilizerMixingResponse(stageNow, state.soil, effectiveLang);
      return {
        text: mixText,
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ಈ ಹಂತದಲ್ಲಿ ಯಾವ ಗೊಬ್ಬರ ಹಾಕಬೇಕು?', 'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?', 'ಸಾವಯವ ಪರ್ಯಾಯ ಕ್ರಮ ಯಾವುದು?']
          : ['What fertilizer at this stage?', 'What if it rains?', 'Is there an organic alternative?'],
        extractedSowing: extractedSowingResult
      };
    }

    // 3. Pure weather forecast query (does NOT require sowing date)
    if (frame.intent === 'weather_query') {
      const stageNow = this.getResolvedStage(state);
      const weather = analyzeWeather(this.getWeatherInput(state), stageNow);
      const loc = translateLocation(state.location || 'Dharwad', effectiveLang);
      if (!weather.isAvailable) {
        return {
          text: effectiveLang === 'kn'
            ? `**${loc} ಹವಾಮಾನ ಮಾಹಿತಿ**\n\nನೇರ ಹವಾಮಾನ ಮತ್ತು ಮಳೆ ಮುನ್ಸೂಚನೆ ಸದ್ಯಕ್ಕೆ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಸ್ಥಳೀಯ RSK ಹವಾಮಾನ ಸೂಚನೆ ಗಮನಿಸಿ.`
            : `**${loc} Weather Status**\n\nLive weather and rainfall forecast data are currently unavailable. Please check your connection or local RSK weather bulletin.`,
          advisory: null,
          isDeterministic: true,
          suggestedFollowUps: effectiveLang === 'kn'
            ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ']
            : ['Should I irrigate today?', 'Pest control', 'Fertilizer dose'],
          extractedSowing: extractedSowingResult
        };
      }
      const stageNote = stageNow
        ? (effectiveLang === 'kn'
          ? `\n\n**ನಿಮ್ಮ ಬೆಳೆ ಹಂತ (${stageNow.labelKn}${stageNow.das !== null ? `, ${stageNow.das} ದಿನಗಳು` : ''}):** ${weather.leachingRisk ? 'ಭಾರಿ ಮಳೆ ಸಾಧ್ಯತೆ ಇರುವುದರಿಂದ ನೀರಾವರಿ ಮತ್ತು ಗೊಬ್ಬರವನ್ನು ಮುಂದೂಡಿ.' : 'ಈ ಹವಾಮಾನಕ್ಕೆ ಅನುಗುಣವಾಗಿ ನೀರಾವರಿ ಮತ್ತು ಕೀಟ ಪರಿಶೀಲನೆ ಮಾಡಿ.'}`
          : `\n\n**Crop Stage Note (${stageNow.labelEn}${stageNow.das !== null ? `, ${stageNow.das} DAS` : ''}):** ${weather.leachingRisk ? 'Heavy rain forecast — hold irrigation, fertilizer, and foliar sprays.' : 'Plan irrigation and field scouting around these conditions.'}`)
        : '';
      return {
        text: effectiveLang === 'kn'
          ? `**${loc} ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಮತ್ತು ಮುನ್ಸೂಚನೆ**\n\n- **ಪ್ರಸ್ತುತ ಹವಾಮಾನ:** ${weather.currentSummaryKn}\n- **ಮಳೆ ಮುನ್ಸೂಚನೆ:** ${weather.forecastSummaryKn}${stageNote}`
          : `**${loc} Current Weather & Forecast**\n\n- **Current weather:** ${weather.currentSummaryEn}\n- **Expected rainfall:** ${weather.forecastSummaryEn}${stageNote}`,
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?', 'ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ']
          : ['What if it rains?', 'Should I irrigate today?', 'Pest control'],
        extractedSowing: extractedSowingResult
      };
    }

    // 4. Info Provisioning (when user supplies sowing date, DAS, soil moisture, pest %, or fertilizer history)
    let stageConfirmationPrefix = '';
    if (frame.intent === 'provide_info') {
      if (state.pendingIntent) {
        const resolved = this.getResolvedStage(state);
        if (stageWasJustProvided && resolved) {
          const dasText = resolved.das !== null ? `${resolved.das} DAS` : resolved.rangeLabelEn;
          const dasTextKn = resolved.das !== null ? `${resolved.das} ದಿನಗಳು` : resolved.rangeLabelKn;
          stageConfirmationPrefix = effectiveLang === 'kn'
            ? `ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳವು ಪ್ರಸ್ತುತ **${resolved.labelKn} (${dasTextKn})** ಹಂತದಲ್ಲಿದೆ.\n\nಈಗ ನಿಮ್ಮ ಬೆಳೆಯ ಹಂತ, ಮಣ್ಣು ಮತ್ತು ಹವಾಮಾನದ ಆಧಾರದ ಮೇಲೆ ಸಲಹೆಯನ್ನು ನೀಡುತ್ತಿದ್ದೇನೆ:\n\n`
            : `Your maize is currently in the **${resolved.labelEn} (${dasText})**.\n\nNow I can provide recommendations based on your crop stage, soil conditions, and weather conditions.\n\n`;
        }
        frame.intent = state.pendingIntent as any;
        state.pendingIntent = undefined;
        state.pendingClarificationType = undefined;
      } else if (frame.slots?.['pest_incidence'] !== undefined || frame.slots?.['pest_symptoms'] !== undefined) {
        frame.intent = 'pest_management';
      } else if (
        frame.slots?.['previous_fertilizer_none'] !== undefined ||
        frame.slots?.['basal_applied'] !== undefined ||
        frame.slots?.['first_top_dress_applied'] !== undefined ||
        frame.slots?.['second_top_dress_applied'] !== undefined
      ) {
        frame.intent = 'fertilizer_dose';
      } else if (frame.slots?.['soil_moisture'] !== undefined) {
        frame.intent = 'irrigation_advice';
      } else {
        const resolved = this.getResolvedStage(state);
        if (stageWasJustProvided && resolved) {
          const dasText = resolved.das !== null ? `${resolved.das} DAS` : resolved.rangeLabelEn;
          const dasTextKn = resolved.das !== null ? `${resolved.das} ದಿನಗಳು` : resolved.rangeLabelKn;
          return {
            text: effectiveLang === 'kn'
              ? `ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳವು ಪ್ರಸ್ತುತ **${resolved.labelKn} (${dasTextKn})** ಹಂತದಲ್ಲಿದೆ. ಈಗ ನೀವು ನೀರಾವರಿ, ಕೀಟ ನಿಯಂತ್ರಣ ಅಥವಾ ರಸಗೊಬ್ಬರದ ಬಗ್ಗೆ ಕೇಳಬಹುದು.`
              : `Thank you! Your maize is currently in the **${resolved.labelEn} (${dasText})**. Now you can ask about irrigation, Fall Armyworm pest control, or fertilizer for your crop.`,
            advisory: null,
            isDeterministic: true,
            suggestedFollowUps: effectiveLang === 'kn'
              ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ']
              : ['Should I irrigate today?', 'Pest control', 'Fertilizer dose'],
            extractedSowing: extractedSowingResult
          };
        }
        return {
          text: effectiveLang === 'kn'
            ? 'ಧನ್ಯವಾದಗಳು, ಮಾಹಿತಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ. ಈಗ ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ.'
            : 'Thanks for updating your field details. What would you like to ask?',
          advisory: null,
          isDeterministic: true,
          suggestedFollowUps: effectiveLang === 'kn'
            ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ']
            : ['Should I irrigate today?', 'Pest control', 'Fertilizer dose'],
          extractedSowing: extractedSowingResult
        };
      }
    }

    // 5. Meta-intents (explain_why, alternative, challenge, consequence)
    if (frame.intent === 'explain_why') {
      const adv = state.previousAdvisory;
      if (adv) {
        if (effectiveLang === 'kn') {
          const exp = adv.explanationKn || adv.recommendationKn || '';
          if (exp) {
            return {
              text: `💡 **ಸಲಹೆಯ ವೈಜ್ಞಾನಿಕ ವಿವರಣೆ:**\n\n${exp}`,
              advisory: null,
              extractedSowing: extractedSowingResult
            };
          }
          return {
            text: `💡 ಪ್ರಸ್ತುತ ಬೆಳೆ ಹಂತ ಮತ್ತು ಹವಾಮಾನ ವಿಶ್ಲೇಷಣೆಯ ಆಧಾರದ ಮೇಲೆ ಈ ಸಲಹೆ ನೀಡಲಾಗಿದೆ.`,
            advisory: null,
            extractedSowing: extractedSowingResult
          };
        }
        const factSummary = adv.facts.slice(0, 4).map((f) => `${f.label} is ${f.value}`).join(' and ');
        return {
          text: `You are advised to ${adv.headline} because ${adv.explanationEn || factSummary}.`,
          advisory: null,
          extractedSowing: extractedSowingResult
        };
      }
    }

    if (frame.intent === 'alternative') {
      const prevIntent = state.previousAdvisory?.intent;
      if (prevIntent === 'pest_management' || (!prevIntent && /pest|faw|armyworm|ಕೀಟ|ಹುಳು/i.test(utterance))) {
        return {
          text: effectiveLang === 'kn'
            ? 'ಸಾವಯವ ಪರ್ಯಾಯವಾಗಿ: ಆರಂಭಿಕ ಹಂತದಲ್ಲಿ ಮೊಟ್ಟೆ ಗುಂಪುಗಳನ್ನು ಕೈಯಿಂದ ನಾಶಪಡಿಸಿ, ಎಕರೆಗೆ 4–5 ಫೆರೋಮೋನ್ ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ, ಮತ್ತು ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ 2 ಮಿ.ಲೀ ಬೇವಿನ ಎಣ್ಣೆ (10,000 ppm) ಅಥವಾ Bacillus thuringiensis (Bt) ಬಳಸಿ.'
            : 'For an IPM/organic alternative: crush egg masses manually, install 4–5 pheromone traps/acre, and spray Neem oil (10,000 ppm) at 2 ml/litre or Bacillus thuringiensis (Bt) for young larvae.',
          advisory: null,
          isDeterministic: true,
          suggestedFollowUps: effectiveLang === 'kn'
            ? ['ನನ್ನ ಬೆಳೆಯಲ್ಲಿ 15% ಸುಳಿ ಹಾನಿ ಇದೆ', 'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?', 'ಕೀಟ ನಿಯಂತ್ರಣ']
            : ['My crop has 15% whorl damage', 'What if it rains?', 'Pest control'],
          extractedSowing: extractedSowingResult
        };
      }
      if (prevIntent === 'fertilizer_dose' || (!prevIntent && /fert|urea|dap|ಗೊಬ್ಬರ|ಯೂರಿಯಾ/i.test(utterance))) {
        return {
          text: effectiveLang === 'kn'
            ? 'ಸಾವಯವ ಪರ್ಯಾಯವಾಗಿ: ರಾಸಾಯನಿಕ ಗೊಬ್ಬರವನ್ನು ಕಡಿಮೆ ಮಾಡಲು ಕೊಟ್ಟಿಗೆ ಗೊಬ್ಬರ (FYM) ಅಥವಾ ಎರೆಹುಳು ಗೊಬ್ಬರವನ್ನು ಭೂಮಿ ಸಿದ್ಧತೆ ವೇಳೆ ಬಳಸಬಹುದು; ಬೆಳೆ ಹಂತದಲ್ಲಿ ಜೀವಾಣು ಗೊಬ್ಬರ ಅಥವಾ RSK ಸಲಹೆಯಂತೆ ಪೋಷಕಾಂಶ ನೀಡಬಹುದು.'
            : 'For an organic alternative, Farm Yard Manure (FYM) or vermicompost is best incorporated during land preparation, supplemented with biofertilizers or RSK-verified foliar nutrients.',
          advisory: null,
          isDeterministic: true,
          suggestedFollowUps: effectiveLang === 'kn'
            ? ['ಈ ಹಂತದಲ್ಲಿ ಯಾವ ಗೊಬ್ಬರ ಹಾಕಬೇಕು?', 'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?']
            : ['What fertilizer at this stage?', 'What if it rains?'],
          extractedSowing: extractedSowingResult
        };
      }
      if (state.previousAdvisory) {
        return {
          text: effectiveLang === 'kn'
            ? `ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಮತ್ತು ಬೆಳೆ ಹಂತಕ್ಕೆ, ${state.previousAdvisory.headline} ಅತ್ಯಂತ ಸೂಕ್ತವಾದ ವೈಜ್ಞಾನಿಕ ಕ್ರಮವಾಗಿದೆ.`
            : `Based on the current weather and crop stage, ${state.previousAdvisory.headline} remains the most scientifically sound action right now.`,
          advisory: null,
          isDeterministic: true,
          extractedSowing: extractedSowingResult
        };
      }
      return {
        text: effectiveLang === 'kn'
          ? 'ಮೆಕ್ಕೆಜೋಳದಲ್ಲಿ ಸಾವಯವ ಪರ್ಯಾಯಗಳು:\n- **ಕೀಟ ನಿಯಂತ್ರಣಕ್ಕೆ:** ಫೆರೋಮೋನ್ ಬಲೆಗಳು (4–5/ಎಕರೆ), ಬೇವಿನ ಎಣ್ಣೆ (10,000 ppm, 2 ಮಿ.ಲೀ/ಲೀಟರ್) ಅಥವಾ Bt ಸಿಂಪಡಣೆ.\n- **ಪೋಷಕಾಂಶಗಳಿಗೆ:** ಕೊಟ್ಟಿಗೆ ಗೊಬ್ಬರ (FYM), ಎರೆಹುಳು ಗೊಬ್ಬರ ಮತ್ತು ಜೀವಾಣು ಗೊಬ್ಬರ (RSK ಸಲಹೆ ಪಡೆಯಿರಿ).'
          : 'Organic alternatives in maize:\n- **For Pest Control (IPM):** Install 4–5 pheromone traps/acre, hand-crush egg masses, and use Neem oil (10,000 ppm at 2 ml/litre) or Bacillus thuringiensis (Bt).\n- **For Nutrients:** Incorporate Farm Yard Manure (FYM), vermicompost, or RSK-recommended biofertilizers.',
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ', 'ನೀರು ಹಾಕಬೇಕಾ?']
          : ['Pest control', 'Fertilizer dose', 'Should I irrigate today?'],
        extractedSowing: extractedSowingResult
      };
    }

    if (frame.intent === 'challenge' && state.previousAdvisory) {
      return {
        text: effectiveLang === 'kn'
          ? 'ಹೌದು, ಈ ಸಲಹೆಯು ಧಾರವಾಡ ಕೃಷಿ ವಿಶ್ವವಿದ್ಯಾಲಯದ ಮಾರ್ಗಸೂಚಿಗಳು, ನಿಮ್ಮ ಬೆಳೆಯ ಹಂತ ಮತ್ತು ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಮಾಹಿತಿಯನ್ನು ಕಟ್ಟುನಿಟ್ಟಾಗಿ ಆಧರಿಸಿದೆ.'
          : `Yes, the advice to ${state.previousAdvisory.headline} is based strictly on local agronomic models, your maize growth stage, and current weather data.`,
        advisory: null,
        isDeterministic: true,
        extractedSowing: extractedSowingResult
      };
    }

    if (frame.intent === 'consequence') {
      const stageNow = this.getResolvedStage(state);
      // If Guest/missing sowing date asks "What should I do if it rains tomorrow?", ask sowing info first!
      if (!stageNow && (state.isGuest || state.requireSowingInfo)) {
        state.pendingIntent = 'consequence';
        state.pendingUtterance = utterance;
        state.pendingClarificationType = 'sowing_info';
        return {
          text: effectiveLang === 'kn' ? ASK_SOWING_KN : ASK_SOWING_EN,
          advisory: null,
          isDeterministic: true,
          needsClarification: 'sowing_info',
          extractedSowing: extractedSowingResult
        };
      }

      const weather = analyzeWeather(this.getWeatherInput(state), stageNow);
      const customText = buildRainfallImpactResponse(
        stageNow,
        weather,
        state.previousAdvisory,
        utterance,
        effectiveLang
      );
      return {
        text: `${stageConfirmationPrefix}${customText}`,
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಈ ಹಂತದಲ್ಲಿ ಯಾವ ಗೊಬ್ಬರ ಹಾಕಬೇಕು?', 'ಕೀಟ ನಿಯಂತ್ರಣ']
          : ['Should I irrigate today?', 'What fertilizer at this stage?', 'Pest control'],
        extractedSowing: extractedSowingResult
      };
    }

    if (['explain_why', 'challenge'].includes(frame.intent) && !state.previousAdvisory) {
      return {
        text: effectiveLang === 'kn'
          ? 'ದಯವಿಟ್ಟು ಮೊದಲು ನೀರಾವರಿ, ಕೀಟ ಅಥವಾ ರಸಗೊಬ್ಬರದ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ ಕೇಳಿ. ನಂತರ ನಾನು ಕಾರಣವನ್ನು ವಿವರಿಸಬಹುದು ಅಥವಾ ಪರ್ಯಾಯಗಳನ್ನು ಸೂಚಿಸಬಹುದು.'
          : 'Could you first ask me a question about irrigation, pests, or fertilizer? Then I can explain my reasoning or suggest alternatives.',
        advisory: null,
        isDeterministic: true,
        suggestedFollowUps: effectiveLang === 'kn'
          ? ['ನೀರು ಹಾಕಬೇಕಾ?', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ']
          : ['Should I irrigate today?', 'Pest control', 'Fertilizer dose'],
        extractedSowing: extractedSowingResult
      };
    }

    // 5b. For irrigation queries in chat: once stage is known, ask soil moisture if it is still unknown
    if (frame.intent === 'irrigation_advice') {
      const resolvedStage = this.getResolvedStage(state);
      const hasExplicitDepletion = state.weatherFeatures?.dToday !== undefined && state.weatherFeatures?.dToday !== null;
      const moistureMissing = !state.soilMoisture || state.soilMoisture === 'unknown';
      if (resolvedStage && !hasExplicitDepletion && moistureMissing && state.requireSoilMoistureInChat !== false) {
        state.pendingIntent = 'irrigation_advice';
        state.pendingUtterance = utterance;
        state.pendingClarificationType = 'soil_moisture';
        const dasEn = resolvedStage.das !== null ? `${resolvedStage.das} DAS` : resolvedStage.rangeLabelEn;
        const dasKn = resolvedStage.das !== null ? `${resolvedStage.das} ದಿನಗಳು` : resolvedStage.rangeLabelKn;
        const askMoistureText = effectiveLang === 'kn'
          ? `${stageConfirmationPrefix}ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳವು ಪ್ರಸ್ತುತ **${resolvedStage.labelKn} (${dasKn})** ಹಂತದಲ್ಲಿದೆ.\n\nನಿಖರ ನೀರಾವರಿ ಸಲಹೆ ನೀಡುವ ಮೊದಲು, ನಿಮ್ಮ ಹೊಲದ ಮಣ್ಣಿನ ಪ್ರಸ್ತುತ ತೇವಾಂಶ ಸ್ಥಿತಿ ಹೇಗಿದೆ?\n1. ಮಣ್ಣು ಒಣಗಿದೆ (ತೇವಾಂಶ ಕಡಿಮೆ)\n2. ಮಧ್ಯಮ ತೇವಾಂಶ (ಸ್ವಲ್ಪ ಒಣಗುತ್ತಿದೆ)\n3. ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ\n4. ನೀರು ನಿಂತಿದೆ (ಅತಿಯಾದ ತೇವಾಂಶ)`
          : `${stageConfirmationPrefix}Your maize is currently in the **${resolvedStage.labelEn} (${dasEn})**.\n\nBefore I give an irrigation recommendation, what is the current soil moisture status in your field?\n1. Dry / low moisture\n2. Moderate / slightly dry\n3. Adequate / moist\n4. Waterlogged / standing water`;
        return {
          text: askMoistureText,
          advisory: null,
          needsClarification: 'soil_moisture',
          extractedSowing: extractedSowingResult
        };
      }
    }

    // 6. Domain Reasoning (Irrigation, Pest Management, Fertilizer Dose)
    const combinedFeatures = {
      ...state.weatherFeatures,
      weather: this.getWeatherInput(state),
      location: state.location || 'Dharwad',
      stage: state.stage,
      sowingDate: state.sowingDate,
      daysAfterSowing: state.daysAfterSowing,
      dasRecordedDate: state.dasRecordedDate,
      isGuest: state.isGuest,
      requireSowingInfo: state.requireSowingInfo,
      soil: state.soil || state.weatherFeatures?.soil,
      soilMoisture: state.soilMoisture,
      previousFertilizer: state.previousFertilizer,
      pestObservation: state.pestObservation
    };

    let advisory: Advisory | null = null;
    try {
      advisory = this.ruleEngine.evaluate(frame, combinedFeatures);
    } catch (e: any) {
      if (e.message?.startsWith('MISSING_FEATURE:')) {
        const missingKey = e.message.split(':')[1];
        state.pendingIntent = frame.intent;
        state.pendingUtterance = utterance;

        if (missingKey.includes('stage')) {
          state.pendingClarificationType = 'sowing_info';
          return {
            text: effectiveLang === 'kn' ? ASK_SOWING_KN : ASK_SOWING_EN,
            advisory: null,
            needsClarification: 'sowing_info',
            extractedSowing: extractedSowingResult
          };
        }
        if (missingKey.includes('location')) {
          state.pendingClarificationType = 'location';
          return {
            text: effectiveLang === 'kn'
              ? 'ನಿಮ್ಮ ಜಮೀನು ಯಾವ ತಾಲೂಕು/ಜಿಲ್ಲೆಯಲ್ಲಿದೆ?'
              : 'Which district or location is your field in?',
            advisory: null,
            needsClarification: 'location',
            extractedSowing: extractedSowingResult
          };
        }
        if (missingKey.includes('soil')) {
          state.pendingClarificationType = 'soil_moisture';
          return {
            text: effectiveLang === 'kn'
              ? 'ನಿಮ್ಮ ಜಮೀನಿನಲ್ಲಿ ಯಾವ ರೀತಿಯ ಮಣ್ಣು ಇದೆ? (ಉದಾಹರಣೆಗೆ: ಕೆಂಪು ಮಣ್ಣು, ಕಪ್ಪು ಮಣ್ಣು)'
              : 'What type of soil do you have in your field? (e.g., red soil, black soil)',
            advisory: null,
            extractedSowing: extractedSowingResult
          };
        }
        return {
          text: effectiveLang === 'kn' ? `ನನಗೆ ಹೆಚ್ಚಿನ ಮಾಹಿತಿ ಬೇಕು: ${missingKey}` : `I need more information about: ${missingKey}`,
          advisory: null,
          extractedSowing: extractedSowingResult
        };
      }
      throw e;
    }

    let response = '';
    if (advisory && advisory.templateId !== 'fallback') {
      state.previousAdvisory = advisory;
      // Preserve pendingIntent if advisory explicitly asks for field clarification (pest_incidence, previous_fertilizer, soil_moisture)
      if (advisory.needsClarification && advisory.needsClarification.length > 0) {
        const clarKey = advisory.needsClarification[0] as AppState['pendingClarificationType'];
        state.pendingIntent = frame.intent;
        state.pendingClarificationType = clarKey;
      } else {
        state.pendingIntent = undefined;
        state.pendingClarificationType = undefined;
      }
      const body = renderAdvisoryTemplate(advisory, state.sessionId, state.turnIndex, state.stage || '', effectiveLang);
      response = `${stageConfirmationPrefix}${body}`;
      if (advisory.suggestedFollowUps && advisory.suggestedFollowUps.length > 0) {
        const followUps = effectiveLang === 'kn'
          ? advisory.suggestedFollowUps.map((fu) => FOLLOW_UP_TRANSLATIONS_KN[fu] || fu)
          : advisory.suggestedFollowUps;
        const header = effectiveLang === 'kn' ? 'ಸೂಚಿಸಲಾದ ಮುಂದಿನ ಪ್ರಶ್ನೆಗಳು:' : 'Suggested follow-up questions:';
        response += `\n\n---\n**${header}**\n${followUps.map((s) => `- ${s}`).join('\n')}`;
      }
    } else {
      const docs = searchHybrid(utterance, [1, 0, 0, 0]);
      if (docs.length > 0) {
        response = docs[0].text_en;
      } else {
        response = effectiveLang === 'kn'
          ? 'ನಾನು ನಿಮಗೆ ಮೆಕ್ಕೆಜೋಳದ ನೀರಾವರಿ ಯೋಜನೆ, ಕೀಟ ನಿಯಂತ್ರಣ (ಲದ್ದಿ ಹುಳು), ಮತ್ತು ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣದ ಬಗ್ಗೆ ಸಲಹೆ ನೀಡಬಲ್ಲೆ. ಇವುಗಳಲ್ಲಿ ಯಾವುದರ ಬಗ್ಗೆ ತಿಳಿಯಲು ಬಯಸುತ್ತೀರಿ?'
          : 'I can help you with irrigation planning, pest control (like Fall Armyworm), and fertilizer application. Would you like to ask about one of those?';
      }
    }

    // Grounded paraphrase if explicitly enabled in CoreConfig
    if (this.config.generationEnabled) {
      const docs = !advisory ? searchHybrid(utterance, [1, 0, 0, 0]) : [];
      const cardText = docs.length > 0 ? docs[0].text_en : null;
      const paraphrase = await generateParaphrase(
        this.config.generationPort,
        advisory,
        cardText,
        frame.normalized,
        [],
        effectiveLang
      );
      if (paraphrase) {
        response = paraphrase;
      }
    }

    return {
      text: response,
      advisory: advisory && advisory.templateId !== 'fallback' ? advisory : null,
      isDeterministic: Boolean(advisory && advisory.templateId !== 'fallback'),
      extractedSowing: extractedSowingResult
    };
  }
}

function buildSoilMoistureGuideResponse(
  stage: CropStageResult | null,
  soilType: string | undefined,
  lang: Lang
): string {
  const isKn = lang === 'kn';
  const soilLower = (soilType || '').toLowerCase();
  const isRed = soilLower.includes('red') || soilLower.includes('ಕೆಂಪು');
  const isBlack = soilLower.includes('black') || soilLower.includes('ಕಪ್ಪು');

  const depthEn =
    stage?.stageId === 'sowing_establishment' ? '5–7 cm (seed zone)' :
    stage?.stageId === 'vegetative' ? '15 cm (active root zone)' :
    stage?.stageId === 'flowering' ? '15–20 cm (deep root zone)' :
    '15 cm (root zone)';

  const depthKn =
    stage?.stageId === 'sowing_establishment' ? '5–7 ಸೆಂ.ಮೀ (ಬೀಜದ ಆಳ)' :
    stage?.stageId === 'vegetative' ? '15 ಸೆಂ.ಮೀ (ಬೇರು ವಲಯ)' :
    stage?.stageId === 'flowering' ? '15–20 ಸೆಂ.ಮೀ (ಆಳವಾದ ಬೇರು ವಲಯ)' :
    '15 ಸೆಂ.ಮೀ (ಬೇರು ವಲಯ)';

  const stageHeaderEn = stage ? ` (${stage.labelEn}${stage.das !== null ? `, ${stage.das} DAS` : ''})` : '';
  const stageHeaderKn = stage ? ` (${stage.labelKn}${stage.das !== null ? `, ${stage.das} ದಿನಗಳು` : ''})` : '';

  const soilNoteEn = isBlack
    ? 'For **Black Soil**: squeeze a handful firmly — dry soil forms hard/dusty crumbs; adequate soil rolls into a smooth ribbon/ball without sticking excessively; waterlogged soil feels like wet mud.'
    : isRed
      ? 'For **Red Soil**: squeeze a handful firmly — dry soil falls apart immediately into loose grains; moderate soil holds a weak ball that crumbles on gentle tap; adequate soil holds a soft ball and leaves slight dampness on your palm.'
      : 'Check with the **hand-feel ball test** (Black Soil feels sticky when wet and cracks when dry; Red/Loamy Soil crumbles when dry and forms a weak ball when moist).';

  const soilNoteKn = isBlack
    ? '**ಕಪ್ಪು ಮಣ್ಣಿನಲ್ಲಿ:** ಹಿಡಿ ಮಣ್ಣನ್ನು ಕೈಯಲ್ಲಿ ಹಿಂಡಿ ನೋಡಿ — ಒಣಗಿದ್ದರೆ ಗಟ್ಟಿಯಾದ ಹೆಂಟೆ/ಪುಡಿಯಂತಿರುತ್ತದೆ; ಹದ ತೇವಾಂಶವಿದ್ದರೆ ಮೃದುವಾದ ಉಂಡೆಯಾಗುತ್ತದೆ; ಅತಿಯಾದ ನೀರಿದ್ದರೆ ಕೆಸರಿನಂತೆ ಕೈಗೆ ಅಂಟುತ್ತದೆ.'
    : isRed
      ? '**ಕೆಂಪು ಮಣ್ಣಿನಲ್ಲಿ:** ಹಿಡಿ ಮಣ್ಣನ್ನು ಕೈಯಲ್ಲಿ ಹಿಂಡಿ — ಒಣಗಿದ್ದರೆ ಉದುರಿಹೋಗುತ್ತದೆ; ಮಧ್ಯಮ ತೇವಾಂಶವಿದ್ದರೆ ಸಡಿಲ ಉಂಡೆಯಾಗಿ ತಟ್ಟಿದರೆ ಒಡೆಯುತ್ತದೆ; ಸಾಕಷ್ಟು ತೇವಾಂಶವಿದ್ದರೆ ಉಂಡೆ ಕಟ್ಟಿ ಅಂಗೈಗೆ ತೇವಾಂಶ ತಾಗುತ್ತದೆ.'
      : '**ಕೈಯಿಂದ ಉಂಡೆ ಕಟ್ಟುವ ಪರೀಕ್ಷೆ:** ಕಪ್ಪು ಮಣ್ಣು ಒಣಗಿದಾಗ ಬಿರುಕು ಬಿಡುತ್ತದೆ ಮತ್ತು ಅತಿಯಾದ ನೀರಿದ್ದರೆ ಕೆಸರಾಗುತ್ತದೆ; ಕೆಂಪು/ಎರಡುಮಣ್ಣು ಒಣಗಿದಾಗ ಉದುರಿಹೋಗುತ್ತದೆ ಮತ್ತು ಹದ ತೇವವಿದ್ದಾಗ ಉಂಡೆಯಾಗುತ್ತದೆ.';

  if (isKn) {
    return `**ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರೀಕ್ಷಿಸುವ ವಿಧಾನ${stageHeaderKn}**\n\n` +
      `1. **ಪರೀಕ್ಷಾ ಆಳ:** ಗಿಡದ ಸಾಲಿನ ಪಕ್ಕದಲ್ಲಿ **${depthKn}** ಆಳದ ಮಣ್ಣನ್ನು ತೆಗೆಯಿರಿ.\n` +
      `2. ${soilNoteKn}\n` +
      `3. **4 ಸ್ಥಿತಿಗಳ ಗುರುತು:**\n` +
      `   - **ಒಣಗಿದೆ:** ಉಂಡೆ ಕಟ್ಟಲು ಆಗುವುದಿಲ್ಲ / ಪುಡಿಯಾಗುತ್ತದೆ.\n` +
      `   - **ಮಧ್ಯಮ:** ಉಂಡೆ ಕಟ್ಟುತ್ತದೆ ಆದರೆ ಮೆಲ್ಲಗೆ ತಟ್ಟಿದರೆ ಒಡೆಯುತ್ತದೆ.\n` +
      `   - **ಸಾಕಷ್ಟು ತೇವಾಂಶ:** ಗಟ್ಟಿಯಾದ ಉಂಡೆಯಾಗುತ್ತದೆ, ನೀರು ತೊಟ್ಟಿಕ್ಕುವುದಿಲ್ಲ.\n` +
      `   - **ನೀರು ನಿಂತಿದೆ:** ಹಿಂಡಿದಾಗ ನೀರು ಹೊರಬರುತ್ತದೆ ಅಥವಾ ಕೆಸರಾಗಿದೆ.\n\n` +
      `ನಿಮ್ಮ ಹೊಲದ ಸ್ಥಿತಿಯನ್ನು ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿದರೆ ತಕ್ಷಣ ನೀರಾವರಿ ಸಲಹೆ ನೀಡುತ್ತೇನೆ.`;
  }

  return `**How to Check Field Soil Moisture${stageHeaderEn}**\n\n` +
    `1. **Dig Depth:** Take a handful of soil from **${depthEn}** near the maize row (discard the dry top 2 cm crust).\n` +
    `2. ${soilNoteEn}\n` +
    `3. **Classify into 4 levels:**\n` +
    `   - **Dry:** Crumbles / powdery, will not form a ball.\n` +
    `   - **Moderate:** Forms a weak ball that breaks easily when tapped.\n` +
    `   - **Adequate:** Forms a firm moist ball, leaves slight dampness on palm, no dripping water.\n` +
    `   - **Waterlogged:** Free water squeezes out or soil is muddy.\n\n` +
    `Tap your field's moisture status below to get your irrigation advice immediately.`;
}

function buildFertilizerMixingResponse(
  stage: CropStageResult | null,
  _soilType: string | undefined,
  lang: Lang
): string {
  const isKn = lang === 'kn';
  const stageId = stage?.stageId;
  const stageEn = stage ? `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}` : 'Maize Crop';
  const stageKn = stage ? `${stage.labelKn}${stage.das !== null ? ` (${stage.das} ದಿನಗಳು)` : ''}` : 'ಮೆಕ್ಕೆಜೋಳ';

  let stageSpecificEn = '';
  let stageSpecificKn = '';

  if (stageId === 'sowing_establishment') {
    stageSpecificEn = 'At **Sowing / Establishment (0–15 DAS)**, DAP (18-46-0) is appropriate **only as a basal dose** if not yet applied — side-band it 3–5 cm away from seedlings in moist soil. Do NOT store Urea and DAP mixed together; mix only immediately before soil incorporation.';
    stageSpecificKn = '**ಬಿತ್ತನೆ / ಸಸಿ ಹಂತದಲ್ಲಿ (0–15 ದಿನ):** ನೀವು ಇನ್ನೂ ಮೂಲ ಗೊಬ್ಬರ ಹಾಕದಿದ್ದರೆ ಮಾತ್ರ DAP ಅನ್ನು ಸಸಿಯಿಂದ 3–5 ಸೆಂ.ಮೀ ದೂರದಲ್ಲಿ ತೇವದ ಮಣ್ಣಿನಲ್ಲಿ ಹಾಕಿ ಮಣ್ಣು ಮುಚ್ಚಿ. ಯೂರಿಯಾ ಮತ್ತು DAP ಅನ್ನು ಮುಂಚಿತವಾಗಿ ಬೆರೆಸಿ ಇಡಬೇಡಿ — ಹಾಕುವ ತಕ್ಷಣದ ಮೊದಲು ಮಾತ್ರ ಬೆರೆಸಿ.';
  } else if (stageId === 'vegetative') {
    stageSpecificEn = 'At **Vegetative Stage (16–45 DAS)**, **do NOT mix DAP into top-dressing** if basal DAP was already applied. Phosphorus from top-dressed DAP moves poorly in soil and stays near the surface. Apply **Urea only** for vegetative nitrogen splits in moist soil.';
    stageSpecificKn = '**ಬೆಳವಣಿಗೆ ಹಂತದಲ್ಲಿ (16–45 ದಿನ):** ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ ಈಗಾಗಲೇ ಮೂಲ ಗೊಬ್ಬರ (DAP) ಹಾಕಿದ್ದರೆ **ಮೇಲುಗೊಬ್ಬರದೊಂದಿಗೆ DAP ಬೆರೆಸಬೇಡಿ**. ಮೇಲಿನಿಂದ ಹಾಕಿದ DAP ಬೇರುಗಳಿಗೆ ಸರಿಯಾಗಿ ತಲುಪುವುದಿಲ್ಲ. ಈ ಹಂತದಲ್ಲಿ ತೇವದ ಮಣ್ಣಿನಲ್ಲಿ **ಯೂರಿಯಾ ಮಾತ್ರ** ಹಾಕಿ.';
  } else if (stageId === 'flowering' || stageId === 'maturity') {
    stageSpecificEn = `At **${stageEn}**, **do NOT apply or mix DAP**. Phosphorus cannot benefit the crop at this late stage and adds unnecessary cost.`;
    stageSpecificKn = `**${stageKn}** ಹಂತದಲ್ಲಿ **DAP ಬಳಸಬೇಡಿ ಅಥವಾ ಬೆರೆಸಬೇಡಿ**. ಈ ಹಂತದಲ್ಲಿ ರಂಜಕ (DAP) ಬೆಳೆಗೆ ಉಪಯೋಗವಾಗುವುದಿಲ್ಲ ಮತ್ತು ವೆಚ್ಚ ಮಾತ್ರ ಹೆಚ್ಚುತ್ತದೆ.`;
  } else {
    stageSpecificEn = 'Use **DAP at sowing (basal)** for Phosphorus and starter Nitrogen, and use **Urea separately for vegetative top-dressing** (20–45 DAS). Never store Urea + DAP mixed together because they absorb moisture and turn sticky/cakey.';
    stageSpecificKn = '**DAP ಅನ್ನು ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ (ಮೂಲ ಗೊಬ್ಬರವಾಗಿ)** ಮಾತ್ರ ಬಳಸಿ ಮತ್ತು **ಯೂರಿಯಾವನ್ನು ಬೆಳವಣಿಗೆ ಹಂತದ ಮೇಲುಗೊಬ್ಬರವಾಗಿ (20–45 ದಿನ)** ಪ್ರತ್ಯೇಕವಾಗಿ ಹಾಕಿ. ಯೂರಿಯಾ ಮತ್ತು DAP ಬೆರೆಸಿ ಇಟ್ಟರೆ ತೇವಾಂಶ ಹೀರಿ ಗಂಟುಗಟ್ಟುತ್ತದೆ.';
  }

  if (isKn) {
    return `**ಯೂರಿಯಾ ಮತ್ತು DAP ಬೆರೆಸುವಿಕೆ ಸಲಹೆ – ${stageKn}**\n\n` +
      `- ${stageSpecificKn}\n` +
      `- **ವಿಜ್ಞಾನದ ಕಾರಣ:** ಯೂರಿಯಾ ತೇವಾಂಶವನ್ನು ವೇಗವಾಗಿ ಹೀರಿಕೊಳ್ಳುವುದರಿಂದ (hygroscopic) DAP ಜೊತೆ ಬೆರೆಸಿ ಸಂಗ್ರಹಿಸಿದರೆ ಮುದ್ದೆಯಾಗುತ್ತದೆ. ಜೊತೆಗೆ ರಂಜಕ (P) ಮಣ್ಣಿನಲ್ಲಿ ಚಲಿಸದ ಕಾರಣ DAP ಅನ್ನು ಬಿತ್ತನೆ ಸಮಯದಲ್ಲೇ ಮಣ್ಣಿನೊಳಗೆ ಹಾಕಬೇಕು.`;
  }

  return `**Mixing Urea & DAP Guidance — ${stageEn}**\n\n` +
    `- ${stageSpecificEn}\n` +
    `- **Why:** Urea absorbs moisture rapidly and cakes when pre-mixed with DAP, and Phosphorus in DAP is immobile in soil so surface top-dressing is ineffective compared to basal placement.`;
}

function buildRainfallImpactResponse(
  stage: CropStageResult | null,
  weather: WeatherAnalysis,
  previousAdvisory: Advisory | null,
  utterance: string,
  lang: Lang
): string {
  const isKn = lang === 'kn';
  const rain24 = weather.forecastRain24hMm ?? 0;
  const rain72 = weather.forecastRain72hMm ?? 0;
  const temp = weather.currentTempC;
  const askingNoRain = /does not rain|doesn't rain|no rain|ಮಳೆ ಬರದಿದ್ದರೆ|ಮಳೆ ಇಲ್ಲದಿದ್ದರೆ/i.test(utterance);

  const stageNameEn = stage ? `${stage.labelEn}${stage.das !== null ? ` (${stage.das} DAS)` : ''}` : 'Maize Crop';
  const stageNameKn = stage ? `${stage.labelKn}${stage.das !== null ? ` (${stage.das} ದಿನಗಳು)` : ''}` : 'ಮೆಕ್ಕೆಜೋಳ';

  const forecastLineEn = weather.isAvailable
    ? `Live forecast: **${rain24} mm** in the next 24h | **${rain72} mm** over 72h${temp !== null ? ` | Current temp: **${temp}°C**` : ''}.`
    : 'Live rainfall forecast is unavailable; verify local weather before taking field action.';
  const forecastLineKn = weather.isAvailable
    ? `ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ: ಮುಂದಿನ 24 ಗಂಟೆಗಳಲ್ಲಿ **${rain24} ಮಿ.ಮೀ** | 72 ಗಂಟೆಗಳಲ್ಲಿ **${rain72} ಮಿ.ಮೀ** ಮಳೆ${temp !== null ? ` | ತಾಪಮಾನ: **${temp}°C**` : ''}.`
    : 'ನೇರ ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ; ಯಾವುದೇ ಕ್ರಮದ ಮೊದಲು ಸ್ಥಳೀಯ ಹವಾಮಾನವನ್ನು ಪರಿಶೀಲಿಸಿ.';

  const rainExpected = weather.isAvailable && (rain24 >= 5 || rain72 >= 10);
  const heavyRainExpected = weather.isAvailable && (rain24 >= 15 || rain72 >= 25);

  const bulletsEn: string[] = [];
  const bulletsKn: string[] = [];

  if (!stage || stage.stageId === 'sowing_establishment') {
    if (askingNoRain || !rainExpected) {
      bulletsEn.push(`**Seedbed & Irrigation (0–15 DAS):** ${weather.isAvailable ? `Only ${rain72} mm rain is forecast.` : ''} Check the top 5–7 cm soil; give only a light irrigation if dry so seeds germinate evenly without crusting or rotting.`);
      bulletsEn.push('**Fertilizer:** Keep basal DAP/MOP placed near the seed row in moist soil; do NOT apply Urea top-dressing yet (wait until 20–25 DAS).');
      bulletsEn.push('**Pest Scouting:** Dry warm spells favor early cutworm/FAW egg-laying — inspect seedlings (10 plants at 5 spots).');

      bulletsKn.push(`**ಬೀಜ ಮೊಳಕೆ ಮತ್ತು ನೀರಾವರಿ (0–15 ದಿನ):** ${weather.isAvailable ? `ಮುಂದಿನ 72 ಗಂಟೆಗಳಲ್ಲಿ ಕೇವಲ ${rain72} ಮಿ.ಮೀ ಮಳೆ ನಿರೀಕ್ಷಿಸಲಾಗಿದೆ.` : ''} 5–7 ಸೆಂ.ಮೀ ಆಳದ ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಮಾತ್ರ ಹಗುರ ನೀರು ನೀಡಿ; ಭಾರಿ ನೀರಾವರಿ ಮಾಡಿದರೆ ಬೀಜ ಕೊಳೆಯಬಹುದು.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಬಿತ್ತನೆ ಮೂಲ ಗೊಬ್ಬರ (DAP/MOP) ಹಾಕದಿದ್ದರೆ ತೇವದ ಮಣ್ಣಿನಲ್ಲಿ ಬದಿಗೆ ಹಾಕಿ; 0–15 ದಿನಗಳಲ್ಲಿ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಬೇಡಿ.');
      bulletsKn.push('**ಕೀಟ ಪರಿಶೀಲನೆ:** ಒಣ ಹವಾಮಾನದಲ್ಲಿ ಸಸಿ ಕತ್ತರಿಸುವ ಹುಳು ಮತ್ತು ಲದ್ದಿ ಹುಳು ಮೊಟ್ಟೆಗಳಿಗಾಗಿ ಹೊಲದ 5 ಕಡೆ ಸಸಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.');
    } else {
      bulletsEn.push(`**Drainage & Germination (0–15 DAS):** ${heavyRainExpected ? 'Heavy rain forecast risks seed rot and crusting.' : 'Expected rain will moisten the seedbed.'} Skip irrigation and open drainage furrows so water does not stagnate over young seedlings.`);
      bulletsEn.push('**Fertilizer:** Delay any pending basal application until heavy downpours pass so nutrients do not wash away.');
      bulletsEn.push('**Pest Management:** Do not spray during rain; re-inspect seedlings after rain stops.');

      bulletsKn.push(`**ನೀರು ಬಸಿಗಾಲುವೆ ಮತ್ತು ಮೊಳಕೆ (0–15 ದಿನ):** ${heavyRainExpected ? 'ಭಾರಿ ಮಳೆಯಿಂದ ಬೀಜ ಕೊಳೆಯುವ ಮತ್ತು ಮಣ್ಣು ಗಟ್ಟಿಯಾಗುವ ಅಪಾಯವಿದೆ.' : 'ಮಳೆಯು ಮೊಳಕೆಗೆ ಪೂರಕ ತೇವಾಂಶ ನೀಡಲಿದೆ.'} ನೀರಾವರಿ ನಿಲ್ಲಿಸಿ ಸಸಿಗಳ ಬುಡದಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಬಸಿಗಾಲುವೆ ತೆರೆಯಿರಿ.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಭಾರಿ ಮಳೆಯ ಮುನ್ನ ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಬೇಡಿ; ಮಳೆ ನಿಂತು ಹದವಾದಾಗ ಹಾಕಿ.');
      bulletsKn.push('**ಕೀಟ ನಿಯಂತ್ರಣ:** ಮಳೆಯ ಸಮಯದಲ್ಲಿ ಸಿಂಪಡಿಸಬೇಡಿ; ಮಳೆ ನಿಂತ ನಂತರ ಸಸಿಗಳನ್ನು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.');
    }
  } else if (stage.stageId === 'vegetative') {
    if (askingNoRain || !rainExpected) {
      bulletsEn.push(`**Irrigation (16–45 DAS):** ${weather.isAvailable ? `Low rain (${rain72} mm in 72h)` : 'If rain fails'}, check soil at 15 cm depth; irrigate in furrows if soil crumbles dry, especially during hot days.`);
      bulletsEn.push('**Fertilizer:** Vegetative Urea split (~25 kg/acre if not already applied) is safe only when root-zone soil has moisture — avoid applying onto dry soil.');
      bulletsEn.push('**Pest Scouting:** Warm dry weather increases Fall Armyworm whorl damage; scout 50 plants before deciding on IPM or RSK-verified control.');

      bulletsKn.push(`**ನೀರಾವರಿ (16–45 ದಿನ):** ${weather.isAvailable ? `ಮಳೆ ನಿರೀಕ್ಷೆ ಕಡಿಮೆ ಇದೆ (${rain72} ಮಿ.ಮೀ / 72 ಗಂ).` : 'ಮಳೆ ಬರದಿದ್ದರೆ'} 15 ಸೆಂ.ಮೀ ಆಳದ ಮಣ್ಣನ್ನು ಪರೀಕ್ಷಿಸಿ; ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಸಾಲುಗಳಲ್ಲಿ ನೀರು ಹಾಯಿಸಿ.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಈ ಹಂತದ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಬಾಕಿಯಿದ್ದರೆ ಮಣ್ಣಿನಲ್ಲಿ ತೇವಾಂಶ ಇದ್ದಾಗ ಮಾತ್ರ ಹಾಕಿ; ಒಣ ಮಣ್ಣಿನಲ್ಲಿ ಹಾಕಬೇಡಿ.');
      bulletsKn.push('**ಕೀಟ ಪರಿಶೀಲನೆ:** ಒಣ ಮತ್ತು ಬೆಚ್ಚಗಿನ ಹವಾಮಾನದಲ್ಲಿ ಸುಳಿಯೊಳಗೆ ಲದ್ದಿ ಹುಳು ಬಾಧೆ ಹೆಚ್ಚಾಗಬಹುದು; 50 ಗಿಡಗಳನ್ನು ಪರಿಶೀಲಿಸಿ IPM ಕ್ರಮ ಅನುಸರಿಸಿ.');
    } else {
      bulletsEn.push(`**Irrigation (16–45 DAS):** Postpone irrigation because expected rain (${rain24} mm in 24h; ${rain72} mm in 72h) will replenish root-zone moisture.`);
      bulletsEn.push('**Fertilizer:** Hold Urea top-dressing until rain stops — applying before rain causes nitrogen leaching and runoff.');
      bulletsEn.push('**Pest Control:** Avoid foliar spraying if rain is expected within 6–24 hours; heavy rain helps wash young larvae, then re-scout the whorl.');

      bulletsKn.push(`**ನೀರಾವರಿ (16–45 ದಿನ):** ಮುಂದಿನ ಮಳೆ (${rain24} ಮಿ.ಮೀ / 24 ಗಂ; ${rain72} ಮಿ.ಮೀ / 72 ಗಂ) ಮಣ್ಣಿನ ತೇವಾಂಶ ತುಂಬುವುದರಿಂದ ನೀರಾವರಿಯನ್ನು 3–4 ದಿನ ಮುಂದೂಡಿ.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಮಳೆ ಬರುವ ಮುನ್ನ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ ಹಾಕಬೇಡಿ (ಸಾರಜನಕ ಕೊಚ್ಚಿಹೋಗುತ್ತದೆ); ಮಳೆ ನಿಂತು ಹದ ತೇವಾಂಶ ಇದ್ದಾಗ ಹಾಕಿ.');
      bulletsKn.push('**ಕೀಟ ನಿಯಂತ್ರಣ:** ಮಳೆಗೆ ಮುನ್ನ ಔಷಧಿ ಸಿಂಪಡಿಸಿದರೆ ತೊಳೆದುಹೋಗುತ್ತದೆ; ಮಳೆ ನಿಂತ ನಂತರ ಸುಳಿಯನ್ನು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.');
    }
  } else if (stage.stageId === 'flowering') {
    if (askingNoRain || !rainExpected) {
      bulletsEn.push(`**Critical Water Stress Alert (46–65 DAS):** ${weather.isAvailable ? `Little or no rain is forecast (${rain72} mm in 72h).` : 'If rain does not occur,'} do NOT delay irrigation — tasseling and silking suffer severe barrenness if soil dries out.`);
      bulletsEn.push('**Fertilizer:** Avoid heavy Urea after silking (>55 DAS); only apply a small pre-tassel supplement (~10 kg/acre Urea) if an earlier split was missed and soil is moist.');
      bulletsEn.push('**Pollination & Pest Care:** Scout silks/tassels for FAW; avoid morning chemical sprays that harm pollinating bees.');

      bulletsKn.push(`**ನಿರ್ಣಾಯಕ ನೀರಿನ ಎಚ್ಚರಿಕೆ (46–65 ದಿನ):** ${weather.isAvailable ? `ಮುಂದಿನ 72 ಗಂಟೆಗಳಲ್ಲಿ ಮಳೆ ಸಾಧ್ಯತೆ ಕಡಿಮೆ ಇದೆ (${rain72} ಮಿ.ಮೀ).` : 'ಮಳೆ ಬರದಿದ್ದರೆ'} ನೀರಾವರಿಯನ್ನು ತಡಮಾಡಬೇಡಿ — ಹೂವು ಮತ್ತು ರೇಷ್ಮೆ ಹಂತದಲ್ಲಿ ನೀರಿನ ಕೊರತೆಯಾದರೆ ತೆನೆಯಲ್ಲಿ ಕಾಳು ಕಟ್ಟುವುದಿಲ್ಲ.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ರೇಷ್ಮೆ ಬಂದ ನಂತರ ಭಾರಿ ಯೂರಿಯಾ ಹಾಕಬೇಡಿ; ಹಿಂದಿನ ಕಂತು ತಪ್ಪಿದ್ದರೆ ಮಾತ್ರ ತೇವದ ಮಣ್ಣಿನಲ್ಲಿ ಸಣ್ಣ ಪ್ರಮಾಣ ನೀಡಬಹುದು.');
      bulletsKn.push('**ಪರಾಗಸ್ಪರ್ಶ ಮತ್ತು ಕೀಟ ರಕ್ಷಣೆ:** ತೆನೆ/ರೇಷ್ಮೆಯಲ್ಲಿ ಕೀಟ ಗಮನಿಸಿ; ಜೇನುನೊಣಗಳ ರಕ್ಷಣೆಗಾಗಿ ಬೆಳಿಗ್ಗೆ ವೇಳೆ ರಾಸಾಯನಿಕ ಸಿಂಪಡಿಸಬೇಡಿ.');
    } else {
      bulletsEn.push(`**Irrigation & Storm Care (46–65 DAS):** Expected rain (${rain24} mm in 24h) reduces immediate irrigation need, but ensure drainage so water does not stagnate and cause stalk lodging during tasseling.`);
      bulletsEn.push('**Fertilizer:** Do not broadcast fertilizer before rain; nitrogen after silking is not recommended anyway.');
      bulletsEn.push('**Pest Control:** Pause spraying until rain passes and use evening/RSK-verified selective options only if threshold is crossed.');

      bulletsKn.push(`**ಮಳೆ ಮತ್ತು ಬೆಳೆ ರಕ್ಷಣೆ (46–65 ದಿನ):** ನಿರೀಕ್ಷಿತ ಮಳೆ (${rain24} ಮಿ.ಮೀ / 24 ಗಂ) ಹೂವು ಹಂತದ ನೀರಿನ ಬೇಡಿಕೆಗೆ ಸಹಾಯಕ; ಆದರೆ ಭಾರಿ ಗಾಳಿ-ಮಳೆಯಿಂದ ಗಿಡ ಬೀಳದಂತೆ ಬಸಿಗಾಲುವೆ ನೋಡಿಕೊಳ್ಳಿ.`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಮಳೆಯ ಮುನ್ನ ಗೊಬ್ಬರ ಹಾಕಬೇಡಿ; ರೇಷ್ಮೆ ಹಂತದ ನಂತರ ಯೂರಿಯಾ ಅಗತ್ಯವಿರುವುದಿಲ್ಲ.');
      bulletsKn.push('**ಕೀಟ ನಿಯಂತ್ರಣ:** ಮಳೆ ನಿಂತ ನಂತರವೇ ಮತ್ತು ಪರಾಗಸ್ಪರ್ಶಕ್ಕೆ ತೊಂದರೆಯಾಗದಂತೆ ಸಂಜೆ ವೇಳೆ RSK ಸಲಹೆಯಂತೆ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.');
    }
  } else {
    // Maturity Stage (66-90+ DAS, including 90-100+ DAS)
    const das = stage.das ?? 75;
    const harvestReady = das >= 85;
    if (askingNoRain || !rainExpected) {
      bulletsEn.push(`**Harvest & Dry-Down (${das} DAS):** ${weather.isAvailable ? `Dry weather ahead (${rain72} mm in 72h).` : 'In dry weather,'} ${harvestReady ? 'conditions are ideal for harvesting mature cobs and sun-drying grain cleanly.' : 'allow natural grain dry-down — no irrigation is needed near maturity.'}`);
      bulletsEn.push('**Fertilizer:** No fertilizer is needed at Maturity Stage.');
      bulletsEn.push('**Pest & Cob Care:** Avoid chemical sprays near harvest to prevent pesticide residues; harvest mature cobs promptly if cob tips show bird/insect entry.');

      bulletsKn.push(`**ಕೊಯ್ಲು ಮತ್ತು ಕಾಳು ಒಣಗಿಸುವಿಕೆ (${das} ದಿನಗಳು):** ${weather.isAvailable ? `ಮುಂದಿನ 72 ಗಂಟೆಗಳಲ್ಲಿ ಒಣ ಹವಾಮಾನವಿದೆ (${rain72} ಮಿ.ಮೀ ಮಳೆ).` : 'ಮಳೆ ಇಲ್ಲದಿದ್ದರೆ'} ${harvestReady ? 'ಮಾಗಿದ ತೆನೆಗಳನ್ನು ಕೊಯ್ಲು ಮಾಡಲು ಮತ್ತು ಬಿಸಿಲಿನಲ್ಲಿ ಒಣಗಿಸಲು ಇದು ಅತ್ಯುತ್ತಮ ಸಮಯ.' : 'ಕಾಳುಗಳು ಸಹಜವಾಗಿ ಒಣಗಲು ಬಿಡಿ — ಈಗ ನೀರಾವರಿ ಅಗತ್ಯವಿಲ್ಲ.'}`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಪಕ್ವತೆಯ/ಕೊಯ್ಲು ಹಂತದಲ್ಲಿ ಯಾವುದೇ ರಸಗೊಬ್ಬರ ಹಾಕುವ ಅಗತ್ಯವಿಲ್ಲ.');
      bulletsKn.push('**ತೆನೆ ಸುರಕ್ಷತೆ:** ಕೊಯ್ಲಿಗೆ ಹತ್ತಿರ ಇರುವುದರಿಂದ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸಬೇಡಿ; ತೆನೆ ಬಲಿತಿದ್ದರೆ ತಡಮಾಡದೆ ಕೊಯ್ಲು ಮಾಡಿ.');
    } else {
      bulletsEn.push(`**Cob Rot & Lodging Protection (${das} DAS):** Rain is forecast (${rain24} mm in 24h; ${rain72} mm in 72h). Do NOT irrigate. ${harvestReady ? 'Harvest physiologically mature cobs BEFORE heavy rain hits and dry them under cover to prevent cob rot and grain sprouting.' : 'Ensure field drainage so standing water does not cause lodging or fungal ear rot.'}`);
      bulletsEn.push('**Fertilizer:** Never apply fertilizer at Maturity Stage.');
      bulletsEn.push('**Pest Control:** Do not spray pesticides close to harvest (Pre-Harvest Interval).');

      bulletsKn.push(`**ತೆನೆ ಕೊಳೆಯುವಿಕೆ ಮತ್ತು ಗಿಡ ಬೀಳುವಿಕೆ ತಡೆ (${das} ದಿನಗಳು):** ಮಳೆ ಮುನ್ಸೂಚನೆ ಇದೆ (${rain24} ಮಿ.ಮೀ / 24 ಗಂ; ${rain72} ಮಿ.ಮೀ / 72 ಗಂ). ನೀರು ಹಾಕಬೇಡಿ. ${harvestReady ? 'ಭಾರಿ ಮಳೆ ಬರುವ ಮುನ್ನವೇ ಬಲಿತ ತೆನೆಗಳನ್ನು ಕೊಯ್ಲು ಮಾಡಿ ಒಣ ಸ್ಥಳದಲ್ಲಿ ಸಂಗ್ರಹಿಸಿ — ಇಲ್ಲದಿದ್ದರೆ ತೆನೆ ಕೊಳೆಯುವ ಅಥವಾ ಕಾಳು ಮೊಳಕೆಯೊಡೆಯುವ ಅಪಾಯವಿದೆ.' : 'ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಂತು ಗಿಡ ಬೀಳದಂತೆ ಬಸಿಗಾಲುವೆಗಳನ್ನು ತೆರೆಯಿರಿ.'}`);
      bulletsKn.push('**ರಸಗೊಬ್ಬರ:** ಈ ಪಕ್ವತೆಯ ಹಂತದಲ್ಲಿ ರಸಗೊಬ್ಬರ ಅಗತ್ಯವಿಲ್ಲ.');
      bulletsKn.push('**ಕೀಟ ನಿಯಂತ್ರಣ:** ಕೊಯ್ಲು ಸಮೀಪವಿರುವುದರಿಂದ ಕೀಟನಾಶಕ ಸಿಂಪಡಿಸಬೇಡಿ.');
    }
  }

  if (previousAdvisory) {
    const prevEn = previousAdvisory.intent === 'irrigation_advice'
      ? `Previous irrigation advice (${previousAdvisory.headline})`
      : previousAdvisory.intent === 'pest_management'
        ? `Previous pest advice (${previousAdvisory.headline})`
        : `Previous fertilizer advice (${previousAdvisory.headline})`;
    const prevKn = previousAdvisory.intent === 'irrigation_advice'
      ? `ಹಿಂದಿನ ನೀರಾವರಿ ಸಲಹೆ (${previousAdvisory.headline})`
      : previousAdvisory.intent === 'pest_management'
        ? `ಹಿಂದಿನ ಕೀಟ ಸಲಹೆ (${previousAdvisory.headline})`
        : `ಹಿಂದಿನ ಗೊಬ್ಬರ ಸಲಹೆ (${previousAdvisory.headline})`;
    bulletsEn.push(`**Context Check:** Updated relative to your ${prevEn}.`);
    bulletsKn.push(`**ಸಂದರ್ಭ ಸೂಚನೆ:** ನಿಮ್ಮ ${prevKn} ಆಧರಿಸಿ ಈ ಮಳೆ ಪರಿಣಾಮವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.`);
  }

  if (isKn) {
    return `**ಮಳೆ ಪ್ರಭಾವ ಸಲಹೆ – ${stageNameKn}**\n\n${forecastLineKn}\n\n${bulletsKn.map((b) => `- ${b}`).join('\n')}`;
  }
  return `**Rainfall Impact Advisory — ${stageNameEn}**\n\n${forecastLineEn}\n\n${bulletsEn.map((b) => `- ${b}`).join('\n')}`;
}
