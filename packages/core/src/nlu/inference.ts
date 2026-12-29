import { InferenceSession, Tensor } from 'onnxruntime-web';
import type { IntentFrame, Intent, SoilMoistureStatus } from '../contracts/types';
import { WordPieceTokenizer } from '../understanding/tokenizer';
import { UtteranceRouter } from '../understanding/router';
import type { NLUPort } from '../network/ports';
import { parseSowingInput } from '../reasoning/cropStage';

export function extractDomainSlotsFromText(
  txtRaw: string,
  allowBareNumber = false,
  expectSoilMoisture = false
): Record<string, any> {
  const txt = txtRaw.toLowerCase();
  const slots: Record<string, any> = {};

  // Sowing date / DAS extraction
  const sowing = parseSowingInput(txtRaw, { allowBareNumber });
  if (sowing) {
    slots['sowing_info'] = { value: sowing };
    if (sowing.daysAfterSowing !== undefined) {
      slots['stage'] = { value: `${sowing.daysAfterSowing} days` };
    }
  }

  // Soil type
  if (txt.includes('red') || txt.includes('ಕೆಂಪು')) {
    slots['soil'] = { value: 'Red Soil' };
  } else if (txt.includes('black') || txt.includes('ಕಪ್ಪು')) {
    slots['soil'] = { value: 'Black Soil' };
  } else if (txt.includes('loam') || txt.includes('ಎರಡುಮಣ್ಣು')) {
    slots['soil'] = { value: 'Loamy Soil' };
  }

  // Soil moisture cues
  let soilMoisture: SoilMoistureStatus | null = null;
  if (
    txt.includes('waterlog') ||
    txt.includes('standing water') ||
    txt.includes('flooded') ||
    txt.includes('ನೀರು ನಿಂತಿದೆ') ||
    txt.includes('ಜಲಾವೃತ')
  ) {
    soilMoisture = 'waterlogged';
  } else if (
    txt.includes('soil is dry') ||
    txt.includes('very dry') ||
    txt.includes('dry soil') ||
    txt.includes('low moisture') ||
    txt.includes('dry / low moisture') ||
    txt.includes('ಒಣಗಿದೆ') ||
    txt.includes('ತೇವಾಂಶ ಕಡಿಮೆ') ||
    txt.includes('ತೇವಾಂಶ ಇಲ್ಲ') ||
    (expectSoilMoisture && (/\bdry\b/.test(txt) || txt.includes('ಒಣ')))
  ) {
    soilMoisture = 'dry';
  } else if (
    txt.includes('slightly dry') ||
    txt.includes('moderate moisture') ||
    txt.includes('moderate / slightly dry') ||
    txt.includes('ಮಧ್ಯಮ ತೇವಾಂಶ') ||
    (expectSoilMoisture && (txt.includes('moderate') || txt.includes('ಮಧ್ಯಮ')))
  ) {
    soilMoisture = 'moderate';
  } else if (
    txt.includes('adequate moisture') ||
    txt.includes('adequate / moist') ||
    txt.includes('soil is moist') ||
    txt.includes('enough moisture') ||
    txt.includes('wet soil') ||
    txt.includes('ಸಾಕಷ್ಟು ತೇವಾಂಶ') ||
    txt.includes('ತೇವಾಂಶ ಇದೆ') ||
    (expectSoilMoisture && (txt.includes('adequate') || txt.includes('moist') || txt.includes('wet') || txt.includes('ಸಾಕಷ್ಟು')))
  ) {
    soilMoisture = 'adequate';
  }
  if (soilMoisture) {
    slots['soil_moisture'] = { value: soilMoisture };
  }

  // Location
  if (txt.includes('belagavi') || txt.includes('belgaum') || txt.includes('ಬೆಳಗಾವಿ')) slots['location'] = { value: 'Belagavi' };
  else if (txt.includes('haveri') || txt.includes('ಹಾವೇರಿ')) slots['location'] = { value: 'Haveri' };
  else if (txt.includes('gadag') || txt.includes('ಗದಗ')) slots['location'] = { value: 'Gadag' };
  else if (txt.includes('hubli') || txt.includes('hubballi') || txt.includes('ಹುಬ್ಬಳ್ಳಿ')) slots['location'] = { value: 'Hubli' };
  else if (txt.includes('dharwad') || txt.includes('ಧಾರವಾಡ')) slots['location'] = { value: 'Dharwad' };

  // Pest incidence % or absence
  const pctMatch = txt.match(/(\d{1,3})\s*%\s*(?:damage|whorl|leaf|leaves|plants|infest|affected|ಹಾನಿ)?/i)
    || txt.match(/(\d{1,3})\s*percent/i);
  if (pctMatch) {
    const pct = Math.min(100, Math.max(0, parseInt(pctMatch[1], 10)));
    slots['pest_incidence'] = { value: pct };
    slots['pest_symptoms'] = { value: pct > 0 };
  } else if (
    txt.includes('no pest') ||
    txt.includes('no faw') ||
    txt.includes('no worm') ||
    txt.includes('no damage') ||
    txt.includes('no symptoms') ||
    txt.includes('ಕೀಟ ಇಲ್ಲ') ||
    txt.includes('ಕೀಟ ಕಂಡುಬಂದಿಲ್ಲ') ||
    txt.includes('ಕೀಟಗಳಿಲ್ಲ') ||
    txt.includes('ಯಾವುದೇ ಕೀಟ') ||
    txt.includes('ಹಾನಿ ಇಲ್ಲ')
  ) {
    slots['pest_incidence'] = { value: 0 };
    slots['pest_symptoms'] = { value: false };
  } else if (
    txt.includes('shot hole') ||
    txt.includes('shot-hole') ||
    txt.includes('whorl damage') ||
    txt.includes('saw larvae') ||
    txt.includes('leaves damaged') ||
    txt.includes('ರಂಧ್ರ') ||
    txt.includes('ಹುಳು ಕಂಡಿದೆ')
  ) {
    slots['pest_symptoms'] = { value: true };
  }

  // Previous fertilizer cues
  if (
    txt.includes('no fertilizer') ||
    txt.includes('not applied') ||
    txt.includes('not yet applied') ||
    txt.includes('haven\'t applied') ||
    txt.includes('didn\'t apply') ||
    txt.includes('ಗೊಬ್ಬರ ಹಾಕಿಲ್ಲ') ||
    txt.includes('ಇನ್ನೂ ಹಾಕಿಲ್ಲ')
  ) {
    slots['previous_fertilizer_none'] = { value: true };
  } else if (
    /\bbasal\b.*?\bapplied\b|\bapplied\b.*?\bbasal\b/i.test(txt) ||
    txt.includes('dap applied') ||
    txt.includes('ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಿದ್ದೇನೆ') ||
    txt.includes('ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಲಾಗಿದೆ')
  ) {
    slots['basal_applied'] = { value: true };
  }
  if (
    txt.includes('already applied urea') ||
    txt.includes('urea applied') ||
    txt.includes('first top dress') ||
    txt.includes('1st top dress') ||
    txt.includes('top dressing applied') ||
    txt.includes('top-dressing applied') ||
    txt.includes('ಯೂರಿಯಾ ಹಾಕಿದ್ದೇನೆ')
  ) {
    slots['first_top_dress_applied'] = { value: true };
  }
  if (
    txt.includes('second top dress') ||
    txt.includes('2nd top dress') ||
    txt.includes('ಎರಡನೇ ಮೇಲುಗೊಬ್ಬರ')
  ) {
    slots['second_top_dress_applied'] = { value: true };
  }

  return slots;
}

export class NLUInferenceEngine {
  private session: InferenceSession | null = null;
  private tokenizer: WordPieceTokenizer | null = null;
  private router: UtteranceRouter;
  private calibration: any = null;
  private nluPort: NLUPort;
  private isMock = false;

  private intentLabels: Intent[] = [
    'irrigation_advice', 'pest_management', 'fertilizer_dose',
    'explain_why', 'alternative', 'challenge', 'consequence',
    'greeting_smalltalk', 'market_price', 'provide_info', 'out_of_scope'
  ];

  private slotLabels: string[] = ['O', 'B-crop_stage', 'I-crop_stage', 'B-pest_name', 'I-pest_name', 'B-date_range', 'I-date_range'];

  constructor(nluPort: NLUPort) {
    this.router = new UtteranceRouter();
    this.nluPort = nluPort;
  }

  async initialize(modelPath: string) {
    try {
      const mockVocab = { '[PAD]': 0, '[UNK]': 1, '[CLS]': 101, '[SEP]': 102 };
      this.tokenizer = new WordPieceTokenizer(mockVocab);
      this.calibration = { temperature: 1.5, tau1: 0.75, knn_floor: 0.55 };
      this.session = await InferenceSession.create(modelPath, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
    } catch {
      this.isMock = true;
      console.warn('Real ONNX model not loadable. Falling back to mock/cloud NLU inference.');
    }
  }

  async predict(
    utterance: string,
    options: { expectSowingInfo?: boolean; expectSoilMoisture?: boolean } = {}
  ): Promise<IntentFrame> {
    const localSlots = extractDomainSlotsFromText(
      utterance,
      Boolean(options.expectSowingInfo),
      Boolean(options.expectSoilMoisture)
    );

    // Try Cloud NLU first if available
    try {
      const remoteFrame = await this.nluPort.extractIntent(utterance);
      if (remoteFrame) {
        return {
          ...remoteFrame,
          slots: { ...localSlots, ...(remoteFrame.slots || {}) }
        };
      }
    } catch (e) {
      console.warn('Cloud NLU failed, falling back to local...', e);
    }

    if (this.isMock || !this.session || !this.tokenizer) {
      return this.mockPredict(utterance, options.expectSowingInfo, options.expectSoilMoisture);
    }

    const routed = this.router.route(utterance);
    const { ids, mask } = this.tokenizer.encode(routed.normalized, { maxLen: 64 });
    const feeds = {
      input_ids: new Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      attention_mask: new Tensor('int64', BigInt64Array.from(mask.map(BigInt)), [1, ids.length]),
    };

    const results = await this.session.run(feeds);
    const intentLogits = results['intent_logits'].data as Float32Array;
    const T = this.calibration.temperature;

    const exps = Array.from(intentLogits).map((l) => Math.exp(l / T));
    const sumExp = exps.reduce((a, b) => a + b, 0);
    const probs = exps.map((e) => e / sumExp);

    const maxProb = Math.max(...probs);
    const maxIndex = probs.indexOf(maxProb);
    let intent = this.intentLabels[maxIndex];

    if (maxProb < this.calibration.tau1 || intent === 'out_of_scope') {
      intent = 'unknown';
    }

    const slotLogits = results['slot_logits'].data as Float32Array;
    const seqLen = 64;
    const numSlotLabels = this.slotLabels.length;
    const slots: Record<string, any> = { ...localSlots };

    for (let i = 0; i < seqLen; i++) {
      let maxSlotLogit = -Infinity;
      let bestSlotIdx = 0;
      for (let j = 0; j < numSlotLabels; j++) {
        const val = slotLogits[i * numSlotLabels + j];
        if (val > maxSlotLogit) {
          maxSlotLogit = val;
          bestSlotIdx = j;
        }
      }
      const tag = this.slotLabels[bestSlotIdx];
      if (tag.startsWith('B-')) {
        const slotName = tag.substring(2);
        if (!slots[slotName]) slots[slotName] = { value: 'extracted_value' };
      }
    }

    return {
      raw: utterance,
      normalized: routed.normalized,
      script: routed.script === 'KANNADA_SCRIPT' ? 'KANNADA_SCRIPT' : 'ENGLISH',
      intent,
      intentConfidence: maxProb,
      slots,
      needsClarification: [],
      profileDefaultsUsed: [],
      lang: routed.script === 'KANNADA_SCRIPT' ? 'kn' : 'en'
    };
  }

  private mockPredict(utterance: string, expectSowingInfo = false, expectSoilMoisture = false): IntentFrame {
    const txt = utterance.toLowerCase().trim();
    let intent: Intent = 'unknown';
    const slots = extractDomainSlotsFromText(utterance, expectSowingInfo, expectSoilMoisture);

    const hasGreeting = /^(?:hi|hello|hey|namaskara|namaste|ನಮಸ್ಕಾರ|ಹಲೋ)[!.\s]*$/i.test(txt);
    const hasSoilMoistureGuide =
      ((txt.includes('how') || txt.includes('check') || txt.includes('test') || txt.includes('measure') || txt.includes('ಹೇಗೆ') || txt.includes('ಪರೀಕ್ಷಿ')) &&
        (txt.includes('moisture') || txt.includes('ತೇವಾಂಶ'))) ||
      txt.includes('soil moisture test') ||
      txt.includes('ಮಣ್ಣಿನ ತೇವಾಂಶ ಹೇಗೆ');
    const hasFertilizerMixing =
      (txt.includes('mix') || txt.includes('combine') || txt.includes('together') || txt.includes('ಬೆರೆಸ')) &&
      (txt.includes('dap') || txt.includes('urea') || txt.includes('fertiliz') || txt.includes('ಗೊಬ್ಬರ') || txt.includes('ಡಿಎಪಿ') || txt.includes('ಯೂರಿಯಾ'));
    const hasDomainIrrigation = txt.includes('irrigat') || txt.includes('water') || txt.includes('ನೀರು') || txt.includes('ನೀರಾವರಿ') || txt.includes('bisi') || txt.includes('neeru');
    const hasDomainPest = txt.includes('faw') || txt.includes('pest') || txt.includes('ಹುಳು') || txt.includes('armyworm') || txt.includes('fall army') || txt.includes('ಕೀಟ') || txt.includes('spray');
    const hasDomainFert = txt.includes('urea') || txt.includes('dap') || txt.includes('mop') || txt.includes('fertiliz') || txt.includes('ಗೊಬ್ಬರ') || txt.includes('ಯೂರಿಯಾ') || txt.includes('ರಸಗೊಬ್ಬರ') || txt.includes('dose') || txt.includes('nutrient');
    const hasExplainWhy = txt.includes('why') || txt.includes('ಏಕೆ') || txt.includes('ಯಾಕೆ') || txt.includes('reason') || txt.includes('ಕಾರಣ') || txt.includes('ವಿವರಣೆ') || txt.includes('explain');
    const hasAlternative = txt.includes('alternative') || txt.includes('organic') || txt.includes('ಪರ್ಯಾಯ') || txt.includes('ಸಾವಯವ') || txt.includes('ಬೇರೆ');
    const hasChallenge = txt.includes('are you sure') || txt.includes('ಖಂಡಿತ') || txt.includes('ಖಚಿತ');
    const hasWeatherQuery = (txt.includes('weather') || txt.includes('forecast') || txt.includes('ಹವಾಮಾನ') || txt.includes('ಮಳೆ ಮುನ್ಸೂಚನೆ')) && !txt.includes('what if') && !txt.includes('if it rains') && !txt.includes('ಮಳೆ ಬಂದರೆ');
    const hasConsequence = txt.includes('what if') || txt.includes('if it rains') || txt.includes('rains tomorrow') || txt.includes('if it does not rain') || txt.includes('ಮಳೆ ಬಂದರೆ') || txt.includes('ಮಳೆ ಬರದಿದ್ದರೆ');

    const hasProvidedInfo =
      Boolean(slots['sowing_info']) ||
      Boolean(slots['location']) ||
      Boolean(slots['soil']) ||
      Boolean(slots['soil_moisture']) ||
      slots['pest_incidence'] !== undefined ||
      slots['pest_symptoms'] !== undefined ||
      Boolean(slots['previous_fertilizer_none']) ||
      Boolean(slots['basal_applied']) ||
      Boolean(slots['first_top_dress_applied']) ||
      Boolean(slots['second_top_dress_applied']) ||
      /\b(?:v[1-8]|r[1-6])\b/i.test(txt);

    if (hasGreeting) intent = 'greeting_smalltalk';
    else if (hasSoilMoistureGuide) intent = 'soil_moisture_guide';
    else if (hasFertilizerMixing) intent = 'fertilizer_mixing';
    else if (hasExplainWhy) intent = 'explain_why';
    else if (hasAlternative) intent = 'alternative';
    else if (hasChallenge) intent = 'challenge';
    else if (hasWeatherQuery) intent = 'weather_query';
    else if (hasConsequence) intent = 'consequence';
    else if (hasDomainIrrigation) intent = 'irrigation_advice';
    else if (hasDomainPest) intent = 'pest_management';
    else if (hasDomainFert) intent = 'fertilizer_dose';
    else if (hasProvidedInfo) intent = 'provide_info';

    if (!slots['stage'] && /\b(?:v[1-8]|r[1-6])\b/i.test(txt)) {
      const m = txt.match(/\b(v[1-8]|r[1-6])\b/i);
      if (m) slots['stage'] = { value: m[1].toUpperCase() };
    }

    const hasKannada = /[\u0C80-\u0CFF]/.test(utterance);
    return {
      raw: utterance,
      normalized: utterance,
      script: hasKannada ? 'KANNADA_SCRIPT' : 'ENGLISH',
      intent,
      intentConfidence: intent === 'unknown' ? 0.3 : 0.95,
      slots,
      needsClarification: [],
      profileDefaultsUsed: [],
      lang: hasKannada ? 'kn' : 'en'
    };
  }
}
