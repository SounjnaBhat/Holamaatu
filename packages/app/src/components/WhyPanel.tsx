import React from 'react';
import { localizeLocation, localizeStage, localizeSoil } from '../translations';

const SNAPSHOT_KEY_KN: Record<string, string> = {
  'dToday': 'ಇಂದಿನ ನೀರಿನ ಕೊರತೆ',
  'forecastRain24hMm': 'ಮುಂದಿನ 24 ಗಂ ಮಳೆ (ಮಿ.ಮೀ)',
  'forecastRain72h': 'ಮುಂದಿನ 72 ಗಂ ಮಳೆ',
  'forecastRain72hMm': 'ಮುಂದಿನ 72 ಗಂ ಮಳೆ (ಮಿ.ಮೀ)',
  'stage': 'ಬೆಳೆಯ ಹಂತ',
  'das': 'ಬಿತ್ತನೆಯ ನಂತರದ ದಿನಗಳು (DAS)',
  'location': 'ಸ್ಥಳ',
  'soil': 'ಮಣ್ಣಿನ ವಿಧ',
  'soilMoisture': 'ಮಣ್ಣಿನ ತೇವಾಂಶ',
  'currentTempC': 'ಪ್ರಸ್ತುತ ತಾಪಮಾನ (°C)',
  'humidityPct': 'ತೇವಾಂಶ (%)',
  'windKph': 'ಗಾಳಿಯ ವೇಗ (km/h)',
  'et0MmDay': 'ಅಂದಾಜು ET₀ (ಮಿ.ಮೀ/ದಿನ)',
  'dailyEtc': 'ಬೆಳೆ ನೀರಿನ ಬೇಡಿಕೆ ETc (ಮಿ.ಮೀ/ದಿನ)',
  'weatherAvailable': 'ನೇರ ಹವಾಮಾನ ಲಭ್ಯತೆ',
  'pestObserved': 'ಗುರುತಿಸಿದ ಕೀಟ',
  'infestationLevel': 'ಹಾನಿಯ ಪ್ರಮಾಣ',
  'etlThreshold': 'ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿ (ETL)',
  'fawWeatherRisk': 'ಹವಾಮಾನ ಕೀಟ ಅಪಾಯ',
  'sprayingSuitable': 'ಸಿಂಪಡಣೆಗೆ ಹವಾಮಾನ ಸೂಕ್ತತೆ',
  'basalApplied': 'ಮೂಲ ಗೊಬ್ಬರ ಹಾಕಲಾಗಿದೆ',
  'firstTopDressApplied': '1ನೇ ಮೇಲುಗೊಬ್ಬರ',
  'secondTopDressApplied': '2ನೇ ಮೇಲುಗೊಬ್ಬರ',
};

export function WhyPanel({ advisory, lang }: { advisory: any; lang: 'kn' | 'en' }) {
  const e = advisory.evidence;
  if (!e) return null;
  const isKn = lang === 'kn';
  const explanation = isKn ? (advisory.explanationKn || advisory.explanationEn) : advisory.explanationEn;

  return (
    <details className="why">
      <summary>
        <i className="ti ti-info-circle" aria-hidden="true" />
        <span>{isKn ? 'ಏಕೆ ಈ ಸಲಹೆ?' : 'Why this answer?'}</span>
        <i className="ti ti-chevron-down why__chev" aria-hidden="true" />
      </summary>
      <div className="why__body">
        {explanation && (
          <p style={{ margin: '0 0 10px', fontSize: '13px', lineHeight: 1.5, color: 'var(--text-primary)' }}>
            {explanation}
          </p>
        )}
        {e.ruleIds && e.ruleIds.length > 0 && (
          <p className="why__rule">
            <small>{isKn ? 'ನಿಯಮಗಳ ಕೋಡ್' : 'Rulepack'}: {e.ruleIds.join(', ')}</small>
          </p>
        )}
        {e.featureSnapshot && (
          <dl className="facts facts--compact">
            {Object.entries(e.featureSnapshot)
              .filter(([, val]) => val !== null && val !== undefined)
              .map(([key, val]) => {
                const label = isKn ? (SNAPSHOT_KEY_KN[key] || key) : key;
                let valStr = String(val);
                if (typeof val === 'boolean') {
                  valStr = isKn ? (val ? 'ಹೌದು' : 'ಇಲ್ಲ') : (val ? 'Yes' : 'No');
                } else if (isKn) {
                  if (key === 'location') valStr = localizeLocation(valStr, 'kn');
                  else if (key === 'stage') valStr = localizeStage(valStr, 'kn');
                  else if (key === 'soil') valStr = localizeSoil(valStr, 'kn');
                  else if (key === 'pestObserved' && valStr.toLowerCase().includes('fall')) valStr = 'ಲದ್ದಿ ಹುಳು (FAW)';
                }
                return (
                  <div className="facts__row" key={key}>
                    <dt>{label}</dt><dd>{valStr}</dd>
                  </div>
                );
              })}
          </dl>
        )}
      </div>
    </details>
  );
}
