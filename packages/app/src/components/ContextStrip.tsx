import React from 'react';
import { detectMaizeGrowthStage } from '@advisor/core';
import { localizeLocation, localizeStage, type Lang } from '../translations';

export function ContextStrip({ profile, lang }: { profile: any; lang: Lang }) {
  const crop = lang === 'kn' ? '🌽 ಮೆಕ್ಕೆಜೋಳ' : '🌽 Maize';

  const detected = detectMaizeGrowthStage({
    sowingDate: profile.sowingDate,
    daysAfterSowing: profile.daysAfterSowing,
    dasRecordedDate: profile.dasRecordedDate,
    stageOverride: profile.stage,
    allowManualStageFallback: !profile.isGuest && !profile.requireSowingInfo
  });

  const stageText = detected
    ? (lang === 'kn'
      ? `${detected.labelKn}${detected.das !== null ? ` (${detected.das} ದಿನ)` : ''}`
      : `${detected.labelEn}${detected.das !== null ? ` (${detected.das} DAS)` : ''}`)
    : localizeStage('', lang);

  const location = profile.location ? `📍 ${localizeLocation(profile.location, lang)}` : '';

  const weatherChip = profile.weatherData?.isAvailable
    ? (lang === 'kn'
      ? `🌤️ ${profile.weatherData.currentTempC ?? '--'}°C • 🌧️ ${profile.weatherData.forecastRain72hMm ?? 0} ಮಿ.ಮೀ/72ಗಂ`
      : `🌤️ ${profile.weatherData.currentTempC ?? '--'}°C • 🌧️ ${profile.weatherData.forecastRain72hMm ?? 0} mm/72h`)
    : (lang === 'kn' ? '🌤️ ಹವಾಮಾನ ಅಲಭ್ಯ' : '🌤️ Weather unavailable');

  const items = [crop, `🌱 ${stageText}`, location, weatherChip].filter(Boolean);

  return (
    <div className="context-strip" lang={lang} data-lang={lang}>
      {items.map((t, idx) => <span key={idx}>{t}</span>)}
    </div>
  );
}
