import React from 'react';
import { tierFor } from './tier';
import { WhyPanel } from './WhyPanel';
import { localizeSoil, localizeStage } from '../translations';

const ICON: Record<string, string> = {
  IRRIGATE: 'ti-droplet', APPLY: 'ti-flask', APPLY_FERTILIZER: 'ti-flask',
  SOW: 'ti-seeding', HARVEST: 'ti-tractor', SCOUT: 'ti-eye',
  WAIT: 'ti-clock', INFORM: 'ti-info-circle',
};

const ACTION_LINES_EN: Record<string, string> = {
  IRRIGATE: 'Irrigate your field',
  APPLY: 'Apply targeted treatment',
  APPLY_FERTILIZER: 'Apply recommended fertilizer',
  SOW: 'Ready for sowing',
  HARVEST: 'Ready for harvest',
  SCOUT: 'Inspect / scout your field first',
  WAIT: 'Wait / no application needed now',
  INFORM: 'Confirm field details first',
};

const ACTION_LINES_KN: Record<string, string> = {
  IRRIGATE: 'ನೀರು ಒದಗಿಸಿ',
  APPLY: 'ನಿಯಂತ್ರಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ',
  APPLY_FERTILIZER: 'ಶಿಫಾರಸು ಮಾಡಿದ ಗೊಬ್ಬರ ಹಾಕಿ',
  SOW: 'ಬಿತ್ತನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ',
  HARVEST: 'ಕೊಯ್ಲಿಗೆ ಸಿದ್ಧವಾಗಿದೆ',
  SCOUT: 'ಮೊದಲು ಹೊಲವನ್ನು ಪರಿಶೀಲಿಸಿ',
  WAIT: 'ಕಾಯಿರಿ — ಈಗ ಅಗತ್ಯವಿಲ್ಲ',
  INFORM: 'ಹೊಲದ ವಿವರ ದೃಢೀಕರಿಸಿ',
};

const FACT_LABELS_KN: Record<string, string> = {
  'Location': 'ಸ್ಥಳ',
  'Crop Stage': 'ಬೆಳೆಯ ಹಂತ',
  'Soil Type': 'ಮಣ್ಣಿನ ವಿಧ',
  'Soil Moisture': 'ಮಣ್ಣಿನ ತೇವಾಂಶ',
  'Current Weather': 'ಪ್ರಸ್ತುತ ಹವಾಮಾನ',
  'Rainfall Forecast': 'ಮಳೆ ಮುನ್ಸೂಚನೆ',
  'Risk Level': 'ಅಪಾಯದ ಮಟ್ಟ',
  'Estimated Crop ETc': 'ಅಂದಾಜು ನೀರಿನ ಬಳಕೆ (ETc)',
  'Depletion': 'ಮಣ್ಣಿನ ನೀರಿನ ಕೊರತೆ',
  'Forecast Rain': 'ಮಳೆ ಮುನ್ಸೂಚನೆ',
  'Pest Name': 'ಕೀಟದ ಹೆಸರು',
  'Treatment Threshold': 'ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿ (ETL)',
  'Observed Incidence': 'ಕಂಡುಬಂದ ಹಾನಿ',
  'Recommended Agent': 'ಶಿಫಾರಸು ಕ್ರಮ / ಔಷಧಿ',
  'Location Risk': 'ಪ್ರದೇಶದ ಅಪಾಯ',
  'Nutrient Requirement': 'ಪೋಷಕಾಂಶದ ಅಗತ್ಯ',
  'Product Dose': 'ಗೊಬ್ಬರದ ಪ್ರಮಾಣ',
  'Recommended Dose': 'ಶಿಫಾರಸು ಪ್ರಮಾಣ',
};

const FACT_VALUES_KN: Record<string, string> = {
  'Fall Armyworm': 'ಲದ್ದಿ ಹುಳು (Fall Armyworm)',
  'CRITICAL': 'ಅತಿ ಹೆಚ್ಚು',
  'HIGH': 'ಹೆಚ್ಚು',
  'MODERATE': 'ಮಧ್ಯಮ',
  'LOW': 'ಕಡಿಮೆ',
  'UNKNOWN': 'ಅನಿಶ್ಚಿತ',
  'Unavailable': 'ಲಭ್ಯವಿಲ್ಲ',
  'Not yet scouted': 'ಇನ್ನೂ ಪರಿಶೀಲಿಸಿಲ್ಲ',
  'Scout & IPM first — consult RSK before spraying': 'ಮೊದಲು ಹೊಲ ಪರಿಶೀಲಿಸಿ — ಸಿಂಪಡಿಸುವ ಮುನ್ನ RSK ಸಂಪರ್ಕಿಸಿ',
  'Dharwad': 'ಧಾರವಾಡ',
  'DHARWAD': 'ಧಾರವಾಡ',
  'Hubli': 'ಹುಬ್ಬಳ್ಳಿ',
  'Belagavi': 'ಬೆಳಗಾವಿ',
  'Haveri': 'ಹಾವೇರಿ',
  'Gadag': 'ಗದಗ',
};

const CATEGORIES_KN: Record<string, string> = {
  'irrigation advice': 'ನೀರಾವರಿ ಸಲಹೆ',
  'pest management': 'ಕೀಟ ನಿರ್ವಹಣೆ',
  'fertilizer dose': 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ',
};

export function AdvisoryCard({ advisory, lang }: { advisory: any; lang: 'kn' | 'en' }) {
  const isKn = lang === 'kn';
  const tier = tierFor(advisory);

  const actionLine = advisory.actionLine || (isKn ? ACTION_LINES_KN[advisory.headline] : ACTION_LINES_EN[advisory.headline]) || advisory.headline;
  const rawCategory = advisory.categoryLabel || advisory.intent.replace(/_/g, ' ');
  const category = isKn ? (CATEGORIES_KN[rawCategory.toLowerCase()] || rawCategory) : rawCategory;
  const precautions: string[] = isKn
    ? (advisory.precautionsKn?.length ? advisory.precautionsKn : advisory.cautions || [])
    : (advisory.precautionsEn?.length ? advisory.precautionsEn : advisory.cautions || []);

  return (
    <article className="card" lang={lang} data-lang={lang}>
      <header className={`verdict verdict--${tier}`}>
        <div className="verdict__meta">
          <i className={`ti ${ICON[advisory.headline] || 'ti-info-circle'}`} aria-hidden="true" />
          <span style={{ textTransform: 'capitalize' }}>{category}</span>
        </div>
        <h3 className="verdict__action">{actionLine}</h3>
      </header>

      {advisory.facts && advisory.facts.length > 0 && (
        <dl className="facts">
          {advisory.facts.map((f: any) => {
            const label = isKn ? (FACT_LABELS_KN[f.label] || f.label) : f.label;
            let value = String(f.value);
            if (isKn) {
              if (f.label === 'Current Weather' && advisory.weatherSummary?.currentKn) {
                value = advisory.weatherSummary.currentKn;
              } else if (f.label === 'Rainfall Forecast' && advisory.weatherSummary?.forecastKn) {
                value = advisory.weatherSummary.forecastKn;
              } else if (f.label === 'Crop Stage') {
                value = localizeStage(value, 'kn');
              } else if (f.label === 'Soil Type') {
                value = localizeSoil(value, 'kn');
              } else {
                value = FACT_VALUES_KN[value] || value;
              }
            }
            return (
              <div className="facts__row" key={f.label}>
                <dt>{label}</dt>
                <dd style={{ whiteSpace: 'normal', maxWidth: '62%' }}>{value}{f.unit ? ` ${f.unit}` : ''}</dd>
              </div>
            );
          })}
        </dl>
      )}

      {precautions.length > 0 && (
        <div className="caution" role="note">
          <i className="ti ti-alert-triangle" aria-hidden="true" />
          <span>{precautions.join(' ')}</span>
        </div>
      )}

      {advisory.evidence && <WhyPanel advisory={advisory} lang={lang} />}
    </article>
  );
}
