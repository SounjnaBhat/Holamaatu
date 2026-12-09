import React, { useState, useEffect } from 'react';
import {
  generateAllDashboardAdvisories,
  type Advisory
} from '@advisor/core';
import {
  translations,
  type Lang,
  localizeLocation,
  localizeSoil,
  localizeWeatherCondition
} from '../translations';
import type { UserProfileData } from './LoginPage';
import { toCoreWeatherInput, type WeatherData } from '../weather';

interface HomePageProps {
  user: UserProfileData;
  lang: Lang;
  onNavigate: (tab: 'home' | 'chat' | 'profile' | 'login') => void;
  onAskTopic: (query: string) => void;
  onUpdateStage?: (stage: string) => void;
  onUpdateSowingDate?: (date: string) => void;
  onUpdateDAS?: (das: number) => void;
  weatherData: WeatherData | null;
  onRefreshWeather?: () => void;
  isRefreshingWeather?: boolean;
}

const CROP_STAGES = [
  { id: 'sowing_establishment', en: 'Sowing', kn: 'ಬಿತ್ತನೆ', rangeEn: '0–15d', rangeKn: '0–15 ದಿನ' },
  { id: 'vegetative', en: 'Vegetative', kn: 'ಬೆಳವಣಿಗೆ', rangeEn: '16–45d', rangeKn: '16–45 ದಿನ' },
  { id: 'flowering', en: 'Flowering', kn: 'ಹೂವು / ತೆನೆ', rangeEn: '46–65d', rangeKn: '46–65 ದಿನ' },
  { id: 'maturity', en: 'Maturity', kn: 'ಪಕ್ವತೆ / ಕೊಯ್ಲು', rangeEn: '66–90+d', rangeKn: '66–90+ ದಿನ' }
] as const;

function headlineBadgeStyle(headline: string): { bg: string; color: string } {
  switch (headline) {
    case 'IRRIGATE':
    case 'APPLY':
    case 'APPLY_FERTILIZER':
      return { bg: '#dcfce7', color: '#166534' };
    case 'SCOUT':
    case 'INFORM':
      return { bg: '#fef3c7', color: '#92400e' };
    default:
      return { bg: '#e0f2fe', color: '#075985' };
  }
}

export function HomePage({
  user,
  lang,
  onNavigate,
  onAskTopic,
  onUpdateSowingDate,
  onUpdateDAS,
  weatherData,
  onRefreshWeather,
  isRefreshingWeather
}: HomePageProps) {
  const t = translations[lang];
  const isGuest = Boolean(user.isGuest || !user.isLoggedIn);
  const hasDisplayName = Boolean(user.name && user.name.trim().length > 0);
  const rain72h = weatherData?.forecastRain72h ?? 0;

  const coreWeather = toCoreWeatherInput(weatherData);
  const bundle = generateAllDashboardAdvisories({
    district: user.location || 'Dharwad',
    crop: 'maize',
    sowingDate: user.sowingDate || undefined,
    daysAfterSowing: user.daysAfterSowing,
    dasRecordedDate: user.dasRecordedDate,
    stage: user.stage || undefined,
    allowManualStageFallback: !isGuest && !user.sowingDate && user.daysAfterSowing === undefined && Boolean(user.stage),
    soilType: user.soil,
    soilMoisture: user.soilMoisture || 'unknown',
    previousFertilizer: user.previousFertilizer,
    weather: coreWeather
  });

  const detectedStage = bundle.stage;
  const activeStageIdx = detectedStage
    ? CROP_STAGES.findIndex((s) => s.id === detectedStage.stageId)
    : -1;
  const timelineFillPercent = activeStageIdx >= 0 ? (activeStageIdx / (CROP_STAGES.length - 1)) * 100 : 0;

  const [dasDraft, setDasDraft] = useState<string>(
    detectedStage?.das !== null && detectedStage?.das !== undefined ? String(detectedStage.das) : ''
  );

  useEffect(() => {
    setDasDraft(
      detectedStage?.das !== null && detectedStage?.das !== undefined ? String(detectedStage.das) : ''
    );
  }, [detectedStage?.das, user.sowingDate]);

  const handleDasSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(dasDraft, 10);
    if (!Number.isNaN(num) && num >= 0 && num <= 150 && onUpdateDAS) {
      onUpdateDAS(num);
    }
  };

  const stagePillText = detectedStage
    ? (lang === 'kn'
      ? `${detectedStage.labelKn}${detectedStage.das !== null ? ` (${detectedStage.das} ದಿನ)` : ''}`
      : `${detectedStage.labelEn}${detectedStage.das !== null ? ` (${detectedStage.das} DAS)` : ''}`)
    : (lang === 'kn' ? 'ಬಿತ್ತನೆ ದಿನಾಂಕ ನೀಡಿ' : 'Set Sowing Date / DAS');

  const quickActions = [
    {
      id: 'irrigation',
      title: t.homeActionIrrigation,
      desc: t.homeActionIrrigationDesc,
      icon: 'ti-droplet-filled',
      iconColor: '#0284c7',
      accentClass: 'accent-blue',
      query: lang === 'kn' ? 'ನನ್ನ ಮೆಕ್ಕೆಜೋಳಕ್ಕೆ ಎಷ್ಟು ನೀರು ಹಾಕಬೇಕು?' : 'How much water should I give my maize crop?',
      advisory: bundle.irrigation
    },
    {
      id: 'pest',
      title: t.homeActionPest,
      desc: t.homeActionPestDesc,
      icon: 'ti-bug-filled',
      iconColor: '#dc2626',
      accentClass: 'accent-red',
      query: lang === 'kn' ? 'ಲದ್ದಿ ಹುಳು ಕೀಟ ನಿಯಂತ್ರಣ ಹೇಗೆ?' : 'How do I control Fall Armyworm?',
      advisory: bundle.pest
    },
    {
      id: 'fertilizer',
      title: t.homeActionFertilizer,
      desc: t.homeActionFertilizerDesc,
      icon: 'ti-flask-2-filled',
      iconColor: '#7c3aed',
      accentClass: 'accent-purple',
      query: lang === 'kn' ? 'ಈಗ ಯೂರಿಯಾ ಗೊಬ್ಬರ ಹಾಕಬಹುದೇ?' : 'Should I apply urea today?',
      advisory: bundle.fertilizer
    },
    {
      id: 'weather',
      title: t.homeActionWeather,
      desc: t.homeActionWeatherDesc,
      icon: 'ti-cloud-rain',
      iconColor: '#059669',
      accentClass: 'accent-emerald',
      query: lang === 'kn' ? 'ನಾಳೆ ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?' : 'What should I do if it rains tomorrow?',
      advisory: null as Advisory | null
    }
  ];

  const greetingHeading = hasDisplayName
    ? `${t.homeGreeting}, ${user.name}!`
    : (isGuest ? `${t.homeGreeting}! 🌱` : `${t.homeGreeting}, ${lang === 'kn' ? 'ರೈತರೇ' : 'Farmer'}!`);

  return (
    <div className="home-container">
      {/* ── Compact AgriTech Welcome Hero ── */}
      <div className="home-banner-card">
        <div className="home-banner-content">
          <div className="home-badge-row">
            <span className="home-hero-pill">
              <i className="ti ti-map-pin" /> {localizeLocation(user.location || 'Dharwad', lang)}
            </span>
            <span className="home-hero-pill">
              🌽 {stagePillText}
            </span>
            {isGuest && (
              <span className="home-hero-pill guest-pill">
                <i className="ti ti-user-circle" /> {lang === 'kn' ? 'ಅತಿಥಿ ಮೋಡ್' : 'Guest Mode'}
              </span>
            )}
          </div>

          <h2 className="home-welcome-title">{greetingHeading}</h2>
          <p className="home-welcome-sub">{t.homeSubtitle}</p>
        </div>

        {/* Primary Advisor CTA */}
        <div className="home-ask-cta" onClick={() => onNavigate('chat')} role="button" tabIndex={0}>
          <div className="home-ask-cta-left">
            <div className="home-cta-icon-circle">
              <i className="ti ti-microphone" />
            </div>
            <div>
              <div className="home-cta-title">{t.homeAskCta}</div>
              <div className="home-cta-sub">{t.homeAskCtaSub}</div>
            </div>
          </div>
          <div className="home-cta-btn">
            <span>{lang === 'kn' ? 'ಕೇಳಿ' : 'Ask'}</span>
            <i className="ti ti-arrow-right" />
          </div>
        </div>
      </div>

      {/* ── Weather & Crop Status Grid ── */}
      <div className="home-summary-grid">
        {/* Live Dharwad Weather Card */}
        <div className="home-summary-card weather-card">
          <div className="home-card-header">
            <h4>
              <i className="ti ti-cloud-storm" style={{ color: '#0284c7' }} />
              {localizeLocation('Dharwad', lang)} {lang === 'kn' ? 'ಹವಾಮಾನ' : 'Weather'}
            </h4>
            <div className="weather-header-actions">
              {onRefreshWeather && (
                <button
                  type="button"
                  onClick={onRefreshWeather}
                  className="weather-refresh-btn"
                  disabled={isRefreshingWeather}
                  title={lang === 'kn' ? 'ಹವಾಮಾನ ನವೀಕರಿಸಿ' : 'Refresh live weather'}
                >
                  <i className={`ti ti-refresh ${isRefreshingWeather ? 'spin-icon' : ''}`} />
                </button>
              )}
              <span className={`home-status-badge ${rain72h > 5 ? 'rainy' : 'sunny'}`}>
                {weatherData?.source === 'offline'
                  ? (lang === 'kn' ? 'ಆಫ್‌ಲೈನ್' : 'Offline')
                  : (rain72h > 5 ? t.weatherRainAlert : t.weatherDryConditions)}
              </span>
            </div>
          </div>

          {weatherData ? (
            <div className="home-weather-body">
              <div className="weather-primary-row">
                <div className="weather-temp-section">
                  <img
                    src={weatherData.conditionIcon}
                    alt={weatherData.conditionText}
                    className="weather-condition-img"
                  />
                  <div>
                    <div className="weather-current-temp">
                      {weatherData.source === 'offline' ? '--°C' : `${weatherData.tempC}°C`}
                    </div>
                    <div className="weather-condition-desc">
                      {weatherData.source === 'offline'
                        ? (lang === 'kn' ? 'ನೇರ ಹವಾಮಾನ ಅಲಭ್ಯ' : 'Live weather unavailable')
                        : localizeWeatherCondition(weatherData.conditionText, lang)}
                    </div>
                    {weatherData.lastUpdated && weatherData.source !== 'offline' && (
                      <div className="weather-updated-meta">
                        {weatherData.source === 'live'
                          ? (lang === 'kn' ? `ನೇರ • ${weatherData.lastUpdated}` : `Live • ${weatherData.lastUpdated}`)
                          : (lang === 'kn' ? 'ಸಂಗ್ರಹಿಸಿದ ಮಾಹಿತಿ' : 'Cached')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="weather-stats-column">
                  <div className="weather-stat-item">
                    <i className="ti ti-droplet" />
                    <span>{weatherData.source === 'offline' ? '--' : `${weatherData.humidity}%`} {t.humidityLabel}</span>
                  </div>
                  <div className="weather-stat-item">
                    <i className="ti ti-wind" />
                    <span>{weatherData.source === 'offline' ? '--' : `${weatherData.windKph} km/h`} {t.windLabel}</span>
                  </div>
                  <div className="weather-stat-item rain-metric">
                    <i className="ti ti-cloud-rain" />
                    <strong>{weatherData.source === 'offline' ? '--' : `${rain72h} mm / 72h`}</strong>
                  </div>
                </div>
              </div>

              {/* 3-Day Forecast */}
              <div className="forecast-mini-grid">
                {weatherData.forecastDays.map((fd, i) => (
                  <div key={i} className="forecast-mini-day">
                    <span className="mini-day-title">
                      {fd.date === 'Today' ? t.todayLabel : fd.date === 'Tomorrow' ? t.tomorrowLabel : fd.date}
                    </span>
                    <img src={fd.conditionIcon} alt={fd.conditionText} className="mini-day-icon" />
                    <span className="mini-day-temp">{fd.maxTempC}° / {fd.minTempC}°</span>
                    <span className="mini-day-rain">🌧️ {fd.rainMm} mm</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="weather-loading-state">
              <i className="ti ti-loader spin-icon" /> {lang === 'kn' ? 'ಹವಾಮಾನ ಮಾಹಿತಿ ಪಡೆಯಲಾಗುತ್ತಿದೆ...' : 'Loading Dharwad weather...'}
            </div>
          )}
        </div>

        {/* Crop & Soil Status Card */}
        <div className="home-summary-card crop-card">
          <div className="home-card-header">
            <h4><i className="ti ti-plant-2" style={{ color: '#059669' }} /> {t.homeCropStatusTitle}</h4>
            <span className="home-status-badge active-stage">
              {stagePillText}
            </span>
          </div>

          <div className="crop-details-summary">
            <div className="crop-metric-item">
              <span className="metric-label">{t.homeCropStage}</span>
              <span className="metric-value">🌽 {stagePillText}</span>
            </div>
            <div className="crop-metric-item">
              <span className="metric-label">{t.homeSoilType}</span>
              <span className="metric-value">🌱 {localizeSoil(user.soil, lang)}</span>
            </div>

            <div className="crop-metric-item sowing-date-box" style={{ gridColumn: 'span 2' }}>
              <div className="sowing-date-header">
                <span className="metric-label">
                  <i className="ti ti-calendar-event" /> {lang === 'kn' ? 'ಬಿತ್ತನೆ ದಿನಾಂಕ ಅಥವಾ ದಿನಗಳು (DAS)' : 'Sowing Date or Days Since Sowing'}
                </span>
                {detectedStage && detectedStage.das !== null && (
                  <span className="sowing-days-badge">
                    🌱 {detectedStage.das} {lang === 'kn' ? 'ದಿನಗಳು (DAS)' : 'DAS'}
                  </span>
                )}
              </div>
              <div className="sowing-date-input-row" style={{ flexWrap: 'wrap', gap: '8px' }}>
                <input
                  type="date"
                  className="home-sowing-date-input"
                  value={user.sowingDate || ''}
                  max={new Date().toISOString().split('T')[0]}
                  onChange={(e) => onUpdateSowingDate && onUpdateSowingDate(e.target.value)}
                  title={lang === 'kn' ? 'ಬಿತ್ತನೆ ದಿನಾಂಕವನ್ನು ಆರಿಸಿ' : 'Select sowing date'}
                />
                <form onSubmit={handleDasSubmit} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <input
                    type="number"
                    min={0}
                    max={150}
                    value={dasDraft}
                    onChange={(e) => setDasDraft(e.target.value)}
                    placeholder={lang === 'kn' ? 'ದಿನಗಳು (DAS)' : 'DAS (e.g. 35)'}
                    style={{
                      width: '95px',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-card)',
                      color: 'var(--text-primary)',
                      fontSize: '12.5px'
                    }}
                  />
                  <button
                    type="submit"
                    className="btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '12px' }}
                  >
                    {lang === 'kn' ? 'ಹೊಂದಿಸಿ' : 'Set DAS'}
                  </button>
                </form>
              </div>
            </div>
          </div>

          <div className="home-timeline-wrapper">
            <div className="home-timeline-track">
              <div className="home-timeline-fill" style={{ width: `${timelineFillPercent}%` }} />
            </div>
            <div className="home-timeline">
              {CROP_STAGES.map((stageItem, idx) => {
                const isCurrent = idx === activeStageIdx;
                const isCompleted = activeStageIdx >= 0 && idx < activeStageIdx;
                let stepClass = 'timeline-step';
                if (isCurrent) stepClass += ' current';
                else if (isCompleted) stepClass += ' completed';

                return (
                  <div key={stageItem.id} className={stepClass}>
                    <span className="step-dot">
                      {isCurrent && <span className="step-dot-pulse" />}
                      {isCompleted && <span className="step-dot-check">✓</span>}
                    </span>
                    <span className="step-label">
                      {lang === 'kn' ? stageItem.kn : stageItem.en}
                      <br />
                      <small>{lang === 'kn' ? stageItem.rangeKn : stageItem.rangeEn}</small>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ── Synchronized Live Advisory Summary (Matches Advisor Chat 1:1) ── */}
      <div className="home-section-title">
        <h3>
          <i className="ti ti-sparkles" style={{ color: '#f59e0b' }} />{' '}
          {lang === 'kn' ? 'ಬೆಳೆ ಹಂತ ಮತ್ತು ಹವಾಮಾನ ಆಧಾರಿತ ಲೈವ್ ಸಲಹೆಗಳು' : 'Live Stage & Weather-Aware Advisories'}
        </h3>
      </div>

      {!detectedStage ? (
        <div
          className="home-summary-card"
          style={{ borderLeft: '4px solid #f59e0b', marginBottom: '4px' }}
        >
          <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.6, color: 'var(--text-primary)' }}>
            {lang === 'kn'
              ? 'ನಿಖರವಾದ ನೀರಾವರಿ, ಕೀಟ ನಿಯಂತ್ರಣ ಮತ್ತು ರಸಗೊಬ್ಬರ ಸಲಹೆಗಳನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಮೇಲಿನ ಬಾಕ್ಸ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಮೆಕ್ಕೆಜೋಳದ ಬಿತ್ತನೆ ದಿನಾಂಕ ಅಥವಾ ಬಿತ್ತನೆ ಮಾಡಿ ಕಳೆದಿರುವ ದಿನಗಳ ಸಂಖ್ಯೆಯನ್ನು (DAS) ನಮೂದಿಸಿ.'
              : 'To view stage-specific irrigation, pest control, and fertilizer advisories, please enter your maize sowing date or days since sowing (DAS) above — or ask a question in Advisor Chat.'}
          </p>
        </div>
      ) : (
        <div className="home-actions-grid">
          {[
            { key: 'irr', title: t.homeActionIrrigation, adv: bundle.irrigation, query: quickActions[0].query, icon: 'ti-droplet-filled', color: '#0284c7' },
            { key: 'pest', title: t.homeActionPest, adv: bundle.pest, query: quickActions[1].query, icon: 'ti-bug-filled', color: '#dc2626' },
            { key: 'fert', title: t.homeActionFertilizer, adv: bundle.fertilizer, query: quickActions[2].query, icon: 'ti-flask-2-filled', color: '#7c3aed' }
          ].map((item) => {
            if (!item.adv) return null;
            const badge = headlineBadgeStyle(item.adv.headline);
            const recText = lang === 'kn' ? (item.adv.recommendationKn || item.adv.recommendationEn) : item.adv.recommendationEn;
            return (
              <div
                key={item.key}
                className="home-summary-card"
                style={{ padding: '16px', gap: '10px', cursor: 'pointer' }}
                onClick={() => onAskTopic(item.query)}
                role="button"
                tabIndex={0}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className={`ti ${item.icon}`} style={{ color: item.color }} />
                    {item.title}
                  </span>
                  <span style={{ padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: badge.bg, color: badge.color }}>
                    {item.adv.headline}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                  {recText}
                </p>
                <div style={{ fontSize: '12px', fontWeight: 600, color: item.color }}>
                  {lang === 'kn' ? 'ಸಲಹೆಗಾರ ಚಾಟ್‌ನಲ್ಲಿ ಪೂರ್ಣ ವಿವರ ನೋಡಿ →' : 'Open full advisory in Chat →'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Quick Advisory Actions ── */}
      <div className="home-section-title">
        <h3><i className="ti ti-message-circle" style={{ color: '#059669' }} /> {t.homeQuickActionsTitle}</h3>
      </div>
      <div className="home-actions-grid">
        {quickActions.map((act) => (
          <div
            key={act.id}
            className={`home-action-card ${act.accentClass}`}
            onClick={() => onAskTopic(act.query)}
            role="button"
            tabIndex={0}
          >
            <div className="home-action-icon" style={{ background: `${act.iconColor}1c`, color: act.iconColor }}>
              <i className={`ti ${act.icon}`} />
            </div>
            <div className="home-action-info">
              <h4>{act.title}</h4>
              <p>{act.desc}</p>
            </div>
            <div className="home-action-arrow" style={{ color: act.iconColor }}>
              <i className="ti ti-arrow-right" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
