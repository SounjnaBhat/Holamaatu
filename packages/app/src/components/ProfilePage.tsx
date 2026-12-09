import React, { useState, useEffect } from 'react';
import {
  calculateSowingDateFromDAS,
  detectMaizeGrowthStage,
  type PreviousFertilizerStatus,
  type SoilMoistureStatus
} from '@advisor/core';
import { translations, type Lang, calculateStageFromSowingDate } from '../translations';
import type { UserProfileData } from './LoginPage';
import type { WeatherData } from '../weather';

interface ProfilePageProps {
  user: UserProfileData;
  lang: Lang;
  onUpdateProfile: (updatedUser: UserProfileData) => void;
  onLogout: () => void;
  onGoToLogin: () => void;
  weatherData?: WeatherData | null;
}

export function ProfilePage({ user, lang, onUpdateProfile, onLogout, onGoToLogin, weatherData }: ProfilePageProps) {
  const t = translations[lang];
  const isGuest = Boolean(user.isGuest || !user.isLoggedIn);

  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [location, setLocation] = useState(user.location || 'Dharwad');
  const [sowingDate, setSowingDate] = useState(user.sowingDate || '');
  const [dasInput, setDasInput] = useState<string>(
    user.daysAfterSowing !== undefined && user.daysAfterSowing !== null ? String(user.daysAfterSowing) : ''
  );
  const [soil, setSoil] = useState(user.soil || 'Black Soil');
  const [soilMoisture, setSoilMoisture] = useState<SoilMoistureStatus>(user.soilMoisture || 'unknown');
  const [prevFert, setPrevFert] = useState<PreviousFertilizerStatus>(user.previousFertilizer || {});
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(user.name || '');
    setEmail(isGuest ? '' : (user.email || ''));
    setPhone(user.phone || '');
    setLocation(user.location || 'Dharwad');
    setSowingDate(user.sowingDate || '');
    const calc = user.sowingDate
      ? calculateStageFromSowingDate(user.sowingDate, user.daysAfterSowing, user.dasRecordedDate)
      : null;
    setDasInput(
      calc && user.sowingDate
        ? String(calc.daysElapsed)
        : (user.daysAfterSowing !== undefined && user.daysAfterSowing !== null ? String(user.daysAfterSowing) : '')
    );
    setSoil(user.soil || 'Black Soil');
    setSoilMoisture(user.soilMoisture || 'unknown');
    setPrevFert(user.previousFertilizer || {});
    setSavedNotice(false);
  }, [
    user.farmerId,
    user.isGuest,
    user.isLoggedIn,
    user.name,
    user.email,
    user.phone,
    user.location,
    user.sowingDate,
    user.daysAfterSowing,
    user.dasRecordedDate,
    user.soil,
    user.soilMoisture,
    user.previousFertilizer,
    isGuest
  ]);

  const handleSowingDateChange = (dateVal: string) => {
    setSowingDate(dateVal);
    if (dateVal) {
      const calc = calculateStageFromSowingDate(dateVal);
      setDasInput(String(calc.daysElapsed));
    } else {
      setDasInput('');
    }
  };

  const handleDasChange = (val: string) => {
    setDasInput(val);
    const num = parseInt(val, 10);
    if (!Number.isNaN(num) && num >= 0 && num <= 150) {
      setSowingDate(calculateSowingDateFromDAS(num));
    } else if (!val.trim()) {
      setSowingDate('');
    }
  };

  const detectedStage = detectMaizeGrowthStage({
    sowingDate: sowingDate || undefined,
    daysAfterSowing: dasInput.trim() !== '' ? Number(dasInput) : undefined
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDas = dasInput.trim() !== '' && !Number.isNaN(Number(dasInput)) ? Math.max(0, Number(dasInput)) : undefined;
    const finalStageKey = detectedStage
      ? (detectedStage.das !== null ? `${detectedStage.das} days` : detectedStage.labelEn)
      : '';

    onUpdateProfile({
      ...user,
      name: name.trim(),
      email: isGuest ? '' : email,
      phone: phone.trim(),
      location,
      sowingDate,
      daysAfterSowing: parsedDas,
      dasRecordedDate: parsedDas !== undefined ? new Date().toISOString().split('T')[0] : undefined,
      stage: finalStageKey,
      soil,
      soilMoisture,
      previousFertilizer: prevFert,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const displayName = name || (isGuest ? (lang === 'kn' ? 'ಅತಿಥಿ ಬಳಕೆದಾರ' : 'Guest Farmer') : (lang === 'kn' ? 'ರೈತರು' : 'Farmer'));

  return (
    <div className="profile-container">
      <div className="profile-wrapper">
        {/* Profile Header Card */}
        <div className="profile-header-card">
          <div className="profile-header-left">
            <div className="profile-avatar">
              {name ? name.charAt(0).toUpperCase() : (isGuest ? '🌱' : '👨‍🌾')}
            </div>
            <div className="profile-badge-info">
              <h3>{displayName}</h3>
              <div className="profile-meta-row">
                <span className={`profile-status-pill ${isGuest ? 'guest' : 'auth'}`}>
                  <i className="ti ti-circle-filled" style={{ fontSize: '8px' }} />
                  {isGuest
                    ? (lang === 'kn' ? 'ಅತಿಥಿ ಮೋಡ್ (ತಾತ್ಕಾಲಿಕ)' : 'Guest Mode (Temporary)')
                    : (lang === 'kn' ? 'ನೋಂದಾಯಿತ ರೈತರು' : 'Authenticated Account')}
                </span>
                {!isGuest && email && <span className="profile-id">{email}</span>}
              </div>
            </div>
          </div>

          {isGuest && (
            <button type="button" onClick={onGoToLogin} className="btn-primary profile-signin-cta">
              <i className="ti ti-login" /> {t.navLogin}
            </button>
          )}
        </div>

        {savedNotice && (
          <div className="profile-saved-toast" role="status">
            <i className="ti ti-circle-check" />
            <span>
              {isGuest
                ? (lang === 'kn' ? 'ತಾತ್ಕಾಲಿಕ ಅತಿಥಿ ಜಮೀನು ವಿವರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ!' : 'Temporary guest farm profile updated!')
                : t.profileSavedAlert}
            </span>
          </div>
        )}

        <form onSubmit={handleSave} className="profile-sections-form">
          <div className="profile-cards-grid">
            {/* 1. Personal Information */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-user" /></span>
                <h4>{t.personalSection}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.nameLabel}</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isGuest ? (lang === 'kn' ? 'ಐಚ್ಛಿಕ (ಉದಾ: ಅತಿಥಿ ರೈತರು)' : 'Optional (e.g. Guest Farmer)') : t.namePlaceholder}
                    required={!isGuest}
                  />
                </div>

                {!isGuest && (
                  <div className="form-group">
                    <label>{t.emailLabel}</label>
                    <input
                      type="email"
                      value={email}
                      readOnly
                      className="input-readonly"
                      title={lang === 'kn' ? 'ನೋಂದಾಯಿತ ಇಮೇಲ್' : 'Registered account email'}
                    />
                  </div>
                )}

                <div className="form-group">
                  <label>{t.phoneLabel}</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    maxLength={10}
                  />
                </div>
              </div>
            </section>

            {/* 2. Farm & Soil Details */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-map-pin" /></span>
                <h4>{lang === 'kn' ? 'ಜಮೀನು ಮತ್ತು ಮಣ್ಣು' : 'Farm & Soil Details'}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.districtLabel}</label>
                  <select value={location} onChange={(e) => setLocation(e.target.value)}>
                    <option value="Dharwad">Dharwad (ಧಾರವಾಡ)</option>
                    <option value="Hubli">Hubli (ಹುಬ್ಬಳ್ಳಿ)</option>
                    <option value="Belagavi">Belagavi (ಬೆಳಗಾವಿ)</option>
                    <option value="Haveri">Haveri (ಹಾವೇರಿ)</option>
                    <option value="Gadag">Gadag (ಗದಗ)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>{t.soilLabel}</label>
                  <select value={soil} onChange={(e) => setSoil(e.target.value)}>
                    <option value="Black Soil">Black Soil (ಕಪ್ಪು ಮಣ್ಣು)</option>
                    <option value="Red Soil">Red Soil (ಕೆಂಪು ಮಣ್ಣು)</option>
                    <option value="Loamy Soil">Loamy Soil (ಎರಡುಮಣ್ಣು)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>{lang === 'kn' ? 'ಪ್ರಸ್ತುತ ಮಣ್ಣಿನ ತೇವಾಂಶ' : 'Current Soil Moisture'}</label>
                  <select value={soilMoisture} onChange={(e) => setSoilMoisture(e.target.value as SoilMoistureStatus)}>
                    <option value="unknown">{lang === 'kn' ? 'ತಿಳಿದಿಲ್ಲ / ಅಳೆಯಲಾಗಿಲ್ಲ' : 'Unknown / Not checked'}</option>
                    <option value="adequate">{lang === 'kn' ? 'ಸಾಕಷ್ಟು ತೇವಾಂಶ ಇದೆ' : 'Adequate moisture'}</option>
                    <option value="moderate">{lang === 'kn' ? 'ಮಧ್ಯಮ (ಸ್ವಲ್ಪ ಒಣಗುತ್ತಿದೆ)' : 'Moderate / slightly dry'}</option>
                    <option value="dry">{lang === 'kn' ? 'ತೇವಾಂಶ ಕಡಿಮೆ / ಒಣಗಿದೆ' : 'Dry / moisture deficit'}</option>
                    <option value="waterlogged">{lang === 'kn' ? 'ಅತಿಯಾದ ನೀರು / ಜಲಾವೃತ' : 'Waterlogged / excess water'}</option>
                  </select>
                </div>
              </div>
            </section>

            {/* 3. Crop Information (Dynamic Stage Detection) */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-seeding" /></span>
                <h4>{lang === 'kn' ? 'ಬೆಳೆ ಮಾಹಿತಿ (ಸ್ವಯಂ ಹಂತ)' : 'Crop Stage (Auto-Detected)'}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.sowingDateLabel}</label>
                  <input
                    type="date"
                    value={sowingDate}
                    onChange={(e) => handleSowingDateChange(e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                  />
                </div>

                <div className="form-group">
                  <label>{lang === 'kn' ? 'ಅಥವಾ ಬಿತ್ತನೆ ಮಾಡಿ ಕಳೆದಿರುವ ದಿನಗಳು (DAS)' : 'Or Days After Sowing (DAS)'}</label>
                  <input
                    type="number"
                    min={0}
                    max={150}
                    value={dasInput}
                    onChange={(e) => handleDasChange(e.target.value)}
                    placeholder={lang === 'kn' ? 'ಉದಾ: 35' : 'e.g. 35'}
                  />
                </div>

                <div className="profile-stat-pill">
                  <span>{t.homeCropStage}</span>
                  <strong>
                    {detectedStage
                      ? (lang === 'kn' ? `${detectedStage.labelKn} (${detectedStage.das} ದಿನಗಳು)` : `${detectedStage.labelEn} (${detectedStage.das} DAS)`)
                      : (lang === 'kn' ? 'ಬಿತ್ತನೆ ದಿನಾಂಕ / DAS ನೀಡಿ' : 'Enter sowing date or DAS')}
                  </strong>
                </div>
              </div>
            </section>

            {/* 4. Fertilizer History & Live Weather */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-flask" /></span>
                <h4>{lang === 'kn' ? 'ಹಿಂದಿನ ಗೊಬ್ಬರ ಮತ್ತು ಹವಾಮಾನ' : 'Fertilizer History & Weather'}</h4>
              </div>
              <div className="profile-fields-stack">
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prevFert.basalApplied)}
                    onChange={(e) => setPrevFert({ ...prevFert, basalApplied: e.target.checked })}
                  />
                  <span>{lang === 'kn' ? 'ಬಿತ್ತನೆ ಸಮಯದಲ್ಲಿ ಮೂಲ ಗೊಬ್ಬರ (DAP/MOP) ಹಾಕಲಾಗಿದೆ' : 'Basal fertilizer applied at sowing'}</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prevFert.firstTopDressApplied)}
                    onChange={(e) => setPrevFert({ ...prevFert, firstTopDressApplied: e.target.checked })}
                  />
                  <span>{lang === 'kn' ? '1ನೇ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ (20–32 ದಿನ) ಹಾಕಲಾಗಿದೆ' : '1st Urea top-dressing applied (20–32 DAS)'}</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prevFert.secondTopDressApplied)}
                    onChange={(e) => setPrevFert({ ...prevFert, secondTopDressApplied: e.target.checked })}
                  />
                  <span>{lang === 'kn' ? '2ನೇ ಯೂರಿಯಾ ಮೇಲುಗೊಬ್ಬರ (33–45 ದಿನ) ಹಾಕಲಾಗಿದೆ' : '2nd Urea top-dressing applied (33–45 DAS)'}</span>
                </label>

                <div className="env-metrics-grid" style={{ marginTop: '6px' }}>
                  <div className="env-metric-tile">
                    <span className="env-label">{lang === 'kn' ? 'ಮುಂದಿನ 72 ಗಂ ಮಳೆ' : 'Rain Forecast (72h)'}</span>
                    <span className="env-value">
                      {weatherData && weatherData.source !== 'offline' ? `${weatherData.forecastRain72h} mm` : (lang === 'kn' ? 'ಅಲಭ್ಯ' : 'Unavailable')}
                    </span>
                  </div>
                  <div className="env-metric-tile">
                    <span className="env-label">{lang === 'kn' ? 'ಪ್ರಸ್ತುತ ತಾಪಮಾನ' : 'Current Temp'}</span>
                    <span className="env-value">
                      {weatherData && weatherData.source !== 'offline' ? `${weatherData.tempC}°C` : (lang === 'kn' ? 'ಅಲಭ್ಯ' : 'Unavailable')}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="profile-save-bar">
            <button type="submit" className="btn-primary profile-save-btn">
              <i className="ti ti-device-floppy" /> {t.saveProfile}
            </button>
          </div>
        </form>

        {!isGuest && (
          <div className="profile-logout-card">
            <div>
              <h5>{lang === 'kn' ? 'ಖಾತೆ ಸೆಷನ್' : 'Account Session'}</h5>
              <p>{lang === 'kn' ? 'ಈ ಸಾಧನದಿಂದ ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗೌಟ್ ಮಾಡಿ.' : 'Sign out and clear your session from this device.'}</p>
            </div>
            <button
              type="button"
              className="btn-outline-danger"
              onClick={() => {
                if (window.confirm(t.logoutConfirm)) {
                  onLogout();
                }
              }}
            >
              <i className="ti ti-logout" /> {t.navLogout}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
