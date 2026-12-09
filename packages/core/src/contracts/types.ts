export type Lang = 'kn' | 'en';
export type Script = 'KANNADA_SCRIPT' | 'ENGLISH' | 'ROMANIZED_KANNADA' | 'CODE_MIXED';
export type Intent = string | 'explain_why' | 'challenge' | 'consequence' | 'alternative' | 'repeat_simpler' | 'greeting_smalltalk';

export interface SlotValue {
  value: string | number | boolean;
  unit?: string;
  normalized?: string;
}

export interface IntentFrame {
  raw: string;
  normalized: string;
  lang: Lang;
  script: Script;
  intent: Intent;
  intentConfidence: number;
  slots: Record<string, SlotValue>;
  needsClarification: string[];
  profileDefaultsUsed: string[];
}

export type AdviceAction = 'IRRIGATE' | 'WAIT' | 'SCOUT' | 'APPLY' | 'APPLY_FERTILIZER' | 'SOW' | 'HARVEST' | 'INFORM';
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'DATA_INSUFFICIENT';

export type MaizeGrowthStageId = 'sowing_establishment' | 'vegetative' | 'flowering' | 'maturity';
export type MaizeSubStage = 'VE' | 'V4' | 'V8' | 'VT' | 'R1' | 'R3' | 'R6';
export type PhenologyStageKey = 'sowing' | 'vegetative' | 'flowering' | 'yield_formation' | 'ripening';

export interface MaizeStageRangeConfig {
  id: MaizeGrowthStageId;
  minDas: number;
  maxDas: number | null; // null means open-ended (e.g., 66+)
  labelEn: string;
  labelKn: string;
  rangeLabelEn: string;
  rangeLabelKn: string;
}

export interface CropStageResult {
  stageId: MaizeGrowthStageId;
  labelEn: string;
  labelKn: string;
  das: number | null;
  sowingDate?: string;
  rangeLabelEn: string;
  rangeLabelKn: string;
  subStage: MaizeSubStage;
  phenologyStage: PhenologyStageKey;
  source: 'sowing_date' | 'das' | 'manual_stage';
}

export type SoilMoistureStatus = 'adequate' | 'moderate' | 'dry' | 'waterlogged' | 'unknown';
export type SoilTypeNormalized = 'black' | 'red' | 'loamy' | 'unknown';

export interface WeatherInput {
  isAvailable?: boolean;
  source?: 'live' | 'cached' | 'offline' | 'unavailable';
  location?: string;
  currentTempC?: number;
  minTempC?: number;
  maxTempC?: number;
  conditionText?: string;
  humidityPct?: number;
  windKph?: number;
  rainfallReceivedMm?: number;
  forecastRain24hMm?: number;
  forecastRain48to72hMm?: number;
  forecastRain72hMm?: number;
  rainChance24h?: number;
  rainChance72h?: number;
  lastUpdated?: string;
}

export interface WeatherAnalysis {
  isAvailable: boolean;
  isLive: boolean;
  source: 'live' | 'cached' | 'offline' | 'unavailable';
  currentTempC: number | null;
  minTempC: number | null;
  maxTempC: number | null;
  conditionText: string | null;
  humidityPct: number | null;
  windKph: number | null;
  rainfallReceivedMm: number | null;
  forecastRain24hMm: number | null;
  forecastRain48to72hMm: number | null;
  forecastRain72hMm: number | null;
  rainChance24h: number | null;
  et0MmDay: number | null;
  heatStress: boolean;
  moderateHeat: boolean;
  lowTemp: boolean;
  highHumidity: boolean;
  highWind: boolean;
  heavyRain24h: boolean;
  significantRain24h: boolean;
  heavyRain72h: boolean;
  significantRain72h: boolean;
  waterloggingRisk: boolean;
  sprayingSuitable: boolean;
  leachingRisk: boolean;
  fawWeatherRisk: 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN';
  currentSummaryEn: string;
  currentSummaryKn: string;
  forecastSummaryEn: string;
  forecastSummaryKn: string;
}

export interface PreviousFertilizerStatus {
  basalApplied?: boolean | null;
  firstTopDressApplied?: boolean | null;
  secondTopDressApplied?: boolean | null;
}

export interface SoilTestResults {
  available?: boolean;
  nStatus?: 'low' | 'medium' | 'high';
  pStatus?: 'low' | 'medium' | 'high';
  kStatus?: 'low' | 'medium' | 'high';
}

export interface PestObservation {
  pestName?: string;
  symptomsObserved?: boolean | null;
  incidencePct?: number | null;
  severity?: 'none' | 'low' | 'moderate' | 'high' | 'unknown';
}

export interface AdvisoryInput {
  district?: string;
  crop?: 'maize';
  sowingDate?: string;
  daysAfterSowing?: number | null;
  dasRecordedDate?: string;
  stage?: string;
  allowManualStageFallback?: boolean;
  soilType?: string;
  soilMoisture?: SoilMoistureStatus;
  dToday?: number;
  raw?: number;
  taw?: number;
  weather?: WeatherInput;
  previousFertilizer?: PreviousFertilizerStatus;
  soilTest?: SoilTestResults;
  varietyType?: 'irrigated_hybrid' | 'rainfed_hybrid' | 'composite' | 'unknown';
  pestObservation?: PestObservation;
  referenceDate?: Date;
}

export interface Fact {
  label: string;
  value: string | number;
  unit?: string;
  source: string;
}

export interface Evidence {
  ruleIds?: string[];
  modelIds?: string[];
  featureSnapshot?: Record<string, unknown>;
  cardIds?: string[];
  parameterLevel?: string;
  sources?: Array<{ doc: string; page?: number; year?: number }>;
}

export interface Advisory {
  intent: Intent;
  headline: AdviceAction;
  facts: Fact[];
  confidence: Confidence;
  evidence: Evidence;
  cautions: string[];
  nextCheck: string | null; // ISO 8601 date string
  templateId: string;
  suggestedFollowUps?: string[];
  // Structured fields for synchronized UI cards and rich chat rendering
  titleEn?: string;
  titleKn?: string;
  riskLevel?: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
  stageInfo?: CropStageResult;
  weatherSummary?: {
    available: boolean;
    currentEn: string;
    currentKn: string;
    forecastEn: string;
    forecastKn: string;
  };
  recommendationEn?: string;
  recommendationKn?: string;
  explanationEn?: string;
  explanationKn?: string;
  precautionsEn?: string[];
  precautionsKn?: string[];
  limitationsEn?: string[];
  limitationsKn?: string[];
  needsClarification?: string[];
  isProvisional?: boolean;
}
