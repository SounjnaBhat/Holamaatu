import { KNOWLEDGE } from '../knowledge_compiled';
import type {
  Advisory,
  AdvisoryInput,
  IntentFrame,
  WeatherInput
} from '../contracts/types';
import { generateDynamicAdvisory } from './advisoryEngine';

export interface RuleContext {
  intent: string;
  forecastRain72h: number;
}

export interface RuleAction {
  advise: 'IRRIGATE' | 'WAIT' | 'SCOUT' | 'APPLY_CHEMICAL' | 'OUT_OF_SCOPE' | 'APPLY_FERTILIZER' | 'SOW';
  ruleId: string;
  reason: string;
  source: string;
}

export interface Rule {
  id: string;
  intent: string;
  type?: string;
  priority?: number;
  stage?: string[];
  threshold?: number;
  action?: RuleAction;
  evaluate?: (frame: any, features: any) => boolean;
  generateAdvisory?: (frame: any, features: any) => Advisory;
}

export interface Rulepack {
  name: string;
  rules: Rule[];
}

export class RuleEngine {
  private rulepacks: Rulepack[] = [];

  constructor() {
    if (KNOWLEDGE.rulepacks?.sowing) {
      this.rulepacks.push(KNOWLEDGE.rulepacks.sowing as Rulepack);
    }
  }

  // Kept for interface compatibility
  registerRule(_rule: any) {
    // Dynamic advisory modules handle irrigation, pest, and fertilizer directly.
  }

  evaluate(frame: IntentFrame, features: any): Advisory {
    const needsLocation = ['irrigation_advice', 'pest_management', 'fertilizer_dose', 'sowing_window'].includes(frame.intent);
    const needsStage = ['irrigation_advice', 'pest_management', 'fertilizer_dose'].includes(frame.intent);

    if (needsLocation && !features.location) {
      throw new Error('MISSING_FEATURE:location');
    }

    const allowManualStageFallback =
      features.isGuest || features.requireSowingInfo
        ? false
        : (features.allowManualStageFallback ?? Boolean(features.stage));

    if (
      needsStage &&
      !features.sowingDate &&
      (features.daysAfterSowing === undefined || features.daysAfterSowing === null) &&
      (!allowManualStageFallback || !features.stage)
    ) {
      throw new Error('MISSING_FEATURE:stage');
    }

    if (frame.intent === 'irrigation_advice' || frame.intent === 'pest_management' || frame.intent === 'fertilizer_dose') {
      const weatherInput: WeatherInput | undefined = features.weather
        ? features.weather
        : (features.forecastRain72h !== undefined || features.currentTempC !== undefined
          ? {
              isAvailable: features.weatherAvailable ?? true,
              source: features.weatherSource ?? (features.weatherAvailable === false ? 'unavailable' : 'live'),
              currentTempC: features.currentTempC,
              minTempC: features.minTempC,
              maxTempC: features.maxTempC,
              conditionText: features.conditionText,
              humidityPct: features.humidityPct,
              windKph: features.windKph,
              rainfallReceivedMm: features.rainfallReceivedMm,
              forecastRain24hMm: features.forecastRain24hMm,
              forecastRain48to72hMm: features.forecastRain48to72hMm,
              forecastRain72hMm: features.forecastRain72h,
              rainChance24h: features.rainChance24h
            }
          : undefined);

      const input: AdvisoryInput = {
        district: features.location,
        crop: 'maize',
        sowingDate: features.sowingDate,
        daysAfterSowing: features.daysAfterSowing,
        dasRecordedDate: features.dasRecordedDate,
        stage: features.stage,
        allowManualStageFallback,
        soilType: features.soil,
        soilMoisture: features.soilMoisture,
        dToday: features.dToday,
        raw: features.raw,
        taw: features.taw,
        weather: weatherInput,
        previousFertilizer: features.previousFertilizer,
        soilTest: features.soilTest,
        varietyType: features.varietyType,
        pestObservation: {
          pestName: (frame.slots?.['pest']?.value as string) || (frame.slots?.['pest_name']?.value as string) || features.pestObservation?.pestName,
          symptomsObserved: features.pestObservation?.symptomsObserved ?? (frame.slots?.['pest_symptoms']?.value as boolean | undefined),
          incidencePct: features.pestObservation?.incidencePct ?? (frame.slots?.['pest_incidence']?.value as number | undefined),
          severity: features.pestObservation?.severity
        },
        referenceDate: features.referenceDate
      };

      const pestName = (frame.slots?.['pest']?.value as string) || (frame.slots?.['pest_name']?.value as string) || 'Fall Armyworm';
      return generateDynamicAdvisory(frame.intent as any, input, { pestName });
    }

    // Sowing window rulepack evaluation
    if (frame.intent === 'sowing_window') {
      const forecastRain72h = features.weather?.forecastRain72hMm ?? features.forecastRain72h ?? 0;
      const rainfallReceived = features.weather?.rainfallReceivedMm ?? features.rainfallReceivedMm ?? 0;
      const effectiveRain = Math.max(forecastRain72h, rainfallReceived);
      const location = features.location || 'Dharwad';
      const rainThreshold = 25;
      const canSow = effectiveRain >= rainThreshold;

      return {
        intent: 'sowing_window',
        headline: canSow ? 'SOW' : 'WAIT',
        facts: [
          { label: 'Location', value: location, source: 'Farm Profile' },
          { label: 'Forecast Rain (72h)', value: forecastRain72h, unit: 'mm', source: 'Weather API' }
        ],
        confidence: 'MEDIUM',
        evidence: { ruleIds: [canSow ? 'SOW_R1_RAIN' : 'SOW_R2_DRY'] },
        cautions: [
          canSow
            ? 'Rainfall has exceeded 25mm in the past/next 72 hours. Soil moisture is adequate for sowing.'
            : 'Insufficient rainfall. Wait for a good soaking rain (>25mm) before sowing.'
        ],
        nextCheck: null,
        templateId: canSow ? 'SOW_R1_RAIN' : 'SOW_R2_DRY',
        suggestedFollowUps: ['Why?', 'What if it rains?'],
        titleEn: `Sowing Window Advisory — ${location}`,
        titleKn: `ಬಿತ್ತನೆ ಸಮಯ ಸಲಹೆ – ${location}`,
        recommendationEn: canSow
          ? `Moisture conditions (${effectiveRain} mm) support sowing maize in ${location} with basal fertilizer.`
          : `Wait for soaking rain (>25 mm) or pre-sowing irrigation before sowing maize in ${location}.`,
        recommendationKn: canSow
          ? `${location} ನಲ್ಲಿ ಬಿತ್ತನೆಗೆ ತೇವಾಂಶ (${effectiveRain} ಮಿ.ಮೀ) ಹದವಾಗಿದೆ; ಮೂಲ ಗೊಬ್ಬರದೊಂದಿಗೆ ಬಿತ್ತನೆ ಮಾಡಬಹುದು.`
          : `ಸಾಕಷ್ಟು ಮಳೆ (>25 ಮಿ.ಮೀ) ಅಥವಾ ಬಿತ್ತನೆ ಪೂರ್ವ ತೇವಾಂಶ ಸಿಗುವವರೆಗೆ ಕಾಯಿರಿ.`,
        explanationEn: 'Uniform maize germination requires adequate seedbed moisture in the top 5–8 cm soil layer.',
        explanationKn: 'ಮೆಕ್ಕೆಜೋಳ ಬೀಜ ಏಕರೂಪವಾಗಿ ಮೊಳಕೆಯೊಡೆಯಲು ಮೇಲ್ಪದರದ ಮಣ್ಣಿನಲ್ಲಿ ಸಾಕಷ್ಟು ತೇವಾಂಶ ಅಗತ್ಯ.',
        precautionsEn: ['Use recommended UAS Dharwad maize hybrid seed and basal NPK at sowing.'],
        precautionsKn: ['ಶಿಫಾರಸು ಮಾಡಿದ ಹೈಬ್ರಿಡ್ ಮೆಕ್ಕೆಜೋಳ ಬೀಜ ಮತ್ತು ಮೂಲ ಗೊಬ್ಬರವನ್ನು ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ ಬಳಸಿ.']
      };
    }

    return {
      intent: frame.intent as any,
      headline: 'INFORM',
      facts: [],
      confidence: 'DATA_INSUFFICIENT',
      evidence: { ruleIds: [] },
      cautions: ['No agronomic rule matched the current context.'],
      nextCheck: null,
      templateId: 'fallback',
      suggestedFollowUps: []
    };
  }
}
