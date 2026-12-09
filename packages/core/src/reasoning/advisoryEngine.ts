import type {
  Advisory,
  AdvisoryInput,
  CropStageResult,
  WeatherAnalysis
} from '../contracts/types';
import { detectMaizeGrowthStage } from './cropStage';
import { analyzeWeather } from './weatherAnalysis';
import { generateIrrigationAdvisory } from './irrigation';
import { generatePestAdvisory } from './pest';
import { generateFertilizerAdvisory } from './fertilizer';

export interface DashboardAdvisoryBundle {
  stage: CropStageResult | null;
  weather: WeatherAnalysis;
  irrigation: Advisory | null;
  pest: Advisory | null;
  fertilizer: Advisory | null;
}

/**
 * Generates a single domain advisory using the structured decision engine:
 * Crop Stage Detection -> Weather Analysis -> Domain Advisory Module.
 * Throws `MISSING_FEATURE:stage` if growth stage cannot be determined.
 */
export function generateDynamicAdvisory(
  intent: 'irrigation_advice' | 'pest_management' | 'fertilizer_dose',
  input: AdvisoryInput,
  options: { pestName?: string } = {}
): Advisory {
  const stage = detectMaizeGrowthStage({
    sowingDate: input.sowingDate,
    daysAfterSowing: input.daysAfterSowing,
    dasRecordedDate: input.dasRecordedDate,
    stageOverride: input.stage,
    allowManualStageFallback: input.allowManualStageFallback,
    referenceDate: input.referenceDate
  });

  if (!stage) {
    throw new Error('MISSING_FEATURE:stage');
  }

  const weather = analyzeWeather(input.weather, stage);

  switch (intent) {
    case 'irrigation_advice':
      return generateIrrigationAdvisory(input, stage, weather);
    case 'pest_management':
      return generatePestAdvisory(input, stage, weather, options.pestName || 'Fall Armyworm');
    case 'fertilizer_dose':
      return generateFertilizerAdvisory(input, stage, weather);
  }
}

/**
 * Generates synchronized advisories for Irrigation, Pest Management, and Fertilizer Dosing
 * using the exact same underlying decision engine, stage calculation, and weather analysis.
 * Returns null domain advisories when sowing date / DAS is unavailable.
 */
export function generateAllDashboardAdvisories(input: AdvisoryInput): DashboardAdvisoryBundle {
  const stage = detectMaizeGrowthStage({
    sowingDate: input.sowingDate,
    daysAfterSowing: input.daysAfterSowing,
    dasRecordedDate: input.dasRecordedDate,
    stageOverride: input.stage,
    allowManualStageFallback: input.allowManualStageFallback,
    referenceDate: input.referenceDate
  });

  const weather = analyzeWeather(input.weather, stage);

  if (!stage) {
    return {
      stage: null,
      weather,
      irrigation: null,
      pest: null,
      fertilizer: null
    };
  }

  return {
    stage,
    weather,
    irrigation: generateIrrigationAdvisory(input, stage, weather),
    pest: generatePestAdvisory(input, stage, weather, 'Fall Armyworm'),
    fertilizer: generateFertilizerAdvisory(input, stage, weather)
  };
}
