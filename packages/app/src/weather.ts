import type { WeatherInput } from '@advisor/core';

/**
 * WeatherAPI Forecast API service (forecast.json) locked to Dharwad, Karnataka, India.
 * Uses forecastday (day, astro, hour), alerts, and air quality (aqi=yes),
 * with Open-Meteo + localStorage offline fallback.
 */

export interface WeatherHourSlot {
  timeLabel: string;
  tempC: number;
  rainChance: number;
  precipMm: number;
  conditionIcon: string;
}

export interface WeatherForecastDay {
  date: string;
  maxTempC: number;
  minTempC: number;
  avgTempC?: number;
  rainMm: number;
  rainChance: number;
  conditionText: string;
  conditionIcon: string;
  sunrise?: string;
  sunset?: string;
}

export interface WeatherAlert {
  headline: string;
  severity?: string;
  event?: string;
}

export interface WeatherData {
  location: string;
  tempC: number;
  minTempC?: number;
  maxTempC?: number;
  feelsLikeC?: number;
  conditionText: string;
  conditionIcon: string;
  humidity: number;
  windKph: number;
  rainfallReceivedMm?: number;
  forecastRain24hMm?: number;
  forecastRain48to72hMm?: number;
  forecastRain72h: number; // Sum of rainfall (mm) over next 72 hours
  rainChance24h?: number;
  forecastDays: WeatherForecastDay[];
  hourlyForecast?: WeatherHourSlot[];
  sunrise?: string;
  sunset?: string;
  aqiIndex?: number;
  alerts?: WeatherAlert[];
  lastUpdated?: string;
  source?: 'live' | 'cached' | 'offline';
}

const WEATHER_CITY = 'Dharwad';
const WEATHER_QUERY = 'Dharwad';
const DHARWAD_LAT = 15.4589;
const DHARWAD_LON = 75.0078;

const DEFAULT_WEATHER: WeatherData = {
  location: WEATHER_CITY,
  tempC: 28,
  minTempC: 21,
  maxTempC: 30,
  conditionText: 'Unavailable (Offline)',
  conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/116.png',
  humidity: 55,
  windKph: 12,
  rainfallReceivedMm: 0,
  forecastRain24hMm: 0,
  forecastRain48to72hMm: 0,
  forecastRain72h: 0,
  rainChance24h: 0,
  forecastDays: [
    { date: 'Today', maxTempC: 30, minTempC: 21, rainMm: 0, rainChance: 0, conditionText: 'Offline', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/116.png' },
    { date: 'Tomorrow', maxTempC: 31, minTempC: 22, rainMm: 0, rainChance: 0, conditionText: 'Offline', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/113.png' },
    { date: 'Day 3', maxTempC: 29, minTempC: 21, rainMm: 0, rainChance: 0, conditionText: 'Offline', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/119.png' }
  ],
  source: 'offline'
};

/**
 * Converts UI WeatherData into core engine WeatherInput.
 * Marks weather unavailable when source is 'offline' or weatherData is null so the engine
 * never pretends live weather conditions were checked.
 */
export function toCoreWeatherInput(data: WeatherData | null): WeatherInput {
  if (!data || data.source === 'offline') {
    return {
      isAvailable: false,
      source: data?.source === 'offline' ? 'offline' : 'unavailable'
    };
  }

  const todayDay = data.forecastDays?.[0];
  const day2 = data.forecastDays?.[1];
  const day3 = data.forecastDays?.[2];
  const rain24 = data.forecastRain24hMm ?? todayDay?.rainMm ?? 0;
  const rain48to72 = data.forecastRain48to72hMm ?? Math.round((((day2?.rainMm ?? 0) + (day3?.rainMm ?? 0)) * 10)) / 10;

  return {
    isAvailable: true,
    source: data.source || 'live',
    location: data.location,
    currentTempC: data.tempC,
    minTempC: data.minTempC ?? todayDay?.minTempC,
    maxTempC: data.maxTempC ?? todayDay?.maxTempC,
    conditionText: data.conditionText,
    humidityPct: data.humidity,
    windKph: data.windKph,
    rainfallReceivedMm: data.rainfallReceivedMm,
    forecastRain24hMm: rain24,
    forecastRain48to72hMm: rain48to72,
    forecastRain72hMm: data.forecastRain72h,
    rainChance24h: data.rainChance24h ?? todayDay?.rainChance,
    lastUpdated: data.lastUpdated
  };
}

function normalizeIconUrl(iconPath?: string): string {
  if (!iconPath) return 'https://cdn.weatherapi.com/weather/64x64/day/116.png';
  return iconPath.startsWith('http') ? iconPath : `https:${iconPath}`;
}

function formatUpdatedTime(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function extractUpcomingHours(forecastDaysRaw: any[]): WeatherHourSlot[] {
  const nowEpoch = Math.floor(Date.now() / 1000);
  const allHours: any[] = [];
  for (const fd of forecastDaysRaw.slice(0, 2)) {
    if (Array.isArray(fd?.hour)) {
      allHours.push(...fd.hour);
    }
  }

  const upcoming = allHours.filter((h) => Number(h.time_epoch ?? 0) >= nowEpoch - 1800).slice(0, 6);
  const selected = upcoming.length > 0 ? upcoming : allHours.slice(0, 6);

  return selected.map((h) => {
    const timePart = typeof h.time === 'string' && h.time.includes(' ')
      ? h.time.split(' ')[1]
      : '';
    return {
      timeLabel: timePart || '00:00',
      tempC: Math.round(Number(h.temp_c ?? 28)),
      rainChance: Number(h.chance_of_rain ?? 0),
      precipMm: Number(h.precip_mm ?? 0),
      conditionIcon: normalizeIconUrl(h.condition?.icon)
    };
  });
}

function computeNext24hRainFromHours(forecastDaysRaw: any[], fallbackDay0Rain: number): number {
  const nowEpoch = Math.floor(Date.now() / 1000);
  const allHours: any[] = [];
  for (const fd of forecastDaysRaw.slice(0, 2)) {
    if (Array.isArray(fd?.hour)) allHours.push(...fd.hour);
  }
  const next24 = allHours.filter((h) => {
    const ep = Number(h.time_epoch ?? 0);
    return ep >= nowEpoch - 1800 && ep <= nowEpoch + 24 * 3600;
  });
  if (next24.length > 0) {
    const sum = next24.reduce((acc, h) => acc + Number(h.precip_mm ?? 0), 0);
    return Math.round(sum * 10) / 10;
  }
  return Math.round(fallbackDay0Rain * 10) / 10;
}

function computeRainfallReceivedSoFar(forecastDaysRaw: any[], currentPrecipMm: number): number {
  const nowEpoch = Math.floor(Date.now() / 1000);
  const day0Hours = Array.isArray(forecastDaysRaw[0]?.hour) ? forecastDaysRaw[0].hour : [];
  const pastHours = day0Hours.filter((h: any) => Number(h.time_epoch ?? 0) <= nowEpoch);
  if (pastHours.length > 0) {
    const sum = pastHours.reduce((acc: number, h: any) => acc + Number(h.precip_mm ?? 0), 0);
    return Math.round(Math.max(sum, currentPrecipMm) * 10) / 10;
  }
  return Math.round(currentPrecipMm * 10) / 10;
}

async function fetchFromWeatherAPIForecast(): Promise<WeatherData | null> {
  const apiKey = (import.meta.env.VITE_WEATHER_API_KEY || '570b2af92138423bba2152042261510').trim();
  if (!apiKey) return null;

  const url =
    `https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(apiKey)}` +
    `&q=${encodeURIComponent(WEATHER_QUERY)}&days=3&aqi=no&alerts=yes`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  const rawDays: any[] = data?.forecast?.forecastday || [];

  const forecastDays: WeatherForecastDay[] = rawDays.map((fd: any, i: number) => ({
    date: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fd.date,
    maxTempC: Math.round(Number(fd.day?.maxtemp_c ?? 30)),
    minTempC: Math.round(Number(fd.day?.mintemp_c ?? 20)),
    avgTempC: fd.day?.avgtemp_c !== undefined ? Math.round(Number(fd.day.avgtemp_c)) : undefined,
    rainMm: Math.round(Number(fd.day?.totalprecip_mm ?? 0) * 10) / 10,
    rainChance: Number(fd.day?.daily_chance_of_rain ?? 0),
    conditionText: fd.day?.condition?.text || 'Clear',
    conditionIcon: normalizeIconUrl(fd.day?.condition?.icon),
    sunrise: fd.astro?.sunrise,
    sunset: fd.astro?.sunset
  }));

  const totalRain72h = forecastDays.reduce((sum, d) => sum + d.rainMm, 0);
  const rain24h = computeNext24hRainFromHours(rawDays, forecastDays[0]?.rainMm ?? 0);
  const rain48to72h = Math.round(Math.max(0, totalRain72h - rain24h) * 10) / 10;
  const currentPrecip = Number(data.current?.precip_mm ?? 0);
  const rainfallReceived = computeRainfallReceivedSoFar(rawDays, currentPrecip);

  const hourlyForecast = extractUpcomingHours(rawDays);
  const rawAlerts: any[] = data?.alerts?.alert || [];
  const alerts: WeatherAlert[] = rawAlerts.map((a) => ({
    headline: a.headline || a.event || 'Weather Alert',
    severity: a.severity,
    event: a.event
  }));

  return {
    location: WEATHER_CITY,
    tempC: Math.round(Number(data.current?.temp_c ?? 28)),
    minTempC: forecastDays[0]?.minTempC,
    maxTempC: forecastDays[0]?.maxTempC,
    feelsLikeC: data.current?.feelslike_c !== undefined ? Math.round(Number(data.current.feelslike_c)) : undefined,
    conditionText: data.current?.condition?.text || 'Clear',
    conditionIcon: normalizeIconUrl(data.current?.condition?.icon),
    humidity: Math.round(Number(data.current?.humidity ?? 55)),
    windKph: Math.round(Number(data.current?.wind_kph ?? 10)),
    rainfallReceivedMm: rainfallReceived,
    forecastRain24hMm: rain24h,
    forecastRain48to72hMm: rain48to72h,
    forecastRain72h: Math.round(totalRain72h * 10) / 10,
    rainChance24h: forecastDays[0]?.rainChance ?? 0,
    forecastDays,
    hourlyForecast,
    sunrise: rawDays[0]?.astro?.sunrise,
    sunset: rawDays[0]?.astro?.sunset,
    aqiIndex: data.current?.air_quality?.['us-epa-index'],
    alerts,
    lastUpdated: formatUpdatedTime(),
    source: 'live'
  };
}

function mapWmoCode(code: number, isDay = true): { text: string; icon: string } {
  const tod = isDay ? 'day' : 'night';
  if (code === 0) return { text: isDay ? 'Sunny' : 'Clear', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/113.png` };
  if (code === 1 || code === 2) return { text: 'Partly Cloudy', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/116.png` };
  if (code === 3) return { text: 'Cloudy', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/119.png` };
  if (code === 45 || code === 48) return { text: 'Fog', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/248.png` };
  if (code >= 51 && code <= 57) return { text: 'Light Drizzle', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/266.png` };
  if (code === 61 || code === 80) return { text: 'Light Rain', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/296.png` };
  if (code === 63 || code === 81) return { text: 'Moderate Rain', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/302.png` };
  if (code === 65 || code === 66 || code === 67 || code === 82) return { text: 'Heavy Rain', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/308.png` };
  if (code >= 95) return { text: 'Thundery Outbreaks Possible', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/200.png` };
  return { text: 'Partly Cloudy', icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/116.png` };
}

async function fetchFromOpenMeteoFallback(): Promise<WeatherData | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${DHARWAD_LAT}&longitude=${DHARWAD_LON}` +
    `&current=temperature_2m,relative_humidity_2m,is_day,precipitation,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
    `&timezone=Asia%2FKolkata&past_days=1&forecast_days=3`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  if (!data?.current || !data?.daily?.time) return null;

  const currentMapped = mapWmoCode(Number(data.current.weather_code ?? 2), data.current.is_day !== 0);
  const times: string[] = data.daily.time || [];
  // With past_days=1, index 0 is yesterday, index 1..3 are today..day+2
  const offset = times.length >= 4 ? 1 : 0;
  const yesterdayRain = offset === 1 ? Number(data.daily.precipitation_sum?.[0] ?? 0) : 0;

  const forecastDays: WeatherForecastDay[] = times.slice(offset, offset + 3).map((dateStr: string, i: number) => {
    const idx = offset + i;
    const mapped = mapWmoCode(Number(data.daily.weather_code?.[idx] ?? 2), true);
    return {
      date: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dateStr,
      maxTempC: Math.round(Number(data.daily.temperature_2m_max?.[idx] ?? 30)),
      minTempC: Math.round(Number(data.daily.temperature_2m_min?.[idx] ?? 20)),
      rainMm: Math.round(Number(data.daily.precipitation_sum?.[idx] ?? 0) * 10) / 10,
      rainChance: Math.round(Number(data.daily.precipitation_probability_max?.[idx] ?? 0)),
      conditionText: mapped.text,
      conditionIcon: mapped.icon
    };
  });

  const totalRain72h = forecastDays.reduce((sum, d) => sum + d.rainMm, 0);
  const rain24h = forecastDays[0]?.rainMm ?? 0;
  const rain48to72h = Math.round(((forecastDays[1]?.rainMm ?? 0) + (forecastDays[2]?.rainMm ?? 0)) * 10) / 10;
  const rainfallReceived = Math.round((yesterdayRain + Number(data.current.precipitation ?? 0)) * 10) / 10;

  return {
    location: WEATHER_CITY,
    tempC: Math.round(Number(data.current.temperature_2m ?? 28)),
    minTempC: forecastDays[0]?.minTempC,
    maxTempC: forecastDays[0]?.maxTempC,
    conditionText: currentMapped.text,
    conditionIcon: currentMapped.icon,
    humidity: Math.round(Number(data.current.relative_humidity_2m ?? 55)),
    windKph: Math.round(Number(data.current.wind_speed_10m ?? 10)),
    rainfallReceivedMm: rainfallReceived,
    forecastRain24hMm: rain24h,
    forecastRain48to72hMm: rain48to72h,
    forecastRain72h: Math.round(totalRain72h * 10) / 10,
    rainChance24h: forecastDays[0]?.rainChance ?? 0,
    forecastDays,
    lastUpdated: formatUpdatedTime(),
    source: 'live'
  };
}

export async function fetchLiveWeather(_location = WEATHER_CITY): Promise<WeatherData> {
  const cacheKey = 'weather_forecast_dharwad_v1';

  try {
    const primary = await fetchFromWeatherAPIForecast();
    if (primary) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ data: primary, savedAt: Date.now() }));
      } catch {}
      return primary;
    }
  } catch (err) {
    console.warn('WeatherAPI Forecast fetch failed, trying Open-Meteo fallback:', err);
  }

  try {
    const secondary = await fetchFromOpenMeteoFallback();
    if (secondary) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ data: secondary, savedAt: Date.now() }));
      } catch {}
      return secondary;
    }
  } catch (err) {
    console.warn('Open-Meteo fallback failed, using cached Dharwad weather:', err);
  }

  try {
    const cachedRaw = localStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed?.data) {
        return { ...parsed.data, location: WEATHER_CITY, source: 'cached' };
      }
    }
  } catch {}

  return DEFAULT_WEATHER;
}
