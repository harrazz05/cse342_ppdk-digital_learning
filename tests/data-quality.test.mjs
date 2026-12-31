import assert from 'node:assert/strict';
import test from 'node:test';
import data from '../.test-build/data.js';

const {
  getActivities,
  getPendingRecords,
  getResults,
  initializeData,
  saveActivity,
  saveResult,
} = data;

const records = new Map();
const localStorage = {
  getItem(key) {
    return records.has(key) ? records.get(key) : null;
  },
  setItem(key, value) {
    const storedValue = String(value);
    records.set(key, storedValue);
    Object.defineProperty(this, key, {
      configurable: true,
      enumerable: true,
      value: storedValue,
      writable: true,
    });
  },
  removeItem(key) {
    records.delete(key);
    delete this[key];
  },
};

global.window = {
  localStorage,
  navigator: { onLine: false },
  addEventListener() {},
  dispatchEvent() {},
  clearTimeout() {},
  setTimeout() {
    return 0;
  },
};

function resetLocalStore() {
  records.clear();
  initializeData();
}

test('offline results remain pending and duplicate IDs cannot create conflicting records', () => {
  resetLocalStore();
  const result = {
    recordId: 'quality-result-1',
    studentId: 'stu-01',
    activityId: 'sample-matching-1',
    attempts: 2,
    accuracy: 100,
    completionTimeSec: 12,
    starsEarned: 3,
    syncStatus: 'PENDING',
    createdAt: '2026-12-31T10:00:00.000Z',
  };

  assert.equal(saveResult(result), true);
  assert.equal(saveResult(result), false);
  assert.throws(
    () => saveResult({ ...result, accuracy: 50 }),
    /Conflicting record ID/
  );
  assert.equal(getResults().length, 1);
  assert.deepEqual(getPendingRecords(), [result]);
});

test('new activities using an existing format can be stored without renderer changes', () => {
  resetLocalStore();
  const addedActivity = {
    id: 'quality-added-matching',
    title: 'Choose the Moon',
    domain: 'cognitive',
    format: 'matching',
    prompt: 'MOON',
    options: [
      { id: 'moon', label: 'Moon', emoji: '🌙' },
      { id: 'sun', label: 'Sun', emoji: '☀️' },
    ],
    correctAnswer: 'moon',
  };
  saveActivity(addedActivity);
  assert.ok(getActivities().some((activity) => activity.id === addedActivity.id));
});
