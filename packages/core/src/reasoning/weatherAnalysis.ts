import type { CropStageResult, WeatherAnalysis, WeatherInput } from '../contracts/types';
import { calculateHargreavesET0 } from './features';

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Analyzes current and forecast weather conditions for maize agronomy.
 * Never fabricates live weather metrics when API weather data is unavailable.
 */
export function analyzeWeather(
  weather?: WeatherInput | null,
  stage?: CropStageResult | null
): WeatherAnalysis {
  const source = weather?.source || (weather?.isAvailable ? 'live' : 'unavailable');
  const hasMeasurements = Boolean(
    weather &&
    weather.isAvailable !== false &&
    source !== 'unavailable' &&
    source !== 'offline' &&
    (weather.currentTempC !== undefined ||
      weather.forecastRain72hMm !== undefined ||
      weather.forecastRain24hMm !== undefined)
  );

  if (!hasMeasurements || !weather) {
    return {
      isAvailable: false,
      isLive: false,
      source: source === 'offline' ? 'offline' : 'unavailable',
      currentTempC: null,
      minTempC: null,
      maxTempC: null,
      conditionText: null,
      humidityPct: null,
      windKph: null,
      rainfallReceivedMm: null,
      forecastRain24hMm: null,
      forecastRain48to72hMm: null,
      forecastRain72hMm: null,
      rainChance24h: null,
      et0MmDay: null,
      heatStress: false,
      moderateHeat: false,
      lowTemp: false,
      highHumidity: false,
      highWind: false,
      heavyRain24h: false,
      significantRain24h: false,
      heavyRain72h: false,
      significantRain72h: false,
      waterloggingRisk: false,
      sprayingSuitable: true, // Unknown — precautions will advise checking local rain & wind
      leachingRisk: false,
      fawWeatherRisk: 'UNKNOWN',
      currentSummaryEn: 'Live weather data unavailable (recommendation based on available farm information).',
      currentSummaryKn: 'ನೇರ ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ (ಲಭ್ಯವಿರುವ ಜಮೀನಿನ ಮಾಹಿತಿಯನ್ನು ಆಧರಿಸಿ ಸಲಹೆ ನೀಡಲಾಗಿದೆ).',
      forecastSummaryEn: 'Rainfall forecast unavailable.',
      forecastSummaryKn: 'ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ.'
    };
  }

  const currentTempC = weather.currentTempC !== undefined ? round1(weather.currentTempC) : null;
  const maxTempC = weather.maxTempC !== undefined ? round1(weather.maxTempC) : currentTempC;
  const minTempC = weather.minTempC !== undefined ? round1(weather.minTempC) : null;
  const conditionText = weather.conditionText || null;
  const humidityPct = weather.humidityPct !== undefined ? Math.round(weather.humidityPct) : null;
  const windKph = weather.windKph !== undefined ? round1(weather.windKph) : null;
  const rainfallReceivedMm = weather.rainfallReceivedMm !== undefined ? round1(weather.rainfallReceivedMm) : null;

  const forecastRain24hMm = weather.forecastRain24hMm !== undefined ? round1(weather.forecastRain24hMm) : null;
  const forecastRain72hMm = weather.forecastRain72hMm !== undefined
    ? round1(weather.forecastRain72hMm)
    : (forecastRain24hMm !== null ? forecastRain24hMm : null);
  const forecastRain48to72hMm = weather.forecastRain48to72hMm !== undefined
    ? round1(weather.forecastRain48to72hMm)
    : (forecastRain72hMm !== null && forecastRain24hMm !== null
      ? round1(Math.max(0, forecastRain72hMm - forecastRain24hMm))
      : null);
  const rainChance24h = weather.rainChance24h !== undefined ? Math.round(weather.rainChance24h) : null;

  // Hargreaves ET0 when Tmax & Tmin are available (Dharwad Ra ≈ 15.0 MJ/m2/day)
  let et0MmDay: number | null = null;
  if (maxTempC !== null && minTempC !== null && maxTempC >= minTempC) {
    et0MmDay = round1(calculateHargreavesET0(maxTempC, minTempC, 15.0));
  } else if (currentTempC !== null) {
    et0MmDay = round1(calculateHargreavesET0(currentTempC + 4, currentTempC - 5, 15.0));
  }

  const refTempHigh = maxTempC ?? currentTempC ?? 28;
  const refTempLow = minTempC ?? currentTempC ?? 20;

  const heatStress = (currentTempC !== null && currentTempC >= 35) || refTempHigh >= 35;
  const moderateHeat = !heatStress && ((currentTempC !== null && currentTempC >= 32) || refTempHigh >= 32);
  const lowTemp = (currentTempC !== null && currentTempC <= 18) || refTempLow <= 14;
  const highHumidity = humidityPct !== null && humidityPct >= 75;
  const highWind = windKph !== null && windKph >= 15;

  const rain24 = forecastRain24hMm ?? 0;
  const rain72 = forecastRain72hMm ?? rain24;
  const rainRec = rainfallReceivedMm ?? 0;

  const heavyRain24h = rain24 >= 20;
  const significantRain24h = rain24 >= 10;
  const heavyRain72h = rain72 >= 25;
  const significantRain72h = rain72 >= 15;
  const waterloggingRisk = rainRec >= 30 || rain24 >= 25 || rain72 >= 40;
  const leachingRisk = rain24 >= 15 || rain72 >= 25 || waterloggingRisk;
  const sprayingSuitable = !(rain24 >= 5 || (rainChance24h !== null && rainChance24h >= 60) || highWind || heatStress);

  // FAW weather risk per faw_risk_v1 rulepack:
  // Warm temps (25-32°C) + low rain favor FAW egg laying/larval survival; high humidity (>70%) +1 risk level;
  // heavy rainfall washes neonates and lowers surface activity.
  let fawWeatherRisk: 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN' = 'MODERATE';
  if (stage?.stageId === 'maturity') {
    fawWeatherRisk = 'LOW';
  } else if (heavyRain24h || lowTemp) {
    fawWeatherRisk = 'LOW';
  } else {
    const warmWindow = refTempHigh >= 25 && refTempHigh <= 34;
    const dryToday = rain24 < 5 && rainRec < 10;
    if (warmWindow && dryToday && (humidityPct === null || humidityPct >= 65)) {
      fawWeatherRisk = humidityPct !== null && humidityPct >= 75 ? 'HIGH' : 'MODERATE';
    } else if (warmWindow && highHumidity) {
      fawWeatherRisk = 'HIGH';
    } else {
      fawWeatherRisk = 'MODERATE';
    }
  }

  // Construct concise, accurate weather summaries using ONLY available API values
  const enParts: string[] = [];
  const knParts: string[] = [];

  if (currentTempC !== null) {
    enParts.push(`${currentTempC}°C`);
    knParts.push(`${currentTempC}°C`);
  }
  if (minTempC !== null && maxTempC !== null) {
    enParts.push(`(Min ${minTempC}°C / Max ${maxTempC}°C)`);
    knParts.push(`(ಕನಿಷ್ಠ ${minTempC}°C / ಗರಿಷ್ಠ ${maxTempC}°C)`);
  }
  if (conditionText) {
    enParts.push(conditionText);
    knParts.push(conditionText);
  }
  if (humidityPct !== null) {
    enParts.push(`Humidity ${humidityPct}%`);
    knParts.push(`ತೇವಾಂಶ ${humidityPct}%`);
  }
  if (windKph !== null) {
    enParts.push(`Wind ${windKph} km/h`);
    knParts.push(`ಗಾಳಿ ${windKph} km/h`);
  }
  if (rainfallReceivedMm !== null) {
    enParts.push(`Recent rain ${rainfallReceivedMm} mm`);
    knParts.push(`ಇತ್ತೀಚಿನ ಮಳೆ ${rainfallReceivedMm} ಮಿ.ಮೀ`);
  }

  const forecastEnParts: string[] = [];
  const forecastKnParts: string[] = [];
  if (forecastRain24hMm !== null) {
    const chanceSuffix = rainChance24h !== null ? ` (${rainChance24h}% chance)` : '';
    const chanceSuffixKn = rainChance24h !== null ? ` (${rainChance24h}% ಸಾಧ್ಯತೆ)` : '';
    forecastEnParts.push(`Next 24h: ${forecastRain24hMm} mm${chanceSuffix}`);
    forecastKnParts.push(`ಮುಂದಿನ 24 ಗಂಟೆ: ${forecastRain24hMm} ಮಿ.ಮೀ${chanceSuffixKn}`);
  }
  if (forecastRain48to72hMm !== null) {
    forecastEnParts.push(`48–72h: ${forecastRain48to72hMm} mm`);
    forecastKnParts.push(`48–72 ಗಂಟೆ: ${forecastRain48to72hMm} ಮಿ.ಮೀ`);
  }
  if (forecastRain72hMm !== null) {
    forecastEnParts.push(`72h total: ${forecastRain72hMm} mm`);
    forecastKnParts.push(`ಒಟ್ಟು 72 ಗಂಟೆ: ${forecastRain72hMm} ಮಿ.ಮೀ`);
  }

  const cacheTagEn = source === 'cached' ? ' [Cached]' : '';
  const cacheTagKn = source === 'cached' ? ' [ಸಂಗ್ರಹಿಸಿದ ಮಾಹಿತಿ]' : '';

  return {
    isAvailable: true,
    isLive: source === 'live',
    source,
    currentTempC,
    minTempC,
    maxTempC,
    conditionText,
    humidityPct,
    windKph,
    rainfallReceivedMm,
    forecastRain24hMm,
    forecastRain48to72hMm,
    forecastRain72hMm,
    rainChance24h,
    et0MmDay,
    heatStress,
    moderateHeat,
    lowTemp,
    highHumidity,
    highWind,
    heavyRain24h,
    significantRain24h,
    heavyRain72h,
    significantRain72h,
    waterloggingRisk,
    sprayingSuitable,
    leachingRisk,
    fawWeatherRisk,
    currentSummaryEn: (enParts.join(', ') || 'Weather data active') + cacheTagEn,
    currentSummaryKn: (knParts.join(', ') || 'ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿದೆ') + cacheTagKn,
    forecastSummaryEn: forecastEnParts.join(' | ') || 'Forecast data unavailable',
    forecastSummaryKn: forecastKnParts.join(' | ') || 'ಮಳೆ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿಲ್ಲ'
  };
}
