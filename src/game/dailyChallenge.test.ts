import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_CHALLENGES,
  DAILY_CHALLENGE_STORAGE_KEY,
  evaluateDailyChallenge,
  getChallengeById,
  getTodayDateKey,
  loadOrCreateDailyChallenge,
  saveDailyChallengeState,
} from './dailyChallenge.ts';
import type { StorageLike } from './dailyChallenge.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('loadOrCreateDailyChallenge creates a random daily goal and persists it in storage', () => {
  const storage = createMemoryStorage();
  const date = new Date(2026, 10, 13); // Nov 13, 2026
  const { state, challenge } = loadOrCreateDailyChallenge(storage, date, () => 0);

  assert.equal(state.dateKey, '2026-11-13');
  assert.equal(state.completed, false);
  assert.equal(challenge.id, DAILY_CHALLENGES[0].id);

  // Subsequent load on the same day restores the same challenge and completion status
  state.completed = true;
  saveDailyChallengeState(state, storage);

  const reloaded = loadOrCreateDailyChallenge(storage, date, () => 0.99);
  assert.equal(reloaded.state.challengeId, DAILY_CHALLENGES[0].id);
  assert.equal(reloaded.state.completed, true);
});

test('loadOrCreateDailyChallenge rotates to a new goal on a different day', () => {
  const storage = createMemoryStorage();
  const day1 = new Date(2026, 10, 13);
  const day2 = new Date(2026, 10, 14);

  const first = loadOrCreateDailyChallenge(storage, day1, () => 0);
  first.state.completed = true;
  saveDailyChallengeState(first.state, storage);

  const second = loadOrCreateDailyChallenge(storage, day2, () => 0.5);
  assert.equal(second.state.dateKey, getTodayDateKey(day2));
  assert.equal(second.state.completed, false);
  assert.notEqual(second.state.challengeId, first.state.challengeId);
});

test('loadOrCreateDailyChallenge handles corrupted storage gracefully', () => {
  const storage = createMemoryStorage();
  storage.setItem(DAILY_CHALLENGE_STORAGE_KEY, '{bad json');

  const res = loadOrCreateDailyChallenge(storage, new Date(2026, 10, 13), () => 0.2);
  assert.equal(res.state.completed, false);
  assert.ok(DAILY_CHALLENGES.some((c) => c.id === res.challenge.id));
});

test('evaluateDailyChallenge evaluates timed clear challenge accurately', () => {
  const challenge = getChallengeById('speed_clear_50_60');

  // In progress
  const mid = evaluateDailyChallenge(challenge, {
    clearedPercent: 25,
    timeElapsed: 20,
    maxComboReached: 1.3,
    buriedFoundCount: 0,
    runCoinsEarned: 40,
  });
  assert.equal(mid.isCompleted, false);
  assert.equal(mid.isExpired, false);
  assert.equal(mid.progressPercent, 50);

  // Completed in time
  const win = evaluateDailyChallenge(challenge, {
    clearedPercent: 50,
    timeElapsed: 58.4,
    maxComboReached: 2.5,
    buriedFoundCount: 1,
    runCoinsEarned: 150,
  });
  assert.equal(win.isCompleted, true);
  assert.equal(win.isExpired, false);
  assert.equal(win.progressPercent, 100);

  // Time expired before hitting 50%
  const late = evaluateDailyChallenge(challenge, {
    clearedPercent: 48,
    timeElapsed: 61,
    maxComboReached: 2.5,
    buriedFoundCount: 1,
    runCoinsEarned: 150,
  });
  assert.equal(late.isCompleted, false);
  assert.equal(late.isExpired, true);
});

test('evaluateDailyChallenge evaluates combo, treasure, coin, and clear percent challenges', () => {
  const comboChallenge = getChallengeById('combo_frost_surge');
  assert.equal(
    evaluateDailyChallenge(comboChallenge, {
      clearedPercent: 10,
      timeElapsed: 12,
      maxComboReached: 2.5,
      buriedFoundCount: 0,
      runCoinsEarned: 20,
    }).isCompleted,
    true
  );

  const treasureChallenge = getChallengeById('treasure_hunter_3');
  assert.equal(
    evaluateDailyChallenge(treasureChallenge, {
      clearedPercent: 30,
      timeElapsed: 35,
      maxComboReached: 1.8,
      buriedFoundCount: 2,
      runCoinsEarned: 100,
    }).isCompleted,
    false
  );
  assert.equal(
    evaluateDailyChallenge(treasureChallenge, {
      clearedPercent: 35,
      timeElapsed: 40,
      maxComboReached: 1.8,
      buriedFoundCount: 3,
      runCoinsEarned: 160,
    }).isCompleted,
    true
  );

  const coinChallenge = getChallengeById('coin_collector_300');
  assert.equal(
    evaluateDailyChallenge(coinChallenge, {
      clearedPercent: 40,
      timeElapsed: 40,
      maxComboReached: 2.5,
      buriedFoundCount: 1,
      runCoinsEarned: 305,
    }).isCompleted,
    true
  );

  const clearChallenge = getChallengeById('deep_clear_85');
  assert.equal(
    evaluateDailyChallenge(clearChallenge, {
      clearedPercent: 85,
      timeElapsed: 110,
      maxComboReached: 3.5,
      buriedFoundCount: 2,
      runCoinsEarned: 500,
    }).isCompleted,
    true
  );
});
