# Holamaatu — Complete Project Explanation & Viva Preparation Guide

**Holamaatu (ಹೊಲಮಾತು) — Smart Farming Assistance for Dharwad** is an offline-resilient, bilingual (Kannada + English) agricultural advisory system built specifically for maize farmers in the Dharwad district of Karnataka.

---

## 1. Problem Statement & Core Engineering Idea

### Why Generic Farming Chatbots Fail
1. **Hallucination Risk:** Direct LLM chatbots can invent pesticide dosages or fertilizer amounts, risking crop burn, toxic residues, or financial loss.
2. **Static / Generic Responses:** Treating every farmer identically—regardless of sowing date, maize growth stage, soil moisture, or rainfall forecast—leads to incorrect irrigation, wasted Urea, or unnecessary pesticide sprays.
3. **Connectivity Constraints:** Rural farmers often face intermittent or low-bandwidth connectivity where cloud-only systems fail.

### Holamaatu's Hybrid Solution
Holamaatu **strictly decouples Natural Language Understanding (NLU) from Agronomic Reasoning**:
- **NLU / Chat Layer:** Understands English, Kannada script, Romanized Kannada (e.g., `neeru hakbeka?`), and voice input (`Web Speech API`), extracting structured intents and slots (`IntentFrame`).
- **Deterministic Decision Engine:** Computes crop growth stage, weather risks, irrigation, pest management, and fertilizer recommendations using verified **FAO-56** physics, **UAS Dharwad Package of Practices**, and **ICAR-IIMR** thresholds.
- **Offline-First Compilation:** YAML knowledge bases (`knowledge/`) are schema-validated via Zod (`scripts/build-kb.ts`) and compiled into TypeScript (`packages/core/src/knowledge_compiled.ts`) with zero runtime filesystem or database dependency.

---

## 2. Four-Layer System Architecture

| Layer | Key Files | Responsibility |
|---|---|---|
| **1. Input & Script Routing** | `packages/core/src/understanding/router.ts`, `packages/app/src/App.tsx` | Text, clickable quick chips, and Kannada/English speech recognition; script detection (`KANNADA_SCRIPT`, `CODE_MIXED`, `LATIN_EN`, `LATIN_ROMANIZED`) and transliteration. |
| **2. Hybrid NLU** | `packages/core/src/nlu/inference.ts`, `packages/app/src/llm.ts` | Extracts intents and slots (sowing date / DAS, soil type, soil moisture, pest damage %, prior fertilizer history, location). Uses deterministic matching + optional Groq JSON NLU + ONNX fallback. |
| **3. Dynamic Decision Engine** | `packages/core/src/reasoning/cropStage.ts`, `weatherAnalysis.ts`, `irrigation.ts`, `pest.ts`, `fertilizer.ts`, `advisoryEngine.ts`, `rules.ts` | Stage detection, weather analysis, and stage/weather-coupled recommendations shared identically by Advisor Chat and Home Dashboard. |
| **4. Expression & Guardrails** | `packages/core/src/expression/templates.ts`, `guard.ts`, `packages/app/src/components/AdvisoryCard.tsx`, `WhyPanel.tsx` | Bilingual Kannada/English structured rendering, chemical whitelist & numeric grounding guards, evidence panel, and synchronized follow-up chips. |

---

## 3. Core Advisory Engine Modules

### A. Dynamic Maize Growth Stage Detection (`cropStage.ts`)
Calculates **Days After Sowing (DAS)** dynamically from `sowingDate` (or tracks recorded `daysAfterSowing` across date changes) using configurable ranges:

| Maize Growth Stage | Days After Sowing (DAS) | Sub-Stages |
|---|---|---|
| **Sowing / Establishment Stage** | `0–15 days` | `VE` |
| **Vegetative Stage** | `16–45 days` | `V4`, `V8` |
| **Flowering Stage** | `46–65 days` | `VT`, `R1` |
| **Maturity Stage** | `66–90+ days` | `R3`, `R6` |

- **Registered Users:** Automatically retrieve `sowingDate` from their profile; if missing, the advisor prompts for it once.
- **Guest Mode:** Never assumes `Sowing` stage when sowing info is missing. Prompts for sowing date or DAS before the first crop-specific question, stores it temporarily in `sessionStorage` only (never mixed with registered accounts), and recalculates whenever the date or DAS changes. General greetings and weather-only queries do not trigger the sowing prompt.

### B. Weather Analysis (`weatherAnalysis.ts` + `weather.ts`)
Integrates live **WeatherAPI** (`forecast.json`) with **Open-Meteo** and local cache fallbacks for Dharwad:
- Evaluates **current temperature**, **min/max temperature**, **weather condition**, **humidity (%)**, **wind speed (km/h)**, **rainfall received**, **next 24h rain**, and **48–72h rain forecast**.
- Calculates **Hargreaves–Samani $ET_0$**, heat stress ($\ge 35^\circ\text{C}$), low temperature, high humidity ($\ge 75\%$), high wind ($\ge 15\text{ km/h}$), waterlogging risk, nutrient leaching risk, and weather-driven FAW risk.
- When offline/unavailable, sets `isAvailable: false` and explicitly tells the farmer that live weather data could not be checked.

### C. Stage- & Weather-Aware Irrigation (`irrigation.ts`)
- Replaces the old static `60 mm` output with dynamic stage- and weather-based logic.
- **Chat Moisture Prompting:** When a farmer asks about irrigation in chat and soil moisture is unknown, the advisor asks for field moisture (`Dry`, `Moderate`, `Adequate`, `Waterlogged`) directly in chat—and also answers `"How to check soil moisture?"` with a soil-type and root-depth feel test.
- **Stage Rules:**
  - `0–15 DAS`: Avoid heavy irrigation; light wetting only if dry and no rain is forecast.
  - `16–45 DAS`: Uses soil type (Black/Loamy/Red), root depth, crop $K_c$, $ET_c$, and 24h/72h rain forecast.
  - `46–65 DAS` (Flowering): Tightens Management Allowed Depletion (`MAD = 0.40`) to prevent pollination failure during heat/drought stress.
  - `66–90+ DAS` (Maturity): Stops unnecessary irrigation near harvest (`80+ DAS`) to support grain dry-down and prevent cob rot.

### D. Stage- & Weather-Aware Pest Management (`pest.ts`)
- Never recommends automatic pesticide spraying.
- Asks the farmer to **scout first** (`SCOUT`) when damage percentage is unknown, distinguishing weather/regional risk from confirmed infestation.
- Uses Dharwad endemic **Economic Threshold Levels (ETL)** (`5%` early establishment, `10%` vegetative/flowering) and prioritizes **IPM** (egg-mass crushing, pheromone traps, Neem oil 10,000 ppm, Bt).
- Blocks spraying before rain ($\ge 5\text{ mm}$ or $\ge 60\%$ 24h rain chance), in high wind ($\ge 15\text{ km/h}$), or at Maturity (`66–90+ DAS`).
- Uses only registered KB products (*Emamectin benzoate 5% SG*, *Spinetoram 11.7% SC*, *Chlorantraniliprole 18.5% SC*) and advises confirming labels at **Raitha Samparka Kendra (RSK)**.

### E. Stage- & Weather-Aware Fertilizer (`fertilizer.ts`)
- Replaces the old fixed `65 kg/acre` dose with stage-specific guidance that clearly separates **nutrient demand** ($\text{N}$, $\text{P}_2\text{O}_5$, $\text{K}_2\text{O}$) from **product quantities** (Urea, DAP, MOP).
- Checks prior fertilizer history (basal, 1st split, 2nd split) before recommending doses.
- Handles `"Should I mix with DAP?"` with stage-specific advice (DAP for missed basal placement only; Urea-only for vegetative top-dressing; never pre-mix and store Urea + DAP).
- Postpones application during heavy rain / leaching risk, waterlogging, or bone-dry soil.

### F. Synchronized Output & Bilingual Format (`templates.ts`, `App.tsx`, `HomePage.tsx`)
Every structured advisory includes:
1. Advisory title & location
2. Current maize growth stage & DAS
3. Current weather conditions
4. Expected rainfall (24h / 48–72h / 72h)
5. Soil moisture & risk level
6. Recommended action
7. Scientific explanation (`ಏಕೆ ಈ ಸಲಹೆ?` / `Why this advice?`)
8. Weather & safety precautions (`ಮುನ್ನೆಚ್ಚರಿಕೆ` / `Precautions`)
9. Interactive follow-up chips (every chip has a direct, deterministic answer)

---

## 4. Possible Viva Questions & Model Answers (By Marks)

### 2-Mark Questions (Short Conceptual)
1. **Why separate NLU from the Reasoning Engine?**
   LLMs can hallucinate doses and fail at physical arithmetic; separating them lets NLU parse messy English/Kannada/Romanized inputs into an `IntentFrame` while the deterministic engine computes safe, auditable advice.
2. **How is maize growth stage determined automatically?**
   From `sowingDate` (or recorded DAS updated by date) mapped into configurable DAS ranges: `0–15` (Sowing/Establishment), `16–45` (Vegetative), `46–65` (Flowering), and `66–90+` (Maturity).
3. **Why is MAD lowered during Flowering (`46–65 DAS`)?**
   Maize tasselling and silking (`VT`/`R1`) are extremely sensitive to drought; tightening MAD from `0.55` to `0.40` prevents silk desiccation and kernel abortion.
4. **What is ETL in Fall Armyworm control?**
   Economic Threshold Level (`5%` early establishment, `10%` Dharwad vegetative/flowering)—the minimum plant/whorl damage percentage where intervention becomes economically justified.
5. **How is Guest Mode isolated from Registered Users?**
   Guest data lives only in `sessionStorage` with `isGuest: true`, is blocked from `syncFarmerProfile` and `logChatMessage` in Supabase, and prompts for sowing date/DAS on the first crop question.

### 5-Mark Questions (Applied Logic)
6. **How do temperature and rainfall affect Irrigation, Pest, and Fertilizer advisories?**
   - *Irrigation:* Hargreaves $ET_0$ rises with heat; heavy/significant rain postpones irrigation; waterlogging triggers drainage warnings.
   - *Pest:* Warm humid weather raises scouting alerts without assuming infestation; rain forecast (`>= 5 mm` / `>= 60%` chance) or wind (`>= 15 km/h`) blocks spraying.
   - *Fertilizer:* Heavy rain/leaching risk (`>= 15 mm` / 24h or `>= 25 mm` / 72h) or dry/waterlogged soil delays Urea/NPK application.
   - *Offline:* Explicitly discloses unavailable weather instead of faking live values.
7. **Walk through Guest Mode when a farmer asks `"How much water should I give my maize?"`.**
   Core detects missing `sowingDate`/`daysAfterSowing` $\rightarrow$ saves `pendingIntent` $\rightarrow$ asks for sowing date or DAS $\rightarrow$ farmer replies `"35 days ago"` $\rightarrow$ detects `Vegetative Stage (35 DAS)` and stores in guest session $\rightarrow$ asks for soil moisture in chat if unknown $\rightarrow$ farmer picks moisture $\rightarrow$ outputs stage- and weather-aware irrigation advice.
8. **How does Holamaatu prevent wrong chemical or fertilizer doses?**
   Uses Zod-validated YAML parameters (`knowledge/` $\rightarrow$ `knowledge_compiled.ts`), distinguishes nutrients (N/P/K) from product weights (Urea/DAP/MOP), asks prior application history, limits chemicals to the CIB&RC/ICAR-IIMR whitelist, advises RSK verification, and validates text via `guard.ts`.

### 10-Mark Questions (Full System Design)
9. **Explain the end-to-end architecture, offline resilience, UI synchronization, and testing.**
   Cover:
   - Monorepo separation (`@advisor/core` pure TypeScript verified by `purity.test.ts` + `@advisor/app` React/Vite PWA + Capacitor Android APK).
   - 4-layer pipeline (Input/Router $\rightarrow$ Hybrid NLU $\rightarrow$ Dynamic Decision Engine $\rightarrow$ Bilingual Expression + Guards).
   - Build-time YAML-to-TS compilation (`build-kb.ts`).
   - Single-source synchronization (`generateAllDashboardAdvisories` for Home cards and `MaizeAdvisorCore.processUtterance` for Chat).
   - Verification across `17` test suites (`108` tests) covering `5, 12, 25, 40, 50, 60, 75, 90 DAS`, 7 weather scenarios, Guest/Registered flows, multi-turn clarifications, and all English/Kannada follow-up chips.
