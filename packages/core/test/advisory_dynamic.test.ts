import { describe, it, expect } from 'vitest';
import {
  MaizeAdvisorCore,
  detectMaizeGrowthStage,
  parseSowingInput,
  generateDynamicAdvisory,
  generateAllDashboardAdvisories,
  type AppState,
  type WeatherInput
} from '../src/index';

const DRY_HOT_WEATHER: WeatherInput = {
  isAvailable: true,
  source: 'live',
  currentTempC: 36,
  minTempC: 24,
  maxTempC: 37,
  conditionText: 'Sunny',
  humidityPct: 35,
  windKph: 8,
  rainfallReceivedMm: 0,
  forecastRain24hMm: 0,
  forecastRain48to72hMm: 0,
  forecastRain72hMm: 0,
  rainChance24h: 5
};

const HEAVY_RAIN_WEATHER: WeatherInput = {
  isAvailable: true,
  source: 'live',
  currentTempC: 25,
  minTempC: 21,
  maxTempC: 27,
  conditionText: 'Heavy Rain',
  humidityPct: 88,
  windKph: 18,
  rainfallReceivedMm: 18,
  forecastRain24hMm: 28,
  forecastRain48to72hMm: 20,
  forecastRain72hMm: 48,
  rainChance24h: 90
};

const MODERATE_RAIN_WEATHER: WeatherInput = {
  isAvailable: true,
  source: 'live',
  currentTempC: 27,
  minTempC: 21,
  maxTempC: 29,
  conditionText: 'Light Rain',
  humidityPct: 72,
  windKph: 10,
  rainfallReceivedMm: 10,
  forecastRain24hMm: 14,
  forecastRain48to72hMm: 8,
  forecastRain72hMm: 22,
  rainChance24h: 70
};

const LOW_TEMP_WEATHER: WeatherInput = {
  isAvailable: true,
  source: 'live',
  currentTempC: 17,
  minTempC: 12,
  maxTempC: 21,
  conditionText: 'Cool & Clear',
  humidityPct: 60,
  windKph: 7,
  rainfallReceivedMm: 0,
  forecastRain24hMm: 0,
  forecastRain48to72hMm: 0,
  forecastRain72hMm: 0,
  rainChance24h: 10
};

const HIGH_HUMIDITY_WARM_WEATHER: WeatherInput = {
  isAvailable: true,
  source: 'live',
  currentTempC: 29,
  minTempC: 22,
  maxTempC: 30,
  conditionText: 'Humid & Partly Cloudy',
  humidityPct: 84,
  windKph: 9,
  rainfallReceivedMm: 0,
  forecastRain24hMm: 0,
  forecastRain48to72hMm: 0,
  forecastRain72hMm: 0,
  rainChance24h: 15
};

describe('1. Dynamic Maize Growth Stage Detection', () => {
  it.each([
    [5, 'sowing_establishment', 'Sowing / Establishment Stage'],
    [12, 'sowing_establishment', 'Sowing / Establishment Stage'],
    [25, 'vegetative', 'Vegetative Stage'],
    [40, 'vegetative', 'Vegetative Stage'],
    [50, 'flowering', 'Flowering Stage'],
    [60, 'flowering', 'Flowering Stage'],
    [75, 'maturity', 'Maturity Stage'],
    [90, 'maturity', 'Maturity Stage']
  ])('classifies %i DAS as %s', (das, expectedId, expectedLabel) => {
    const res = detectMaizeGrowthStage({ daysAfterSowing: das });
    expect(res).not.toBeNull();
    expect(res?.stageId).toBe(expectedId);
    expect(res?.labelEn).toBe(expectedLabel);
    expect(res?.das).toBe(das);
  });

  it('recalculates stage automatically when calendar date advances', () => {
    const day10 = new Date(2026, 10, 11); // 2026-11-11 (10 DAS from 2026-11-01)
    const day25 = new Date(2026, 10, 26); // 2026-11-26 (25 DAS from 2026-11-01)
    const day50 = new Date(2026, 11, 21); // 2026-12-21 (50 DAS from 2026-11-01)

    const s1 = detectMaizeGrowthStage({ sowingDate: '2026-11-01', referenceDate: day10 });
    const s2 = detectMaizeGrowthStage({ sowingDate: '2026-11-01', referenceDate: day25 });
    const s3 = detectMaizeGrowthStage({ sowingDate: '2026-11-01', referenceDate: day50 });

    expect(s1?.stageId).toBe('sowing_establishment');
    expect(s2?.stageId).toBe('vegetative');
    expect(s3?.stageId).toBe('flowering');
  });

  it('never assumes sowing stage when sowing info is missing', () => {
    const res = detectMaizeGrowthStage({ allowManualStageFallback: false });
    expect(res).toBeNull();
  });

  it('parses English and Kannada sowing inputs accurately', () => {
    const ref = new Date(2026, 11, 9);
    expect(parseSowingInput('My maize was sown 35 days ago', { referenceDate: ref })?.daysAfterSowing).toBe(35);
    expect(parseSowingInput('40 ದಿನಗಳ ಹಿಂದೆ', { referenceDate: ref })?.daysAfterSowing).toBe(40);
    expect(parseSowingInput('2026-11-04', { referenceDate: ref })?.daysAfterSowing).toBe(35);
  });
});

describe('2. Stage & Weather-Aware Irrigation, Pest, and Fertilizer Advisories', () => {
  const testDasValues = [5, 12, 25, 40, 50, 60, 75, 90];

  it('generates distinct stage-specific advisories across all 8 DAS checkpoints', () => {
    const irrRecs = new Set<string>();
    const pestRecs = new Set<string>();
    const fertRecs = new Set<string>();

    for (const das of testDasValues) {
      const irr = generateDynamicAdvisory('irrigation_advice', {
        district: 'Dharwad',
        daysAfterSowing: das,
        soilType: 'Black Soil',
        soilMoisture: 'dry',
        weather: DRY_HOT_WEATHER
      });
      const pest = generateDynamicAdvisory('pest_management', {
        district: 'Dharwad',
        daysAfterSowing: das,
        weather: HIGH_HUMIDITY_WARM_WEATHER
      });
      const fert = generateDynamicAdvisory('fertilizer_dose', {
        district: 'Dharwad',
        daysAfterSowing: das,
        soilType: 'Black Soil',
        soilMoisture: 'adequate',
        previousFertilizer: { basalApplied: true, firstTopDressApplied: false, secondTopDressApplied: false },
        weather: MODERATE_RAIN_WEATHER
      });

      expect(irr.recommendationEn).toBeTruthy();
      expect(irr.recommendationKn).toBeTruthy();
      expect(irr.recommendationEn).not.toContain('Provide 60 mm');
      expect(fert.recommendationEn).not.toContain('65 kg/acre');
      expect(fert.recommendationKn).not.toContain('65 kg/acre');

      irrRecs.add(irr.recommendationEn!);
      pestRecs.add(pest.recommendationEn!);
      fertRecs.add(fert.recommendationEn!);
    }

    expect(irrRecs.size).toBeGreaterThanOrEqual(4);
    expect(pestRecs.size).toBeGreaterThanOrEqual(4);
    expect(fertRecs.size).toBeGreaterThanOrEqual(4);
  });

  it('handles weather scenarios accurately', () => {
    // 1. Flowering + High temp + dry soil -> CRITICAL IRRIGATE
    const floweringStress = generateDynamicAdvisory('irrigation_advice', {
      district: 'Dharwad',
      daysAfterSowing: 55,
      soilType: 'Red Soil',
      soilMoisture: 'dry',
      weather: DRY_HOT_WEATHER
    });
    expect(floweringStress.headline).toBe('IRRIGATE');
    expect(floweringStress.riskLevel).toBe('CRITICAL');

    // 2. Heavy rainfall forecast -> WAIT on irrigation, fertilizer, and spraying even if ETL exceeded
    const heavyIrr = generateDynamicAdvisory('irrigation_advice', {
      district: 'Dharwad',
      daysAfterSowing: 35,
      soilType: 'Black Soil',
      soilMoisture: 'moderate',
      weather: HEAVY_RAIN_WEATHER
    });
    expect(heavyIrr.headline).toBe('WAIT');

    const heavyFert = generateDynamicAdvisory('fertilizer_dose', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      soilType: 'Black Soil',
      soilMoisture: 'adequate',
      previousFertilizer: { basalApplied: true, firstTopDressApplied: false },
      weather: HEAVY_RAIN_WEATHER
    });
    expect(heavyFert.headline).toBe('WAIT');
    expect(heavyFert.recommendationEn?.toLowerCase()).toContain('leaching');

    const heavyPest = generateDynamicAdvisory('pest_management', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      pestObservation: { symptomsObserved: true, incidencePct: 20 },
      weather: HEAVY_RAIN_WEATHER
    });
    expect(heavyPest.headline).toBe('WAIT');
    expect(heavyPest.recommendationEn?.toLowerCase()).toContain('rain');

    // 3. Adequate soil moisture + moderate weather -> WAIT (no unnecessary irrigation)
    const adequateIrr = generateDynamicAdvisory('irrigation_advice', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      soilType: 'Black Soil',
      soilMoisture: 'adequate',
      weather: MODERATE_RAIN_WEATHER
    });
    expect(adequateIrr.headline).toBe('WAIT');

    // 4. High humidity + warm temps raises FAW scouting alert WITHOUT assuming infestation
    const humidPest = generateDynamicAdvisory('pest_management', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      weather: HIGH_HUMIDITY_WARM_WEATHER
    });
    expect(humidPest.headline).toBe('SCOUT');
    expect(humidPest.riskLevel).toBe('HIGH');
    expect(humidPest.recommendationEn?.toLowerCase()).toContain('scout');

    // 5. Low temperature lowers FAW weather risk
    const coolPest = generateDynamicAdvisory('pest_management', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      weather: LOW_TEMP_WEATHER
    });
    expect(coolPest.riskLevel).toBe('LOW');

    // 6. Unavailable weather explicitly states limitation
    const offlineIrr = generateDynamicAdvisory('irrigation_advice', {
      district: 'Dharwad',
      daysAfterSowing: 35,
      soilType: 'Black Soil',
      soilMoisture: 'dry',
      weather: { isAvailable: false, source: 'unavailable' }
    });
    expect(offlineIrr.weatherSummary?.available).toBe(false);
    expect(offlineIrr.weatherSummary?.currentEn.toLowerCase()).toContain('unavailable');
    expect(offlineIrr.limitationsEn?.some(l => l.toLowerCase().includes('unavailable'))).toBe(true);
  });

  it('never auto-sprays at maturity and distinguishes nutrients from product quantities', () => {
    const maturityPest = generateDynamicAdvisory('pest_management', {
      district: 'Dharwad',
      daysAfterSowing: 85,
      pestObservation: { symptomsObserved: true, incidencePct: 25 },
      weather: DRY_HOT_WEATHER
    });
    expect(maturityPest.headline).toBe('WAIT');

    const vegFert = generateDynamicAdvisory('fertilizer_dose', {
      district: 'Dharwad',
      daysAfterSowing: 28,
      soilType: 'Black Soil',
      soilMoisture: 'adequate',
      previousFertilizer: { basalApplied: true, firstTopDressApplied: false },
      weather: HIGH_HUMIDITY_WARM_WEATHER
    });
    expect(vegFert.headline).toBe('APPLY_FERTILIZER');
    expect(vegFert.recommendationEn).toContain('N');
    expect(vegFert.recommendationEn).toContain('Urea');
    expect(vegFert.recommendationEn).not.toContain('65 kg/acre');
  });

  it('asks about prior fertilizer when previous fertilizer status is unknown', () => {
    const unknownFert = generateDynamicAdvisory('fertilizer_dose', {
      district: 'Dharwad',
      daysAfterSowing: 30,
      soilType: 'Black Soil',
      soilMoisture: 'adequate',
      weather: HIGH_HUMIDITY_WARM_WEATHER
    });
    expect(unknownFert.headline).toBe('INFORM');
    expect(unknownFert.needsClarification).toContain('previous_fertilizer');
  });
});

describe('3. Guest Mode, Registered User Mode, and Synchronization', () => {
  it('Guest Mode asks for sowing date/DAS first, remembers it, and recalculates on change', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const guestState: AppState = {
      sessionId: 'guest-s1',
      turnIndex: 0,
      farmerId: 'guest_session',
      isGuest: true,
      requireSowingInfo: true,
      location: 'Dharwad',
      soil: 'Black Soil',
      soilMoisture: 'dry',
      weatherFeatures: {},
      weatherData: DRY_HOT_WEATHER,
      previousAdvisory: null,
      lang: 'en'
    };

    // General greeting should NOT ask for sowing date
    const greetRes = await core.processUtterance('hello', guestState);
    expect(greetRes.needsClarification).toBeUndefined();

    // Weather query should NOT ask for sowing date
    const weatherRes = await core.processUtterance('Dharwad weather', guestState);
    expect(weatherRes.needsClarification).toBeUndefined();
    expect(weatherRes.text).toContain('36°C');

    // First crop-specific question MUST ask for sowing date or DAS
    const ask1 = await core.processUtterance('How much water should I give my maize crop?', guestState);
    expect(ask1.needsClarification).toBe('sowing_info');
    expect(ask1.advisory).toBeNull();
    expect(ask1.text).toContain('When did you sow your maize?');

    // Provide sowing info -> confirms Vegetative Stage (35 DAS) & answers original irrigation question
    const ans1 = await core.processUtterance('My maize was sown 35 days ago.', guestState);
    expect(ans1.text).toContain('Vegetative Stage (35 DAS)');
    expect(ans1.advisory).not.toBeNull();
    expect(ans1.advisory?.intent).toBe('irrigation_advice');
    expect(ans1.advisory?.stageInfo?.das).toBe(35);

    // Follow-up crop question in same guest session MUST NOT ask for sowing date again
    const ask2 = await core.processUtterance('How do I control Fall Armyworm?', guestState);
    expect(ask2.needsClarification).toBeUndefined();
    expect(ask2.advisory?.intent).toBe('pest_management');
    expect(ask2.advisory?.stageInfo?.das).toBe(35);

    // Changing sowing date / DAS updates stage & recalculates advisories
    const changeStage = await core.processUtterance('I sowed 55 days ago', guestState);
    expect(changeStage.extractedSowing?.stageResult?.stageId).toBe('flowering');
    const ask3 = await core.processUtterance('Is irrigation required today?', guestState);
    expect(ask3.advisory?.stageInfo?.stageId).toBe('flowering');
    expect(ask3.advisory?.riskLevel).toBe('CRITICAL');
  });

  it('Registered user retrieves sowing date automatically without re-asking; missing sowing date prompts first', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const today = new Date();
    const twentyEightDaysAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 28);
    const isoDate = `${twentyEightDaysAgo.getFullYear()}-${String(twentyEightDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(twentyEightDaysAgo.getDate()).padStart(2, '0')}`;

    const registeredWithDate: AppState = {
      sessionId: 'reg-1',
      turnIndex: 0,
      farmerId: 'user_123',
      isGuest: false,
      requireSowingInfo: true,
      location: 'Dharwad',
      sowingDate: isoDate,
      soil: 'Black Soil',
      soilMoisture: 'adequate',
      previousFertilizer: { basalApplied: true, firstTopDressApplied: false },
      weatherFeatures: {},
      weatherData: HIGH_HUMIDITY_WARM_WEATHER,
      previousAdvisory: null,
      lang: 'en'
    };

    const fertRes = await core.processUtterance('Should I apply urea today?', registeredWithDate);
    expect(fertRes.needsClarification).toBeUndefined();
    expect(fertRes.advisory?.stageInfo?.stageId).toBe('vegetative');
    expect(fertRes.advisory?.stageInfo?.das).toBe(28);
    expect(fertRes.advisory?.headline).toBe('APPLY_FERTILIZER');

    // Registered user without sowingDate must be asked first
    const registeredNoDate: AppState = {
      ...registeredWithDate,
      sowingDate: ''
    };
    const missingRes = await core.processUtterance('Should I apply urea today?', registeredNoDate);
    expect(missingRes.needsClarification).toBe('sowing_info');
    expect(missingRes.advisory).toBeNull();
  });

  it('Synchronizes dashboard bundle and chat engine identically in Kannada and English', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const bundle = generateAllDashboardAdvisories({
      district: 'Dharwad',
      daysAfterSowing: 52,
      soilType: 'Black Soil',
      soilMoisture: 'dry',
      weather: DRY_HOT_WEATHER
    });

    const stateKn: AppState = {
      sessionId: 'sync-kn',
      turnIndex: 0,
      farmerId: 'user_kn',
      isGuest: false,
      requireSowingInfo: true,
      location: 'Dharwad',
      daysAfterSowing: 52,
      soil: 'Black Soil',
      soilMoisture: 'dry',
      weatherFeatures: {},
      weatherData: DRY_HOT_WEATHER,
      previousAdvisory: null,
      lang: 'kn'
    };

    const chatIrrKn = await core.processUtterance('ಇಂದು ನೀರು ಹಾಕಬೇಕಾ?', stateKn);
    expect(chatIrrKn.advisory?.headline).toBe(bundle.irrigation?.headline);
    expect(chatIrrKn.advisory?.riskLevel).toBe(bundle.irrigation?.riskLevel);
    expect(chatIrrKn.text).toContain('ನೀರಾವರಿ ಸಲಹೆ');
    expect(chatIrrKn.text).toContain('ಶಿಫಾರಸು:');
    expect(chatIrrKn.text).toContain('ಏಕೆ ಈ ಸಲಹೆ?');
    expect(chatIrrKn.text).toContain('ಮುನ್ನೆಚ್ಚರಿಕೆ:');
    expect(chatIrrKn.text).toContain('ಸೂಚಿಸಲಾದ ಮುಂದಿನ ಪ್ರಶ್ನೆಗಳು:');
  });

  it('Handles multi-turn pest scouting, fertilizer history, and rainfall-impact follow-ups', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const state: AppState = {
      sessionId: 'multi-turn-1',
      turnIndex: 0,
      farmerId: 'u_mt',
      isGuest: true,
      requireSowingInfo: true,
      location: 'Dharwad',
      soil: 'Black Soil',
      soilMoisture: 'adequate',
      weatherFeatures: {},
      weatherData: HIGH_HUMIDITY_WARM_WEATHER,
      previousAdvisory: null,
      lang: 'en'
    };

    // Rain impact question in Guest Mode asks sowing info first
    const rainAsk = await core.processUtterance('What should I do if it rains tomorrow?', state);
    expect(rainAsk.needsClarification).toBe('sowing_info');

    // Provide 28 DAS -> answers rainfall impact for Vegetative Stage (28 DAS)
    const rainAns = await core.processUtterance('28 days ago', state);
    expect(rainAns.text).toContain('Vegetative Stage (28 DAS)');
    expect(rainAns.text).toContain('Rainfall Impact Advisory');

    // Pest question -> asks to scout first (SCOUT)
    const pest1 = await core.processUtterance('How do I control Fall Armyworm?', state);
    expect(pest1.advisory?.headline).toBe('SCOUT');

    // Reply with 15% damage -> immediately re-evaluates pest_management & recommends targeted RSK-verified action
    const pest2 = await core.processUtterance('My crop has 15% whorl damage', state);
    expect(pest2.advisory?.intent).toBe('pest_management');
    expect(pest2.advisory?.headline).toBe('APPLY');

    // Fertilizer question with unknown prior history -> asks first (INFORM)
    const fert1 = await core.processUtterance('Should I apply urea today?', state);
    expect(fert1.advisory?.headline).toBe('INFORM');

    // Confirm basal applied -> immediately recommends 1st Urea top-dressing
    const fert2 = await core.processUtterance('Yes, basal fertilizer was applied', state);
    expect(fert2.advisory?.intent).toBe('fertilizer_dose');
    expect(fert2.advisory?.headline).toBe('APPLY_FERTILIZER');
    expect(fert2.advisory?.recommendationEn).toContain('Urea');
  });

  it('Asks soil moisture only in chat for irrigation when unknown, and customizes rain impact by stage (5 DAS vs 100 DAS)', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const chatState: AppState = {
      sessionId: 'moisture-rain-test',
      turnIndex: 0,
      farmerId: 'guest_m',
      isGuest: true,
      requireSowingInfo: true,
      location: 'Dharwad',
      daysAfterSowing: 35,
      soil: 'Black Soil',
      soilMoisture: 'unknown',
      weatherFeatures: {},
      weatherData: DRY_HOT_WEATHER,
      previousAdvisory: null,
      lang: 'en'
    };

    // Irrigation question with unknown soil moisture asks in chat first
    const irrAsk = await core.processUtterance('How much water should I give my maize?', chatState);
    expect(irrAsk.needsClarification).toBe('soil_moisture');
    expect(irrAsk.advisory).toBeNull();

    // Farmer replies with moisture -> immediately gives Vegetative irrigation advice
    const irrAns = await core.processUtterance('Dry / low moisture', chatState);
    expect(irrAns.advisory?.intent).toBe('irrigation_advice');
    expect(irrAns.advisory?.headline).toBe('IRRIGATE');
    expect(chatState.soilMoisture).toBe('dry');

    // Compare rain impact at Stage 1 (5 DAS) vs Stage 4 (100 DAS) in Kannada
    const stage1State: AppState = { ...chatState, daysAfterSowing: 5, lang: 'kn', previousAdvisory: null };
    const stage4State: AppState = { ...chatState, daysAfterSowing: 100, lang: 'kn', previousAdvisory: null };

    const rainStage1 = await core.processUtterance('ನಾಳೆ ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?', stage1State);
    const rainStage4 = await core.processUtterance('ನಾಳೆ ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?', stage4State);

    expect(rainStage1.text).not.toBe(rainStage4.text);
    expect(rainStage1.text).toContain('0–15 ದಿನ');
    expect(rainStage4.text).toContain('100 ದಿನಗಳು');
    expect(rainStage4.text).toContain('ಕೊಯ್ಲು');
  });

  it('Every suggested follow-up chip in English & Kannada produces a direct, non-fallback answer', async () => {
    const core = new MaizeAdvisorCore();
    await core.initialize();

    const enSuggestions = [
      'Should I irrigate today?',
      'How to check soil moisture?',
      'Adequate / moist',
      'Why?',
      'What if it rains?',
      'What if it does not rain?',
      'What fertilizer at this stage?',
      'Should I mix with DAP?',
      'Yes, basal fertilizer was applied',
      'No fertilizer applied yet',
      'Pest control',
      'My crop has 15% whorl damage',
      'No pests seen',
      'Is there an organic alternative?',
      'Dharwad weather'
    ];

    const knSuggestions = [
      'ನೀರು ಹಾಕಬೇಕಾ?',
      'ಮಣ್ಣಿನ ತೇವಾಂಶ ಹೇಗೆ ಪರೀಕ್ಷಿಸುವುದು?',
      'ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ',
      'ಏಕೆ ಈ ಸಲಹೆ?',
      'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?',
      'ಮಳೆ ಬರದಿದ್ದರೆ ಏನು ಮಾಡಬೇಕು?',
      'ಈ ಹಂತದಲ್ಲಿ ಯಾವ ಗೊಬ್ಬರ ಹಾಕಬೇಕು?',
      'ಇದರೊಂದಿಗೆ DAP ಬೆರೆಸಬಹುದೇ?',
      'ಹೌದು, ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಿದ್ದೇನೆ',
      'ಇನ್ನೂ ಗೊಬ್ಬರ ಹಾಕಿಲ್ಲ',
      'ಕೀಟ ನಿಯಂತ್ರಣ',
      'ನನ್ನ ಬೆಳೆಯಲ್ಲಿ 15% ಸುಳಿ ಹಾನಿ ಇದೆ',
      'ಯಾವುದೇ ಕೀಟ ಕಂಡುಬಂದಿಲ್ಲ',
      'ಸಾವಯವ ಪರ್ಯಾಯ ಕ್ರಮ ಯಾವುದು?',
      'ಧಾರವಾಡ ಹವಾಮಾನ'
    ];

    const enState: AppState = {
      sessionId: 'suggestions-en',
      turnIndex: 0,
      farmerId: 'u_en',
      isGuest: false,
      requireSowingInfo: true,
      location: 'Dharwad',
      daysAfterSowing: 35,
      soil: 'Black Soil',
      soilMoisture: 'unknown',
      weatherFeatures: {},
      weatherData: HIGH_HUMIDITY_WARM_WEATHER,
      previousAdvisory: null,
      lang: 'en'
    };

    for (const q of enSuggestions) {
      enState.turnIndex += 1;
      const res = await core.processUtterance(q, enState);
      expect(res.text).toBeTruthy();
      expect(res.text).not.toContain('I can help you with irrigation planning, pest control (like Fall Armyworm), and fertilizer application. Would you like');
    }

    const knState: AppState = {
      ...enState,
      sessionId: 'suggestions-kn',
      turnIndex: 0,
      soilMoisture: 'unknown',
      previousAdvisory: null,
      previousFertilizer: undefined,
      pestObservation: undefined,
      lang: 'kn'
    };

    for (const q of knSuggestions) {
      knState.turnIndex += 1;
      const res = await core.processUtterance(q, knState);
      expect(res.text).toBeTruthy();
      expect(res.text).not.toContain('ಇವುಗಳಲ್ಲಿ ಯಾವುದರ ಬಗ್ಗೆ ತಿಳಿಯಲು ಬಯಸುತ್ತೀರಿ?');
    }
  });
});
