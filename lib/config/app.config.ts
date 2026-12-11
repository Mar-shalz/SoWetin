// Defaults for every (P) value in PRD section 12 and every feature flag in doc 06, section 7.
// Admin overrides come from the app_config table through resolve.ts. No other file may hold these numbers.
export const APP_CONFIG = {
  APP_NAME: 'SoWetin',
  DEFAULT_AREA: 'lagos',
  TIMEZONE: 'Africa/Lagos',
  MEAL_WINDOWS: { breakfast: '05:00', lunch: '11:00', dinner: '16:00', late_night: '22:00' },
  BUDGET_MIN: 300,
  BUDGET_MAX: 500000,
  BUDGET_CHIPS: [2000, 3500, 5000, 10000],
  FIRST_VISIT_DEFAULT_BUDGET: 3500,
  PEOPLE_MIN: 1,
  PEOPLE_MAX: 20,
  PEOPLE_DEFAULT: 1,
  DECK_SIZE: 3,
  MAX_SAME_PLATE_TYPE_PER_DECK: 2,
  STRETCH_PCT: 15,
  STRETCH_MAX_PER_DECK: 1,
  PRICE_ROUNDING_NGN: 50,
  PRICE_SPREAD: { high: 0.08, medium: 0.15, low: 0.25 },
  PRICE_SPREAD_MAX: 0.35,
  FRESH_DAYS: 14,
  AGEING_DAYS: 30,
  RETAIL_FACTOR_DEFAULT: 1.25,
  SEASONING_SCALE_EXPONENT: 0.85,
  REPEAT_BLOCK_DAYS: 3,
  EXPLORATION_RATE: 0.2,
  FORGOTTEN_AFTER_DAYS: 21,
  DISLIKE_HIDE_DAYS: 30,
  MIN_PAIRING_SCORE: 0.5,
  ENGINE_TOP_MAINS: 40,
  ENGINE_TOP_PARTNERS: 3,
  ENGINE_MAX_CANDIDATES: 400,
  EXTRA_COMPONENT_MINUTES: 10,
  SCORE_WEIGHTS: {
    withSignals: {
      affinity: 0.28,
      budgetFit: 0.18,
      popularity: 0.12,
      pairing: 0.12,
      timeFit: 0.08,
      freshness: 0.06,
      forgotten: 0.08,
      craving: 0.08,
      house: 0.15,
      stale: 0.1,
    },
    coldStart: {
      affinity: 0.05,
      budgetFit: 0.2,
      popularity: 0.33,
      pairing: 0.15,
      timeFit: 0.1,
      freshness: 0.07,
      forgotten: 0,
      craving: 0.1,
      house: 0.2,
      stale: 0.1,
    },
    blendSignals: 20,
  },
  // Raised again so Gemini, then Groq as backup, each get time to read the craving (Victor, 11 December 2026).
  AI_PARSE_TIMEOUT_MS: 12000,
  // "Reading your mind…" stays up at least this long, even when the answer is fast (Victor, 11 December 2026).
  CRAVING_THINKING_MIN_MS: 2500,
  AI_CHEF_FIRST_TOKEN_MS: 2000,
  AI_CHEF_TIMEOUT_MS: 8000,
  TOAST_MS: 2500, // how long a "Copied" style toast stays up
  NOTICE_MS: 5000, // a one-sentence toast ("nothing else fits") needs longer to read than "Copied"
  AI_QUOTA_ANON_DAILY: 15,
  AI_QUOTA_USER_DAILY: 60,
  // T3 drafts run on Gemini's free tier (Victor, 9 November 2026). The free limits show in Google AI Studio.
  AI_MODEL_AUTHORING: 'gemini-3.6-flash',
  // Free drafting providers tried before Gemini (Groq, then Mistral Experiment). Model ids: check each provider's free model list.
  AI_GROQ_MODEL: 'openai/gpt-oss-120b', // llama-3.3-70b-versatile returned 404 for this key (Nov 2026); this id is in the key's model list
  AI_CEREBRAS_MODEL: 'gpt-oss-120b', // Cerebras production model per its docs, Nov 2026 (llama3.1-8b was scheduled for retirement)
  AI_CLOUDFLARE_MODEL: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  AI_MISTRAL_MODEL: 'mistral-small-latest',
  AI_DRAFT_TEMPERATURE: 0.4,
  // Tap-time AI (craving parse T1, Chef T2) on the same free tier, thinking kept minimal for speed (D-36).
  AI_MODEL_RUNTIME: 'gemini-3.6-flash',
  AI_RUNTIME_THINKING: 'minimal' as const,
  AI_DRAFT_TIMEOUT_MS: 90000,
  AI_DRAFT_BATCH: 3,
  AI_IMAGE_MODEL: 'gpt-image-1', // dish pictures, OpenAI images API, paid per image (Victor, 14 November 2026)
  AUTOFILL_PAUSE_MS: 4000, // pause between dishes in Fill and publish with AI, to stay under the free tier's per-minute limit
  CRAVING_MAX_CHARS: 200,
  CRAVING_COUNTER_FROM: 150,
  REEL_NAMES_MAX: 16, // dish names the Pick for me spin shows (doc 10, M-04) // S-008: the character counter shows from here
  CHEF_QUESTION_MAX_CHARS: 300,
  LOG_TEXT_RETENTION_DAYS: 30,
  SIGNIN_PROMPT_SNOOZE_DAYS: 7,
  ANON_PROFILE_TTL_DAYS: 90,
  PARTNER_OFFER_MAX_AGE_MIN: 15,
  OFFLINE_PLATE_DAYS: 30,
  EXPORT_SLA_HOURS: 24,
  MOTION_LITE_MAX_DEVICE_MEMORY_GB: 2,
  ORDER_PARTNER: 'chopbaze',
  ORDER_MODE_ENABLED_AREAS: [] as string[],
  CATERING_MIN_PEOPLE: 15,
  MAX_VIDEOS_PER_COMPONENT: 5,
  QUICK_VIDEO_MAX_MINUTES: 8,
  VIDEO_FIND_PER_RUN: 20, // dishes searched per click of Find videos (100 quota units each of YouTube's free 10,000 a day)
  PIDGIN_ENABLED: false, // flips on once the Pidgin editor approves messages/pcm.json (BR-110)
  PIDGIN_OFFER_SNOOZE_DAYS: 30,
  SURVEY_CADENCE_DAYS: 30,
  SCOUT_CRON: '0 4 * * 1', // Mondays 05:00 Lagos is 04:00 UTC
  SCOUT_MAX_SEARCHES_PER_RUN: 40,
  SCOUT_MAX_OBSERVATION_AGE_DAYS: 45,
  SCOUT_MOVE_ALERT_PCT: 20,
  // Free-tier scout (D-31, D-35): admins paste this week's report pages; the fetcher reads them politely (doc 04, 6.2).
  SCOUT_MAX_PAGES_PER_RUN: 3, // fits one 300-second function: fetch, a 5-second pause and one AI read per page
  SCOUT_DELAY_MS: 5000,
  SCOUT_FETCH_TIMEOUT_MS: 15000,
  SCOUT_AI_TIMEOUT_MS: 60000,
  SCOUT_PAGE_MAX_BYTES: 2000000,
  SCOUT_USER_AGENT: 'SoWetinPriceScout/1.0 (+https://sowetin.com/bot)',
  SCOUT_SOURCE_WEIGHTS: { press_survey: 0.7, official_stats: 0.5, online_store: 0.4 },
  PRICE_SOURCES_SHOWN_MAX: 6,
  PICTURE_MAX_BYTES: 900000, // under the 1 MB server action body limit; a 1024 px WebP is usually 100 to 300 KB
  IMPORT_FLAG_CHANGE_PCT: 40, // doc 04, section 7: a market check row this far from the current mid is flagged
  PRICE_FIRST_NOTE_ENABLED: true,
  DISH_PAGE_PEOPLE: 2, // doc 05, section 8: dish pages show amounts and the price for 2
  SOURCES_PAGE_UPDATED: '2026-11-10', // "Last updated" on /legal/sources (doc 11, section 6.9); change it with the copy
  PRIVACY_UPDATED: '2026-11-10', // "Last updated" on /legal/privacy; change it with the copy
  PRIVACY_CONTACT_EMAIL: '', // where people write about their data; Victor to choose. The line is hidden while empty.
  PRICE_WIDE_SPREAD: 0.2, // S-023 names the moving ingredients when the plate's range is wider than this (doc 02)
  USE_COST_LINE_THRESHOLD: 0.75,
  LEFTOVER_SHOW_PCT: 25,
  ALWAYS_IN_KITCHEN: ['salt'],
  HOUSE_COOKED_DAYS: 3,
  HOUSE_FOODSTUFF_CHECK_DAYS: 14,
  HOUSE_COOKED_MIN_CARDS: 2,
  HOUSE_CUSTOM_MAX_CHARS: 40,
  HOUSE_CUSTOM_MAX_ITEMS: 10, // typed items kept on the phone (BR-134), so the list can't grow without end
  HOUSE_CUSTOM_REPORT_MIN_PROFILES: 5,
  VOTE_TTL_HOURS: 24,
  VOTE_RESULTS_DAYS: 7,
  VOTE_MAX_PER_DAY: 20,
  VOTE_QUESTION_MAX_CHARS: 60,
  VOTE_NAME_MAX_CHARS: 30,
  VOTE_POLL_SECONDS: 5,
  TASTE_GAME_MIN_ANSWERS: 4,
  TASTE_GAME_CARDS: 12, // plates per Chop Personality game (F29)
  PERSONA_EVERYTHING_MIN_YUMS: 10,
  PERSONA_CONNOISSEUR_MAX_YUMS: 2,

  // Feature flags (doc 06, section 7)
  AI_RERANK_ENABLED: false,
  CHEF_ENABLED: true,
  // Voice input on Craving and Ask Chef: Whisper on Groq's free tier turns a short clip into text (P).
  VOICE_ENABLED: true,
  VOICE_MODEL: 'whisper-large-v3',
  VOICE_MAX_SECONDS: 30,
  VOICE_MAX_BYTES: 2_000_000,
  VOICE_TIMEOUT_MS: 15000,
  // Admin sign-in by email and authenticator code: this many wrong codes inside the window locks that email (P).
  SIGN_IN_MAX_FAILS: 5,
  SIGN_IN_LOCK_MINUTES: 15,
  CRAVING_AI_ENABLED: true,
  ORDER_HANDOFF_ENABLED: true,
  TASTE_GAME_ENABLED: true,
  SHARE_CARDS_ENABLED: true,
  SCOUT_ENABLED: true,
  WEEK_PLAN_ENABLED: false,
  GROUP_VOTE_ENABLED: true,
};

export type AppConfig = typeof APP_CONFIG;
