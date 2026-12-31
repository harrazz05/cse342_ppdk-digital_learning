// Run only against the two localhost emulators. No real project configuration is read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';



const require = createRequire(import.meta.url);
const { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } = require('firebase/auth');
const { doc, getDoc, setDoc, getDocs, collection, serverTimestamp, Timestamp } = require('firebase/firestore/lite');
require('firebase/firestore/lite').setLogLevel('silent');
// Replace browser popups only. The Auth emulator handles the synthetic Google credential.
const sdk = require('firebase/auth');
let googleSubject;
let popupError;
function credential(provider) {
  assert.equal(provider.providerId, 'google.com');
  if (popupError) throw { code: popupError };
  return sdk.GoogleAuthProvider.credential(JSON.stringify({
    sub: googleSubject, email: googleSubject + '@example.test', email_verified: true,
  }));
}
const popupAdapter = {
  ...sdk,
  signInWithPopup: (client, provider) => sdk.signInWithCredential(client, credential(provider)),
  linkWithPopup: (user, provider) => sdk.linkWithCredential(user, credential(provider)),
};
const modules = new Map();
function load(name) {
  if (name === 'firebase/auth') return popupAdapter;
  if (!name.startsWith('.') && !name.startsWith('@/lib/')) return require(name);
  const file = name.split('/').pop();
  if (modules.has(file)) return modules.get(file);
  const exports = {};
  modules.set(file, exports);
  const source = readFileSync('src/lib/' + file + '.ts', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  new Function('exports', 'require', js)(exports, load);
  return exports;
}

class Storage {
  getItem(k) { return this[k] ?? null; }
  setItem(k, v) { this[k] = v; }
  removeItem(k) { delete this[k]; }
}
globalThis.localStorage = new Storage();
globalThis.sessionStorage = new Storage();
globalThis.window = Object.assign(new EventTarget(), { localStorage, setTimeout, clearTimeout });
globalThis.StorageEvent = class extends Event {
  constructor(type, init) { super(type); this.key = init.key; }
};
function online(value) { Object.defineProperty(navigator, 'onLine', { configurable: true, value }); }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const denied = promise => assert.rejects(promise, e => e.code === 'permission-denied');
online(true);
for (const key of Object.keys(process.env)) {
  if (key.startsWith('NEXT_PUBLIC_FIREBASE_')) delete process.env[key];
}
const local = load('./data');
local.initializeData();
await assert.rejects(local.syncPendingRecords(), /not configured/);
console.log('PASS missing Firebase setup is reported');
modules.clear();
process.env.NEXT_PUBLIC_FIREBASE_EMULATORS = 'true';
const { firebaseClient, identity } = load('./firebase');
const d = load('./data');
const cloud = load('./firestore');
const { auth, db } = firebaseClient();
assert.equal(db.app.options.projectId, 'demo-ppdk-usm');
const id = crypto.randomUUID();
const studentId = 's-' + id;
const password = crypto.randomUUID();
async function provision(role) {
  const email = role + id + '@example.test';
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  const fields = { role: { stringValue: role } };
  if (role === 'student') fields.studentId = { stringValue: studentId };
  const response = await fetch('http://127.0.0.1:8080/v1/projects/demo-ppdk-usm/databases/(default)/documents/users/' + user.uid,
    { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }) });
  assert(response.ok);
  assert.equal((await identity()).role, role);
  return email;
}

const ref = doc(db, 'students', studentId);
await denied(getDoc(ref));
await denied(getDocs(collection(db, 'students')));
const admin = await provision('admin');
d.initializeData();
const seed = localStorage.ppdk_students;
d.initializeData();
assert.equal(localStorage.ppdk_students, seed);
await cloud.publishMissing();
const student = { id: studentId, name: 'Test', avatarUrl: 'A', totalStars: 0 };
await cloud.changeProfile(student);
await cloud.changeProfile({ ...student, name: 'Updated' }, 1);
await assert.rejects(cloud.changeProfile(student, 1), /changed/);
await cloud.publishMissing();
assert.equal((await getDoc(ref)).data().name, 'Updated');
console.log('PASS initialisation, seed preservation, admin create, edit, stale edit rejection');
const studentEmail = await provision('student');
await cloud.loadLearner(studentId);
assert.equal(cloud.cachedLearner().student.name, 'Updated');
assert.equal(cloud.cachedLearner().activities.length, 5);
await denied(getDoc(doc(db, 'students', 'stu-01')));
await denied(setDoc(doc(db, 'users', auth.currentUser.uid), { role: 'admin' }));
await denied(setDoc(ref, student));
const row = { recordId: id, studentId, activityId: 'sample-matching-1', attempts: 1, accuracy: 100,
  completionTimeSec: 3, starsEarned: 3, syncStatus: 'SYNCED', createdAt: new Date().toISOString() };
const score = doc(db, 'activityResults', id);
const payload = { ...row, receivedAt: serverTimestamp(), createdAt: Timestamp.now(), submittedBy: auth.currentUser.uid };
await denied(setDoc(score, { ...payload, studentId: 'stu-01' }));
await denied(setDoc(score, { ...payload, accuracy: 140 }));
console.log('PASS linked profile, activities, denied anonymous, cross-student, invalid and role writes');
localStorage.ppdk_activity_results_queue = JSON.stringify([row]);
localStorage.ppdk_student_stars = JSON.stringify({ [studentId]: 3 });
assert.equal(d.getPendingRecords().length, 1);
await d.syncPendingRecords();
assert.equal(d.getResults()[0].syncStatus, 'SYNCED');
assert.equal(localStorage.ppdk_student_stars, JSON.stringify({ [studentId]: 3 }));
assert.equal((await getDoc(score)).data().studentId, studentId);
await denied(setDoc(score, payload));
assert.equal(d.saveResult(row), false);
assert.throws(() => d.saveResult({ ...row, accuracy: 1 }));
assert.equal(await d.syncPendingRecords(), 0);
assert.equal(JSON.parse(localStorage.ppdk_student_stars)[studentId], 3);
console.log('PASS legacy migration, server confirmation, immutable ID, duplicate and star checks');
online(false);
const offline = { ...row, recordId: 'off-' + id };
d.saveResult(offline);
await wait(100);
assert.equal(d.getPendingRecords().length, 1);
modules.delete('data');
const reloaded = load('./data');
assert.equal(reloaded.getPendingRecords().length, 1);
const stop = reloaded.watchQueue();
online(true);
window.dispatchEvent(new Event('online'));
for (let i = 0; i < 60 && reloaded.getPendingRecords().length; i++) await wait(100);
assert.equal(reloaded.getPendingRecords().length, 0);
stop();
reloaded.saveResult({ ...row, recordId: 'auto-' + id });
for (let i = 0; i < 60 && reloaded.getPendingRecords().length; i++) await wait(100);
assert.equal(reloaded.getPendingRecords().length, 0);
reloaded.saveResult({ ...row, recordId: 'bad-' + id, activityId: 'missing' });
const first = reloaded.syncPendingRecords();
reloaded.saveResult({ ...row, recordId: 'during-' + id });
await assert.rejects(first);
await assert.rejects(reloaded.syncPendingRecords());
assert.deepEqual(reloaded.getPendingRecords().map(r => r.recordId), ['bad-' + id]);
console.log('PASS offline, reload, reconnect, automatic save, partial failure and concurrent save');
// Interrupt the network indication while the first transaction is in flight.
reloaded.resetData();
const interrupted = { ...row, recordId: 'interrupted-' + id };
const retry = { ...row, recordId: 'retry-' + id };
reloaded.saveResult(interrupted);
reloaded.saveResult(retry);
const upload = cloud.uploadResult;
cloud.uploadResult = async (...args) => {
  await upload(...args);
  online(false);
};
await assert.rejects(reloaded.syncPendingRecords(), /interrupted/);
assert.equal(reloaded.getPendingRecords().length, 1);
cloud.uploadResult = upload;
online(true);
await reloaded.syncPendingRecords();
assert.equal(reloaded.getPendingRecords().length, 0);
console.log('PASS simulated mid-batch offline event and recovery');
reloaded.resetData();
assert((await getDoc(score)).exists());
const teacherEmail = await provision('teacher');
const report = await cloud.classroom('teacher');
assert.equal(report.results.filter(r => r.studentId === studentId).length, 6);
assert(report.students.some(s => s.id === studentId));
const secondApp = require('firebase/app').initializeApp(db.app.options, 'second-reader');
const secondAuth = require('firebase/auth').getAuth(secondApp);
require('firebase/auth').connectAuthEmulator(secondAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
const secondDb = require('firebase/firestore/lite').getFirestore(secondApp);
require('firebase/firestore/lite').connectFirestoreEmulator(secondDb, '127.0.0.1', 8080);
await signInWithEmailAndPassword(secondAuth, teacherEmail, password);
assert.equal((await getDoc(doc(secondDb, 'activityResults', id))).data().recordId, id);
assert.equal((await getDoc(doc(secondDb, 'students', studentId))).data().name, 'Updated');
console.log('PASS separate authenticated teacher client reads same profile and result');
await denied(setDoc(ref, { ...student, active: true, updatedAt: serverTimestamp(), revision: 3 }));
const accounts = load('./firebase');
for (const [role, email] of [['admin', admin], ['teacher', teacherEmail], ['student', studentEmail]]) {
  await accounts.logout();
  const account = await accounts.login(email, password, role);
  assert.equal(account.role, role);
  assert(accounts.canLinkGoogle());
  googleSubject = 'google-' + role + id;
  await accounts.linkGoogle();
  assert.equal(auth.currentUser.uid, account.uid);
  await accounts.logout();
  const linked = await accounts.loginWithGoogle(role);
  assert.equal(linked.uid, account.uid);
  assert.equal(linked.role, role);
  if (role === 'student') {
    await cloud.restoreLearner();
    assert.equal(cloud.cachedLearner().student.id, studentId);
    assert.equal((await getDoc(score)).data().studentId, studentId);
  }
  console.log('PASS password, linked Google emulator credential and UID for', role);
}
const pictures = load('./picture-roster');
const dashboard = load('./teacher-dashboard-data');
assert.deepEqual(pictures.pictureStudents(), []);
const other = report.students.find(s => s.id !== studentId);
const firstProfile = { ...other, name: 'Aina Nur', avatarUrl: '🦋' };
const secondProfile = { ...firstProfile, id: studentId, avatarUrl: '🦁' };
const third = { ...firstProfile, id: 'other-' + id, name: 'Lee' };
const checkList = students => pictures.saveDeviceRoster({ students, activities: [] }, 'all');
checkList([firstProfile, third]);
assert.equal(pictures.verifyPicture('  aINA   NUR ', '🦋').id, firstProfile.id);
assert.equal(pictures.verifyPicture('Aina Nur', '🦁'), null);
assert.equal(pictures.verifyPicture('Lee', '🦋').id, third.id);
assert.equal(pictures.verifyPicture('   ', '🦋'), null);
checkList([firstProfile, secondProfile, third]);
assert.equal(pictures.verifyPicture('Aina Nur', '🦁').id, secondProfile.id);
checkList([firstProfile, { ...secondProfile, name: 'AINA  NUR', avatarUrl: '🦋' }]);
assert.equal(pictures.verifyPicture('Aina Nur', '🦋'), null);
checkList([]);
assert.equal(pictures.verifyPicture('Aina Nur', '🦋'), null);
console.log('PASS name normalization, wrong picture, shared avatars, duplicate names, ambiguous pairs and removal');
pictures.saveDeviceRoster(report, [studentId, other.id]);
localStorage.setItem('ppdk_selected_student_id', other.id);
localStorage.setItem('ppdk_student_account_login_id', other.id);
await accounts.logout();
assert.equal(localStorage.getItem('ppdk_selected_student_id'), null);
assert.equal(localStorage.getItem('ppdk_student_account_login_id'), null);
online(false);
reloaded.setStudentStarTotal(studentId, 42);
const roster = pictures.pictureStudents();
assert.equal(roster.length, 2);
assert.equal(roster.find(s => s.id === studentId).totalStars, 42);
assert.equal(roster.find(s => s.id === other.id).totalStars, other.totalStars);
assert.equal(roster.find(s => s.id === other.id).name, other.name.trim());
assert.equal(roster.find(s => s.id === other.id).avatarUrl, other.avatarUrl);
const games = pictures.readDeviceRoster().activities;
dashboard.setActivityAssigned(studentId, row.activityId, true);
assert.deepEqual(dashboard.getStudentActivities(studentId, games).activities.map(a => a.id), [row.activityId]);
assert.equal(dashboard.getStudentActivities(other.id, games).activities.length, games.length);
reloaded.saveResult({ ...row, recordId: 'logout-' + id }, 'local');
assert.equal(reloaded.getPendingRecords()[0].studentId, studentId);
console.log('PASS offline picture subset, rewards, assignments, session cleanup and pending learner ID');
await accounts.logout();
assert.equal(cloud.cachedLearner(), null);
assert.equal(reloaded.getPendingRecords().length, 1);
await assert.rejects(accounts.loginWithGoogle('student'), /internet/);
online(true);
await assert.rejects(accounts.loginWithGoogle('teacher'), /selected role/);
assert.equal(auth.currentUser, null);
googleSubject = 'google-teacher' + id;
await assert.rejects(accounts.loginWithGoogle('admin'), /selected role/);
assert.equal(auth.currentUser, null);
googleSubject = 'unregistered-' + id;
await assert.rejects(accounts.loginWithGoogle('student'), /not registered/);
assert.equal(auth.currentUser, null);
await assert.rejects(accounts.linkGoogle());
for (const code of ['auth/popup-closed-by-user', 'auth/popup-blocked', 'auth/account-exists-with-different-credential']) {
  popupError = code;
  await assert.rejects(accounts.loginWithGoogle('teacher'), error => {
    assert(!accounts.signInMessage(error).includes('auth/'));
    return error.code === code;
  });
  assert.equal(auth.currentUser, null);
}
popupError = undefined;
console.log('PASS role mismatch, missing role, rejected link, offline, logout queue and simulated popup errors');
await signInWithEmailAndPassword(auth, admin, password);
assert.equal(await reloaded.syncPendingRecords(false), 0);
assert.equal(await reloaded.syncPendingRecords(true), 1);
assert.equal((await getDoc(doc(db, 'activityResults', 'logout-' + id))).data().studentId, studentId);
const legacyId = 'legacy-' + id;
pictures.saveDeviceRoster(await cloud.pictureClassroom(), 'all');
const legacy = await fetch('http://127.0.0.1:8080/v1/projects/demo-ppdk-usm/databases/(default)/documents/students/' + legacyId, {
  method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: {
    id: { stringValue: legacyId }, name: { stringValue: 'Aina' }, avatarUrl: { stringValue: '🦋' },
    active: { booleanValue: true }, totalStars: { integerValue: '6' },
  } }),
});
assert(legacy.ok);
await pictures.refreshBeforeSignOut();
assert.deepEqual(pictures.pictureStudents().find(s => s.id === legacyId),
  { id: legacyId, name: 'Aina', avatarUrl: '🦋', totalStars: 6 });
online(false);
await accounts.logout();
assert(pictures.pictureStudents().some(s => s.id === legacyId));
online(true);
await signInWithEmailAndPassword(auth, admin, password);
await cloud.changeProfile(student, 2, false);
const refreshed = await cloud.classroom('admin');
pictures.refreshDeviceRoster(refreshed);
assert(!pictures.pictureStudents().some(s => s.id === studentId));
assert.equal(pictures.pictureStudents().length, refreshed.students.length);
pictures.saveDeviceRoster(report, [studentId, other.id]);
console.log('PASS staff-only whole-class refresh, legacy emoji profile, offline cache and deactivation');
pictures.refreshDeviceRoster(await cloud.classroom('admin'));
assert.deepEqual(pictures.pictureStudents().map(s => s.id), [other.id]);
console.log('PASS manual administrator upload after reconnect and device revocation');
googleSubject = 'google-student' + id;
await assert.rejects(accounts.loginWithGoogle('student'), /missing or inactive/);
assert.equal(auth.currentUser, null);
await signInWithEmailAndPassword(auth, studentEmail, password);
await denied(getDoc(ref));
await signOut(auth);
await denied(getDocs(collection(db, 'activityResults')));
console.log('PASS reset isolation, teacher retrieval, teacher write denied, revocation, signed-out denial');
