/**
 * Daily Challenges system: challenge definitions, deterministic/random daily selection,
 * live progress evaluation, and localStorage persistence.
 */

export type DailyChallengeType =
  | 'clear_timed'
  | 'combo_tier'
  | 'find_treasures'
  | 'earn_coins'
  | 'clear_percent';

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  type: DailyChallengeType;
  targetValue: number;
  timeLimitSeconds?: number; // used for clear_timed
  rewardCoins: number;
}

export interface DailyChallengeStorage {
  dateKey: string; // YYYY-MM-DD
  challengeId: string;
  completed: boolean;
  completedAt?: string;
}

export interface ChallengeTelemetry {
  clearedPercent: number;
  timeElapsed: number;
  maxComboReached: number;
  buriedFoundCount: number;
  runCoinsEarned: number;
}

export interface ChallengeEvaluation {
  isCompleted: boolean;
  isExpired: boolean;
  progressPercent: number; // 0 to 100
  statusText: string;
}

export const DAILY_CHALLENGE_STORAGE_KEY = 'frostplow_daily_challenge';

export const DAILY_CHALLENGES: DailyChallenge[] = [
  {
    id: 'speed_clear_50_60',
    title: 'Morning Rush',
    description: 'Clear 50% of the stage in under 60 seconds',
    type: 'clear_timed',
    targetValue: 50,
    timeLimitSeconds: 60,
    rewardCoins: 250,
  },
  {
    id: 'speed_clear_35_40',
    title: 'Quick Plow Dash',
    description: 'Clear 35% of the stage in under 40 seconds',
    type: 'clear_timed',
    targetValue: 35,
    timeLimitSeconds: 40,
    rewardCoins: 200,
  },
  {
    id: 'combo_frost_surge',
    title: 'Combo Striker',
    description: 'Reach a x2.5 Frost Surge combo multiplier in one run',
    type: 'combo_tier',
    targetValue: 2.5,
    rewardCoins: 220,
  },
  {
    id: 'combo_avalanche',
    title: 'Avalanche Master',
    description: 'Reach a x3.5 Avalanche Power combo multiplier in one run',
    type: 'combo_tier',
    targetValue: 3.5,
    rewardCoins: 320,
  },
  {
    id: 'treasure_hunter_3',
    title: 'Snowbank Sleuth',
    description: 'Uncover 3 buried gifts or snowmen in a single run',
    type: 'find_treasures',
    targetValue: 3,
    rewardCoins: 240,
  },
  {
    id: 'coin_collector_300',
    title: 'Golden Blade',
    description: 'Earn 300 Snow Coins in a single run',
    type: 'earn_coins',
    targetValue: 300,
    rewardCoins: 260,
  },
  {
    id: 'deep_clear_85',
    title: 'Spotless Streets',
    description: 'Clear 85% of snow on any stage',
    type: 'clear_percent',
    targetValue: 85,
    rewardCoins: 300,
  },
];

export function getTodayDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getChallengeById(id: string): DailyChallenge {
  return DAILY_CHALLENGES.find((c) => c.id === id) || DAILY_CHALLENGES[0];
}

export function pickRandomChallenge(rng: () => number = Math.random): DailyChallenge {
  const idx = Math.floor(rng() * DAILY_CHALLENGES.length) % DAILY_CHALLENGES.length;
  return DAILY_CHALLENGES[Math.max(0, idx)];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Loads today's challenge state from storage, or picks a new random goal if missing or from a previous day.
 */
export function loadOrCreateDailyChallenge(
  storage: StorageLike | null = typeof localStorage !== 'undefined' ? localStorage : null,
  date: Date = new Date(),
  rng: () => number = Math.random
): { state: DailyChallengeStorage; challenge: DailyChallenge } {
  const todayKey = getTodayDateKey(date);

  if (storage) {
    try {
      const raw = storage.getItem(DAILY_CHALLENGE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DailyChallengeStorage>;
        if (
          parsed &&
          parsed.dateKey === todayKey &&
          typeof parsed.challengeId === 'string' &&
          DAILY_CHALLENGES.some((c) => c.id === parsed.challengeId)
        ) {
          const state: DailyChallengeStorage = {
            dateKey: todayKey,
            challengeId: parsed.challengeId,
            completed: Boolean(parsed.completed),
            completedAt: parsed.completedAt,
          };
          return { state, challenge: getChallengeById(state.challengeId) };
        }
      }
    } catch {
      // Fall through to creating a new challenge
    }
  }

  const chosen = pickRandomChallenge(rng);
  const freshState: DailyChallengeStorage = {
    dateKey: todayKey,
    challengeId: chosen.id,
    completed: false,
  };

  saveDailyChallengeState(freshState, storage);
  return { state: freshState, challenge: chosen };
}

export function saveDailyChallengeState(
  state: DailyChallengeStorage,
  storage: StorageLike | null = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(DAILY_CHALLENGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

/**
 * Evaluates live run telemetry against the active Daily Challenge.
 */
export function evaluateDailyChallenge(
  challenge: DailyChallenge,
  telemetry: ChallengeTelemetry,
  alreadyCompleted: boolean = false
): ChallengeEvaluation {
  if (alreadyCompleted) {
    return {
      isCompleted: true,
      isExpired: false,
      progressPercent: 100,
      statusText: 'Completed',
    };
  }

  switch (challenge.type) {
    case 'clear_timed': {
      const limit = challenge.timeLimitSeconds ?? 60;
      const pct = Math.min(100, Math.round((telemetry.clearedPercent / challenge.targetValue) * 100));
      if (telemetry.clearedPercent >= challenge.targetValue && telemetry.timeElapsed <= limit) {
        return {
          isCompleted: true,
          isExpired: false,
          progressPercent: 100,
          statusText: 'Completed!',
        };
      }
      if (telemetry.timeElapsed > limit) {
        return {
          isCompleted: false,
          isExpired: true,
          progressPercent: pct,
          statusText: 'Time up — restart to retry',
        };
      }
      const secsLeft = Math.max(0, Math.ceil(limit - telemetry.timeElapsed));
      return {
        isCompleted: false,
        isExpired: false,
        progressPercent: pct,
        statusText: `${Math.round(telemetry.clearedPercent)}%/${challenge.targetValue}% · ${secsLeft}s left`,
      };
    }

    case 'combo_tier': {
      const ratio = Math.max(0, (telemetry.maxComboReached - 1.0) / Math.max(0.1, challenge.targetValue - 1.0));
      const pct = Math.min(100, Math.round(ratio * 100));
      if (telemetry.maxComboReached >= challenge.targetValue) {
        return {
          isCompleted: true,
          isExpired: false,
          progressPercent: 100,
          statusText: 'Completed!',
        };
      }
      return {
        isCompleted: false,
        isExpired: false,
        progressPercent: pct,
        statusText: `Best x${telemetry.maxComboReached.toFixed(1)} / x${challenge.targetValue.toFixed(1)}`,
      };
    }

    case 'find_treasures': {
      const pct = Math.min(100, Math.round((telemetry.buriedFoundCount / challenge.targetValue) * 100));
      if (telemetry.buriedFoundCount >= challenge.targetValue) {
        return {
          isCompleted: true,
          isExpired: false,
          progressPercent: 100,
          statusText: 'Completed!',
        };
      }
      return {
        isCompleted: false,
        isExpired: false,
        progressPercent: pct,
        statusText: `${telemetry.buriedFoundCount}/${challenge.targetValue} uncovered`,
      };
    }

    case 'earn_coins': {
      const pct = Math.min(100, Math.round((telemetry.runCoinsEarned / challenge.targetValue) * 100));
      if (telemetry.runCoinsEarned >= challenge.targetValue) {
        return {
          isCompleted: true,
          isExpired: false,
          progressPercent: 100,
          statusText: 'Completed!',
        };
      }
      return {
        isCompleted: false,
        isExpired: false,
        progressPercent: pct,
        statusText: `${telemetry.runCoinsEarned}/${challenge.targetValue} coins`,
      };
    }

    case 'clear_percent': {
      const pct = Math.min(100, Math.round((telemetry.clearedPercent / challenge.targetValue) * 100));
      if (telemetry.clearedPercent >= challenge.targetValue) {
        return {
          isCompleted: true,
          isExpired: false,
          progressPercent: 100,
          statusText: 'Completed!',
        };
      }
      return {
        isCompleted: false,
        isExpired: false,
        progressPercent: pct,
        statusText: `${Math.round(telemetry.clearedPercent)}% / ${challenge.targetValue}%`,
      };
    }
  }
}
