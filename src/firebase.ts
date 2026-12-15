import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithPhoneNumber,
  linkWithPopup,
  PhoneAuthProvider,
  reauthenticateWithCredential,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updatePhoneNumber,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  endAt,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAt,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  clearDevice2FATrust,
  clearOwnerDevicePass,
  getOrCreateStableDeviceId,
  markDevice2FATrusted,
  saveOwnerDevicePass,
  unlockOwnerDeviceCredential,
} from './lib/deviceSecurity';
import type {
  AnswerOption,
  ChallengeDuelMeta,
  ExamStream,
  FocusDuelRecord,
  LeaderboardEntryRecord,
  PublicProfile,
  PublicTestRecord,
  PublicTestSummaryItem,
  QuestionSlide,
  TestAttemptRecord,
  TestChallengeRecord,
  TestSection,
  UserProfile,
  UserProgressRecord,
} from './types';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

const USERNAME_AUTH_DOMAIN = 'users.paper2cbt.app';
export const ADMIN_EMAILS = ['shivangswaraj@gmail.com', 'seemaseemakr.1989@gmail.com'];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export function isVerifiedAdminUser(user?: User | null): boolean {
  return Boolean(user && user.emailVerified && isAdminEmail(user.email));
}

export function isPendingAdminIdentity(user?: User | null, profile?: UserProfile | null): boolean {
  if (isAdminEmail(user?.email) || isAdminEmail(profile?.email)) return true;
  if (normalizeUsername(profile?.username || '') === 'shivangswaraj') return true;
  return false;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isInternalAuthEmail(email?: string | null): boolean {
  return Boolean(email && email.endsWith(`@${USERNAME_AUTH_DOMAIN}`));
}

export function usernameToAuthEmail(cleanUsername: string): string {
  return `${cleanUsername}@${USERNAME_AUTH_DOMAIN}`;
}

export function validateUsernameFormat(username: string): string | null {
  const clean = normalizeUsername(username);
  if (clean.length < 3 || clean.length > 30) {
    return 'Username must be 3 to 30 characters long.';
  }
  if (!/^[a-z0-9_]+$/.test(clean)) {
    return 'Username can only use lowercase letters (a-z), numbers (0-9), and underscores (_).';
  }
  return null;
}

function sanitizePhotoUrl(raw?: string | null): string {
  const v = (raw || '').trim();
  if (!v) return '';
  if (v.length > 24000) return '';
  if (v.startsWith('https://')) return v;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return '';
}

function toSafeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapDocToPublicProfile(id: string, d: Record<string, unknown>): PublicProfile {
  const recentTests = parseJsonSafe<PublicTestSummaryItem[]>(d.recentTestsJson, []);
  return {
    uid: (typeof d.uid === 'string' && d.uid) || id,
    username: typeof d.username === 'string' && d.username ? d.username : undefined,
    displayName: (typeof d.displayName === 'string' && d.displayName) || 'Aspirant',
    photoURL: typeof d.photoURL === 'string' && d.photoURL ? d.photoURL : undefined,
    avatarId: typeof d.avatarId === 'string' && d.avatarId ? d.avatarId : undefined,
    targetExam: typeof d.targetExam === 'string' && d.targetExam ? d.targetExam : undefined,
    seasonId: typeof d.seasonId === 'string' && d.seasonId ? d.seasonId : undefined,
    seasonXp: typeof d.seasonXp === 'number' ? d.seasonXp : 0,
    prevSeasonId: typeof d.prevSeasonId === 'string' && d.prevSeasonId ? d.prevSeasonId : undefined,
    prevSeasonXp: typeof d.prevSeasonXp === 'number' ? d.prevSeasonXp : 0,
    totalXp: typeof d.totalXp === 'number' ? d.totalXp : 0,
    streakDays: typeof d.streakDays === 'number' ? d.streakDays : 0,
    unlockedBadgeIds: Array.isArray(d.unlockedBadgeIds)
      ? d.unlockedBadgeIds.filter((x): x is string => typeof x === 'string')
      : [],
    testsCompletedTotal:
      typeof d.testsCompletedTotal === 'number' ? d.testsCompletedTotal : 0,
    recentTests: Array.isArray(recentTests) ? recentTests : [],
    updatedAtMs: d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined,
  };
}

export async function isUsernameAvailable(rawUsername: string): Promise<boolean> {
  const clean = normalizeUsername(rawUsername);
  if (validateUsernameFormat(clean) !== null) return false;
  const path = `usernames/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid || uid,
      username: d.username || undefined,
      displayName: d.displayName || 'Aspirant',
      email: d.email || '',
      emailVerified: Boolean(d.emailVerified),
      photoURL: d.photoURL || undefined,
      avatarId: d.avatarId || undefined,
      phone: d.phone || undefined,
      phoneVerified: Boolean(d.phoneVerified),
      address: d.address || undefined,
      targetExam: d.targetExam || undefined,
      twoFactorEnabled: Boolean(d.twoFactorEnabled),
      twoFactorSecret: typeof d.twoFactorSecret === 'string' ? d.twoFactorSecret : undefined,
      twoFactorBackupHashes: Array.isArray(d.twoFactorBackupHashes)
        ? d.twoFactorBackupHashes
        : undefined,
      trustedDeviceIds: Array.isArray(d.trustedDeviceIds) ? d.trustedDeviceIds : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const safeUid = toSafeId(uid);
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', safeUid));
    if (!snap.exists()) return null;
    return mapDocToPublicProfile(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function searchPublicProfiles(queryText: string): Promise<PublicProfile[]> {
  if (!auth.currentUser) return [];
  const path = 'publicProfiles';
  const cleanQ = queryText.trim().replace(/^@+/, '').toLowerCase();

  try {
    const byUid = new Map<string, PublicProfile>();

    // 1) Exact O(1) username lookup via usernames/{cleanQ}
    if (cleanQ && /^[a-z0-9_]{3,30}$/.test(cleanQ)) {
      try {
        const unameSnap = await getDoc(doc(db, 'usernames', cleanQ));
        if (unameSnap.exists()) {
          const ownerId = unameSnap.data()?.ownerId as string | undefined;
          if (ownerId) {
            const prof = await getPublicProfile(ownerId);
            if (prof) {
              byUid.set(prof.uid, prof);
            } else {
              byUid.set(ownerId, {
                uid: ownerId,
                username: cleanQ,
                displayName: `@${cleanQ}`,
              });
            }
          }
        }
      } catch {
        // ignore exact username lookup miss
      }

      // 2) Prefix query on username index
      try {
        const pq = query(
          collection(db, path),
          orderBy('username'),
          startAt(cleanQ),
          endAt(`${cleanQ}\uf8ff`),
          limit(30)
        );
        const pSnap = await getDocs(pq);
        for (const d of pSnap.docs) {
          const prof = mapDocToPublicProfile(d.id, d.data() as Record<string, unknown>);
          byUid.set(prof.uid, prof);
        }
      } catch {
        // index may not exist or field unset on some docs; broad query below handles it
      }
    }

    // 3) Broad list scan (up to 120 docs) for substring & displayName & empty query
    const broadSnap = await getDocs(query(collection(db, path), limit(120)));
    for (const d of broadSnap.docs) {
      const prof = mapDocToPublicProfile(d.id, d.data() as Record<string, unknown>);
      if (!byUid.has(prof.uid)) {
        if (!cleanQ) {
          byUid.set(prof.uid, prof);
        } else {
          const uMatch = (prof.username || '').toLowerCase().includes(cleanQ);
          const nMatch = prof.displayName.toLowerCase().includes(cleanQ);
          const eMatch = (prof.targetExam || '').toLowerCase().includes(cleanQ);
          if (uMatch || nMatch || eMatch) {
            byUid.set(prof.uid, prof);
          }
        }
      }
    }

    const results = Array.from(byUid.values());
    if (!cleanQ) {
      return results.sort((a, b) => (b.seasonXp ?? 0) - (a.seasonXp ?? 0));
    }

    return results.sort((a, b) => {
      const aU = (a.username || '').toLowerCase();
      const bU = (b.username || '').toLowerCase();
      const score = (u: string, name: string) => {
        if (u === cleanQ) return 4;
        if (u.startsWith(cleanQ)) return 3;
        if (name.toLowerCase().startsWith(cleanQ)) return 2;
        if (u.includes(cleanQ)) return 1;
        return 0;
      };
      return score(bU, b.displayName) - score(aU, a.displayName) || (b.seasonXp ?? 0) - (a.seasonXp ?? 0);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicProfilesMap(
  uids: string[]
): Promise<Record<string, PublicProfile>> {
  if (!auth.currentUser || uids.length === 0) return {};
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 25);
  const entries = await Promise.all(
    unique.map(async (uid) => {
      const prof = await getPublicProfile(uid);
      return [uid, prof] as const;
    })
  );
  const map: Record<string, PublicProfile> = {};
  for (const [uid, prof] of entries) {
    if (prof) map[uid] = prof;
  }
  return map;
}

function serializeRecentTests(items?: PublicTestSummaryItem[]): string {
  if (!items || items.length === 0) return '[]';
  const clean = items.slice(0, 25).map((item) => ({
    id: toSafeId(item.id),
    testTitle: (item.testTitle || 'Mock Test').slice(0, 100),
    score: Number(item.score) || 0,
    maxScore: Number(item.maxScore) || 0,
    accuracyPercent: Number(item.accuracyPercent) || 0,
    totalQuestions: Math.max(1, Math.round(item.totalQuestions || 1)),
    totalTimeSec: Math.max(0, Math.round(item.totalTimeSec || 0)),
    ...(item.stream ? { stream: item.stream } : {}),
    ...(item.publicTestId ? { publicTestId: toSafeId(item.publicTestId) } : {}),
    ...(item.challengeId ? { challengeId: toSafeId(item.challengeId) } : {}),
    createdAtMs: Number(item.createdAtMs) || Date.now(),
  }));

  let sliced = clean;
  let json = JSON.stringify(sliced);
  while (json.length > 11500 && sliced.length > 1) {
    sliced = sliced.slice(0, sliced.length - 1);
    json = JSON.stringify(sliced);
  }
  return json.slice(0, 12000);
}

export async function syncPublicProfile(
  uid: string,
  payload: {
    username?: string;
    displayName: string;
    photoURL?: string;
    avatarId?: string;
    targetExam?: string;
    seasonId?: string;
    seasonXp?: number;
    prevSeasonId?: string;
    prevSeasonXp?: number;
    totalXp?: number;
    streakDays?: number;
    unlockedBadgeIds?: string[];
    testsCompletedTotal?: number;
    recentTests?: PublicTestSummaryItem[];
  }
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const cleanName = (payload.displayName.trim() || 'Aspirant').slice(0, 80);
  const cleanPhoto = sanitizePhotoUrl(payload.photoURL);
  const cleanAvatar = (payload.avatarId || '').trim().slice(0, 30);
  const cleanUsername = payload.username ? normalizeUsername(payload.username) : undefined;

  const docData: Record<string, unknown> = {
    uid,
    displayName: cleanName,
    updatedAt: serverTimestamp(),
  };

  if (cleanUsername && validateUsernameFormat(cleanUsername) === null) {
    docData.username = cleanUsername;
  }
  if (payload.photoURL !== undefined) {
    docData.photoURL = cleanPhoto;
  }
  if (cleanAvatar) {
    docData.avatarId = cleanAvatar;
  }
  if (payload.targetExam !== undefined) {
    docData.targetExam = payload.targetExam.trim().slice(0, 60);
  }
  if (payload.seasonId !== undefined) {
    docData.seasonId = payload.seasonId.slice(0, 24);
  }
  if (typeof payload.seasonXp === 'number') {
    docData.seasonXp = Math.max(0, Math.min(1000000, Math.round(payload.seasonXp)));
  }
  if (payload.prevSeasonId !== undefined) {
    docData.prevSeasonId = payload.prevSeasonId.slice(0, 24);
  }
  if (typeof payload.prevSeasonXp === 'number') {
    docData.prevSeasonXp = Math.max(0, Math.min(1000000, Math.round(payload.prevSeasonXp)));
  }
  if (typeof payload.totalXp === 'number') {
    docData.totalXp = Math.max(0, Math.min(1000000, Math.round(payload.totalXp)));
  }
  if (typeof payload.streakDays === 'number') {
    docData.streakDays = Math.max(0, Math.min(3650, Math.round(payload.streakDays)));
  }
  if (Array.isArray(payload.unlockedBadgeIds)) {
    docData.unlockedBadgeIds = payload.unlockedBadgeIds
      .filter((x): x is string => typeof x === 'string')
      .slice(0, 30);
  }
  if (typeof payload.testsCompletedTotal === 'number') {
    docData.testsCompletedTotal = Math.max(0, Math.min(5000, Math.round(payload.testsCompletedTotal)));
  }
  if (Array.isArray(payload.recentTests)) {
    docData.recentTestsJson = serializeRecentTests(payload.recentTests);
  }

  await setDoc(doc(db, 'publicProfiles', uid), docData, { merge: true });
}

export async function claimUniqueUsername(
  user: User,
  rawUsername: string,
  displayNameOverride?: string
): Promise<UserProfile> {
  const clean = normalizeUsername(rawUsername);
  const formatErr = validateUsernameFormat(clean);
  if (formatErr) throw new Error(formatErr);

  const userRef = doc(db, 'users', user.uid);
  const publicRef = doc(db, 'publicProfiles', user.uid);
  const usernameRef = doc(db, 'usernames', clean);

  const displayName = (displayNameOverride || user.displayName || clean).slice(0, 80);
  const email = (user.email || usernameToAuthEmail(clean)).slice(0, 160);
  const photoURL = sanitizePhotoUrl(user.photoURL);

  try {
    await runTransaction(db, async (tx) => {
      const unameSnap = await tx.get(usernameRef);
      if (unameSnap.exists() && unameSnap.data()?.ownerId !== user.uid) {
        throw new Error(`Username "@${clean}" is already taken. Please choose another.`);
      }

      const userSnap = await tx.get(userRef);
      const oldUsername = userSnap.exists()
        ? (userSnap.data()?.username as string | undefined)
        : undefined;

      if (oldUsername && oldUsername !== clean) {
        tx.delete(doc(db, 'usernames', oldUsername));
      }

      if (!unameSnap.exists()) {
        tx.set(usernameRef, {
          username: clean,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (!userSnap.exists()) {
        tx.set(userRef, {
          uid: user.uid,
          username: clean,
          displayName,
          email,
          emailVerified: Boolean(user.emailVerified && !isInternalAuthEmail(email)),
          avatarId: 'focus_cat',
          ...(photoURL ? { photoURL } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(userRef, {
          username: clean,
          displayName,
          email,
          emailVerified: Boolean(user.emailVerified && !isInternalAuthEmail(email)),
          ...(photoURL ? { photoURL } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(
        publicRef,
        {
          uid: user.uid,
          username: clean,
          displayName,
          avatarId: userSnap.exists() ? userSnap.data()?.avatarId || 'focus_cat' : 'focus_cat',
          ...(photoURL ? { photoURL } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    await updateProfile(user, { displayName }).catch(() => undefined);
    const refreshed = await getUserProfile(user.uid);
    return (
      refreshed || {
        uid: user.uid,
        username: clean,
        displayName,
        email,
        emailVerified: Boolean(user.emailVerified && !isInternalAuthEmail(email)),
        photoURL: photoURL || undefined,
        avatarId: 'focus_cat',
      }
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `usernames/${clean}`);
  }
}

export async function updateMyProfile(
  user: User,
  updates: {
    displayName: string;
    username: string;
    photoURL?: string;
    avatarId?: string;
    phone?: string;
    address?: string;
    targetExam?: string;
  }
): Promise<UserProfile> {
  const cleanName = updates.displayName.trim().slice(0, 80);
  if (!cleanName) throw new Error('Full Name cannot be empty.');

  const cleanUsername = normalizeUsername(updates.username);
  const fmtErr = validateUsernameFormat(cleanUsername);
  if (fmtErr) throw new Error(fmtErr);

  const cleanPhoto = sanitizePhotoUrl(updates.photoURL);
  const cleanAvatar = (updates.avatarId || '').trim().slice(0, 30);
  const cleanPhone = (updates.phone || '').trim().slice(0, 20);
  const cleanAddress = (updates.address || '').trim().slice(0, 200);
  const cleanTargetExam = (updates.targetExam || '').trim().slice(0, 60);

  const userRef = doc(db, 'users', user.uid);
  const publicRef = doc(db, 'publicProfiles', user.uid);
  const usernameRef = doc(db, 'usernames', cleanUsername);

  try {
    await runTransaction(db, async (tx) => {
      const unameSnap = await tx.get(usernameRef);
      if (unameSnap.exists() && unameSnap.data()?.ownerId !== user.uid) {
        throw new Error(`Username "@${cleanUsername}" is already taken.`);
      }

      const userSnap = await tx.get(userRef);
      const oldData = userSnap.exists() ? userSnap.data() : undefined;
      const oldUsername = oldData?.username as string | undefined;

      if (oldUsername && oldUsername !== cleanUsername) {
        tx.delete(doc(db, 'usernames', oldUsername));
      }

      if (!unameSnap.exists()) {
        tx.set(usernameRef, {
          username: cleanUsername,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      const email = ((oldData?.email as string | undefined) || user.email || usernameToAuthEmail(cleanUsername)).slice(0, 160);
      const phoneChanged = cleanPhone !== (oldData?.phone || '');

      if (!userSnap.exists()) {
        tx.set(userRef, {
          uid: user.uid,
          username: cleanUsername,
          displayName: cleanName,
          email,
          emailVerified: Boolean(user.emailVerified && !isInternalAuthEmail(email)),
          photoURL: cleanPhoto,
          avatarId: cleanAvatar || 'focus_cat',
          phone: cleanPhone,
          phoneVerified: false,
          address: cleanAddress,
          targetExam: cleanTargetExam,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(userRef, {
          username: cleanUsername,
          displayName: cleanName,
          photoURL: cleanPhoto,
          avatarId: cleanAvatar || 'focus_cat',
          phone: cleanPhone,
          ...(phoneChanged ? { phoneVerified: false } : {}),
          address: cleanAddress,
          targetExam: cleanTargetExam,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(
        publicRef,
        {
          uid: user.uid,
          username: cleanUsername,
          displayName: cleanName,
          photoURL: cleanPhoto,
          avatarId: cleanAvatar || 'focus_cat',
          targetExam: cleanTargetExam,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    await updateProfile(user, { displayName: cleanName }).catch(() => undefined);
    const refreshed = await getUserProfile(user.uid);
    if (!refreshed) throw new Error('Profile updated but unable to refresh.');
    return refreshed;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function signUpInstagramOrEmail(params: {
  username: string;
  password: string;
  fullName?: string;
  email?: string;
  trustOwnerDevice?: boolean;
}): Promise<{ user: User; profile: UserProfile; verificationSent: boolean }> {
  const cleanUsername = normalizeUsername(params.username);
  const formatErr = validateUsernameFormat(cleanUsername);
  if (formatErr) throw new Error(formatErr);

  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const trimmedEmail = (params.email || '').trim();
  const hasRealEmail = trimmedEmail.length > 0;
  if (hasRealEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    throw new Error('Please enter a valid Email ID or leave Email blank for username-only login.');
  }

  const available = await isUsernameAvailable(cleanUsername);
  if (!available) {
    throw new Error(`Username "@${cleanUsername}" is already taken. Try a different one.`);
  }

  const authEmail = hasRealEmail ? trimmedEmail : usernameToAuthEmail(cleanUsername);
  const displayName = (params.fullName?.trim() || cleanUsername).slice(0, 80);

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, authEmail, params.password);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Email/Password login is not turned on in Firebase Console yet. Enable Email/Password under Authentication → Sign-in method, or use Continue with Google.'
      );
    }
    if (code === 'auth/email-already-in-use') {
      throw new Error('This Email ID is already registered. Please switch to Sign In.');
    }
    throw err;
  }

  try {
    const profile = await claimUniqueUsername(cred.user, cleanUsername, displayName);
    let verificationSent = false;
    if (hasRealEmail) {
      const actionSettings =
        typeof window !== 'undefined'
          ? { url: window.location.origin, handleCodeInApp: false }
          : undefined;
      await sendEmailVerification(cred.user, actionSettings)
        .then(() => {
          verificationSent = true;
        })
        .catch(() => undefined);
    }
    if (params.trustOwnerDevice !== false) {
      const deviceId = getOrCreateStableDeviceId();
      await saveOwnerDevicePass({
        uid: cred.user.uid,
        username: profile.username,
        displayName: profile.displayName,
        authEmail,
        method: 'password',
        password: params.password,
      }).catch(() => undefined);
      await updateDoc(doc(db, 'users', cred.user.uid), {
        trustedDeviceIds: [deviceId],
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    return { user: cred.user, profile, verificationSent };
  } catch (err) {
    await cred.user.delete().catch(() => undefined);
    throw err;
  }
}

export async function signInWithUsernameOrEmail(
  identifier: string,
  password: string,
  trustOwnerDevice = true
): Promise<User> {
  const raw = identifier.trim();
  if (!raw) throw new Error('Enter your @username or Email ID.');

  const isEmailInput = raw.includes('@') && !raw.startsWith('@');
  const cleanHandle = normalizeUsername(raw);
  const loginEmail = isEmailInput ? raw : usernameToAuthEmail(cleanHandle);

  try {
    const cred = await signInWithEmailAndPassword(auth, loginEmail, password);
    if (trustOwnerDevice) {
      const prof = await getUserProfile(cred.user.uid).catch(() => null);
      await saveOwnerDevicePass({
        uid: cred.user.uid,
        username: prof?.username || (!isEmailInput ? cleanHandle : undefined),
        displayName: prof?.displayName || cred.user.displayName || 'Aspirant',
        authEmail: cred.user.email || loginEmail,
        method: 'password',
        password,
      }).catch(() => undefined);
    }
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Email/Password sign-in is not turned on in Firebase Console yet. Enable Email/Password under Authentication → Sign-in method, or use Continue with Google.'
      );
    }
    if (!isEmailInput) {
      const taken = await getDoc(doc(db, 'usernames', cleanHandle)).catch(() => null);
      if (taken?.exists()) {
        throw new Error(
          `@${cleanHandle} is linked with a personal Email or Google account. Please sign in using your Email ID or Continue with Google.`
        );
      }
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      throw new Error('Incorrect username/email or password.');
    }
    throw err;
  }
}

export async function recoverViaOwnerDevice(newPassword?: string): Promise<User> {
  const unlocked = await unlockOwnerDeviceCredential();
  if (!unlocked) {
    throw new Error('No Owner Device vault found on this browser.');
  }

  let signedInUser: User;
  if (unlocked.method === 'google') {
    const result = await signInWithPopup(auth, googleProvider);
    signedInUser = result.user;
  } else {
    if (!unlocked.password) {
      throw new Error('Owner Device key missing. Please sign in with your password or Email.');
    }
    const cred = await signInWithEmailAndPassword(auth, unlocked.authEmail, unlocked.password);
    signedInUser = cred.user;
    if (newPassword) {
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }
      await updatePassword(signedInUser, newPassword);
      await saveOwnerDevicePass({
        uid: signedInUser.uid,
        username: unlocked.username,
        displayName: unlocked.displayName,
        authEmail: unlocked.authEmail,
        method: 'password',
        password: newPassword,
      }).catch(() => undefined);
    }
  }
  return signedInUser;
}

export async function changeAccountPassword(params: {
  currentPassword?: string;
  newPassword: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  if (params.newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  if (!hasPasswordProvider || !user.email) {
    throw new Error('Your account uses Google Sign-In, so password is managed by Google.');
  }

  let secretToReauth = params.currentPassword?.trim() || '';
  if (!secretToReauth) {
    const unlocked = await unlockOwnerDeviceCredential().catch(() => null);
    if (unlocked?.uid === user.uid && unlocked.password) {
      secretToReauth = unlocked.password;
    }
  }

  if (secretToReauth) {
    const credential = EmailAuthProvider.credential(user.email, secretToReauth);
    await reauthenticateWithCredential(user, credential);
  }

  try {
    await updatePassword(user, params.newPassword);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/requires-recent-login') {
      throw new Error('Please enter your current password to confirm this change.');
    }
    throw err;
  }

  const prof = await getUserProfile(user.uid).catch(() => null);
  await saveOwnerDevicePass({
    uid: user.uid,
    username: prof?.username,
    displayName: prof?.displayName || user.displayName || 'Aspirant',
    authEmail: user.email,
    method: 'password',
    password: params.newPassword,
  }).catch(() => undefined);
}

export async function registerThisBrowserAsOwnerDevice(user: User, password?: string): Promise<string[]> {
  const deviceId = getOrCreateStableDeviceId();
  const prof = await getUserProfile(user.uid).catch(() => null);
  const usesPassword = user.providerData.some((p) => p.providerId === 'password');

  if (usesPassword && !password) {
    throw new Error('Enter your account password once to lock this browser as your Owner Device.');
  }

  if (usesPassword && password && user.email) {
    const cred = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, cred);
    await saveOwnerDevicePass({
      uid: user.uid,
      username: prof?.username,
      displayName: prof?.displayName || user.displayName || 'Aspirant',
      authEmail: user.email,
      method: 'password',
      password,
    });
  } else {
    await saveOwnerDevicePass({
      uid: user.uid,
      username: prof?.username,
      displayName: prof?.displayName || user.displayName || 'Aspirant',
      authEmail: user.email || '',
      method: 'google',
    });
  }

  const existing = prof?.trustedDeviceIds || [];
  const nextTrusted = Array.from(new Set([...existing, deviceId])).slice(-10);
  await updateDoc(doc(db, 'users', user.uid), {
    trustedDeviceIds: nextTrusted,
    updatedAt: serverTimestamp(),
  });
  await markDevice2FATrusted(user.uid);
  return nextTrusted;
}

export async function revokeAllTrustedDevicesForUser(uid: string): Promise<void> {
  await clearOwnerDevicePass();
  await clearDevice2FATrust(uid);
  await updateDoc(doc(db, 'users', uid), {
    trustedDeviceIds: [],
    updatedAt: serverTimestamp(),
  });
}

export async function enableTwoFactorAuth(params: {
  uid: string;
  secret: string;
  backupHashes: string[];
  trustCurrentDevice: boolean;
  existingTrustedIds?: string[];
}): Promise<string[]> {
  const deviceId = getOrCreateStableDeviceId();
  const nextTrusted = params.trustCurrentDevice
    ? Array.from(new Set([...(params.existingTrustedIds || []), deviceId])).slice(-10)
    : params.existingTrustedIds || [];

  await updateDoc(doc(db, 'users', params.uid), {
    twoFactorEnabled: true,
    twoFactorSecret: params.secret.slice(0, 128),
    twoFactorBackupHashes: params.backupHashes.slice(0, 12),
    trustedDeviceIds: nextTrusted,
    updatedAt: serverTimestamp(),
  });

  if (params.trustCurrentDevice) {
    await markDevice2FATrusted(params.uid);
  }
  return nextTrusted;
}

export async function disableTwoFactorAuth(uid: string): Promise<void> {
  await clearDevice2FATrust(uid);
  await updateDoc(doc(db, 'users', uid), {
    twoFactorEnabled: false,
    twoFactorSecret: '',
    twoFactorBackupHashes: [],
    updatedAt: serverTimestamp(),
  });
}

export async function trustCurrentDeviceFor2FA(
  uid: string,
  existingTrustedIds?: string[]
): Promise<string[]> {
  const deviceId = await markDevice2FATrusted(uid);
  const nextTrusted = Array.from(new Set([...(existingTrustedIds || []), deviceId])).slice(-10);
  await updateDoc(doc(db, 'users', uid), {
    trustedDeviceIds: nextTrusted,
    updatedAt: serverTimestamp(),
  });
  return nextTrusted;
}

export async function consumeTwoFactorBackupCode(
  uid: string,
  matchedHash: string,
  currentHashes: string[]
): Promise<string[]> {
  const remaining = currentHashes.filter((h) => h !== matchedHash);
  await updateDoc(doc(db, 'users', uid), {
    twoFactorBackupHashes: remaining,
    updatedAt: serverTimestamp(),
  });
  return remaining;
}

export async function sendPasswordResetForEmail(rawEmail: string): Promise<void> {
  const email = rawEmail.trim();
  if (!email || !email.includes('@')) {
    throw new Error('Enter the Email ID linked to your account first.');
  }
  await sendPasswordResetEmail(auth, email);
}

async function tryAutoReauthenticateCurrentUser(user: User): Promise<boolean> {
  try {
    const unlocked = await unlockOwnerDeviceCredential();
    if (unlocked?.uid === user.uid && unlocked.method === 'password' && unlocked.password && user.email) {
      const cred = EmailAuthProvider.credential(user.email, unlocked.password);
      await reauthenticateWithCredential(user, cred);
      return true;
    }
  } catch {
    // ignore reauth miss
  }
  return false;
}

function mapEmailVerificationError(err: unknown): Error {
  const code = (err as { code?: string })?.code;
  if (code === 'auth/too-many-requests') {
    return new Error(
      'Too many verification requests were sent recently. Please wait 2–5 minutes (check your Inbox & Spam for earlier links), or click "Verify Instantly with Google".'
    );
  }
  if (code === 'auth/requires-recent-login') {
    return new Error(
      'Security check required: please sign out and sign in again once before changing or verifying a new email.'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error(
      'This email is already linked to another Paper2CBT account. Sign in with that email or Continue with Google.'
    );
  }
  if (code === 'auth/invalid-email') {
    return new Error('Please enter a valid Email address.');
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Email update before verification is disabled in Firebase Console. Enable Email/Password & Email Enumeration Protection settings or verify with Google.'
    );
  }
  return err instanceof Error ? err : new Error('Could not send email verification link.');
}

export async function triggerRealEmailVerification(newRealEmail?: string): Promise<string> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in required.');

  await current.reload().catch(() => undefined);

  const targetEmail = (newRealEmail || '').trim();
  const currentEmail = (current.email || '').trim();
  const actionSettings =
    typeof window !== 'undefined'
      ? { url: window.location.origin, handleCodeInApp: false }
      : undefined;

  // Already verified on current email! Sync immediately.
  if (
    current.emailVerified &&
    !isInternalAuthEmail(currentEmail) &&
    (!targetEmail || targetEmail.toLowerCase() === currentEmail.toLowerCase())
  ) {
    await updateDoc(doc(db, 'users', current.uid), {
      email: currentEmail.slice(0, 160),
      emailVerified: true,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    return `Email ${currentEmail} is already verified!`;
  }

  try {
    if (targetEmail && targetEmail.toLowerCase() !== currentEmail.toLowerCase()) {
      try {
        await verifyBeforeUpdateEmail(current, targetEmail, actionSettings);
      } catch (innerErr) {
        const innerCode = (innerErr as { code?: string })?.code;
        if (innerCode === 'auth/requires-recent-login') {
          const ok = await tryAutoReauthenticateCurrentUser(current);
          if (ok) {
            await verifyBeforeUpdateEmail(current, targetEmail, actionSettings);
          } else {
            throw innerErr;
          }
        } else {
          throw innerErr;
        }
      }
      return `Verification link sent to ${targetEmail}. Open the link in your inbox (or Spam) and tap "Check".`;
    }

    if (!currentEmail || isInternalAuthEmail(currentEmail)) {
      throw new Error('Enter your real Email ID first so we can send a verification link.');
    }

    await sendEmailVerification(current, actionSettings);
    return `Verification link sent to ${currentEmail}. Open the link in your inbox (or Spam) then tap "Check".`;
  } catch (err) {
    throw mapEmailVerificationError(err);
  }
}

export async function instantVerifyEmailViaGoogle(): Promise<{ user: User; message: string }> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in required.');
  try {
    const res = await linkWithPopup(current, googleProvider);
    await res.user.reload().catch(() => undefined);
    const verifiedEmail = (res.user.email || current.email || '').slice(0, 160);
    await updateDoc(doc(db, 'users', res.user.uid), {
      ...(verifiedEmail ? { email: verifiedEmail } : {}),
      emailVerified: Boolean(res.user.emailVerified),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    return {
      user: res.user,
      message: res.user.emailVerified
        ? `Verified via Google (${verifiedEmail})!`
        : 'Google account linked.',
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/provider-already-linked') {
      const res = await signInWithPopup(auth, googleProvider);
      await res.user.reload().catch(() => undefined);
      await updateDoc(doc(db, 'users', res.user.uid), {
        email: (res.user.email || '').slice(0, 160),
        emailVerified: Boolean(res.user.emailVerified),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      return {
        user: res.user,
        message: `Synced verified Google email (${res.user.email})!`,
      };
    }
    if (code === 'auth/credential-already-in-use') {
      throw new Error(
        'That Google account is already linked to another login. Sign out and use "Continue with Google" to open that account directly.'
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google verification popup was closed.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup blocked by browser. Allow popups for this site and retry.');
    }
    throw err;
  }
}

export async function reloadAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  const u = auth.currentUser;
  if (u.emailVerified && u.email && !isInternalAuthEmail(u.email)) {
    await updateDoc(doc(db, 'users', u.uid), {
      email: u.email.slice(0, 160),
      emailVerified: true,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
  return u;
}

// --- Real Firebase Phone OTP Verification ---
let activePhoneRecaptcha: RecaptchaVerifier | null = null;

export interface PendingPhoneVerification {
  normalizedPhone: string;
  confirm: (otpCode: string) => Promise<void>;
}

export function normalizePhoneE164(raw: string): string {
  const trimmed = raw.trim().replace(/[\s\-()]/g, '');
  if (!trimmed) {
    throw new Error('Please enter a phone number.');
  }
  if (trimmed.startsWith('+')) {
    if (!/^\+[1-9]\d{7,14}$/.test(trimmed)) {
      throw new Error('Enter phone number in international format, e.g. +919876543210.');
    }
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  throw new Error('Enter a valid 10-digit mobile number or include country code like +91...');
}

export function clearPhoneRecaptcha(): void {
  if (activePhoneRecaptcha) {
    try {
      activePhoneRecaptcha.clear();
    } catch {
      // ignore cleanup error
    }
    activePhoneRecaptcha = null;
  }
}

export async function sendPhoneVerificationOtp(
  rawPhone: string,
  containerId: string
): Promise<PendingPhoneVerification> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in required.');
  const normalizedPhone = normalizePhoneE164(rawPhone);

  clearPhoneRecaptcha();
  const container = typeof document !== 'undefined' ? document.getElementById(containerId) : null;
  if (!container) {
    throw new Error('Verification widget container missing. Please reopen Profile and try again.');
  }
  container.innerHTML = '';

  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  activePhoneRecaptcha = verifier;

  try {
    const confirmationResult = await linkWithPhoneNumber(current, normalizedPhone, verifier);
    return {
      normalizedPhone,
      confirm: async (otpCode: string) => {
        await confirmationResult.confirm(otpCode.trim());
      },
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/provider-already-linked') {
      try {
        const provider = new PhoneAuthProvider(auth);
        const verificationId = await provider.verifyPhoneNumber(normalizedPhone, verifier);
        return {
          normalizedPhone,
          confirm: async (otpCode: string) => {
            const cred = PhoneAuthProvider.credential(verificationId, otpCode.trim());
            await updatePhoneNumber(current, cred);
          },
        };
      } catch (innerErr) {
        clearPhoneRecaptcha();
        throw mapPhoneAuthError(innerErr);
      }
    }
    clearPhoneRecaptcha();
    throw mapPhoneAuthError(err);
  }
}

function mapPhoneAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code;
  if (code === 'auth/operation-not-allowed' || code === 'auth/billing-not-enabled') {
    return new Error(
      'SMS OTP requires Firebase Console → Authentication → Sign-in method → Phone enabled (note: Firebase live SMS requires Blaze plan or Console Test Phone Numbers).'
    );
  }
  if (code === 'auth/too-many-requests' || code === 'auth/quota-exceeded') {
    return new Error('SMS quota or rate limit reached temporarily. Please try again after a few minutes.');
  }
  if (code === 'auth/credential-already-in-use' || code === 'auth/phone-number-already-exists') {
    return new Error('This phone number is already verified on another account.');
  }
  if (code === 'auth/invalid-phone-number') {
    return new Error('Invalid phone number format. Include country code like +919876543210.');
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/unauthorized-domain') {
    return new Error(
      'Domain not authorized for Phone reCAPTCHA. Add this domain under Firebase Console → Auth → Settings → Authorized domains.'
    );
  }
  if (code === 'auth/requires-recent-login') {
    return new Error('Security check: please sign out and sign in once, then verify your phone number.');
  }
  return err instanceof Error ? err : new Error('Unable to send phone OTP.');
}

export async function confirmPhoneVerificationOtp(
  pending: PendingPhoneVerification,
  otpCode: string
): Promise<UserProfile | null> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in required.');
  const cleanOtp = otpCode.trim();
  if (!/^\d{4,8}$/.test(cleanOtp)) {
    throw new Error('Enter the 6-digit SMS verification code.');
  }
  try {
    await pending.confirm(cleanOtp);
    clearPhoneRecaptcha();
    await current.reload().catch(() => undefined);
    await updateDoc(doc(db, 'users', current.uid), {
      phone: pending.normalizedPhone.slice(0, 20),
      phoneVerified: true,
      updatedAt: serverTimestamp(),
    });
    return getUserProfile(current.uid);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/invalid-verification-code') {
      throw new Error('Incorrect OTP code. Double-check the SMS and try again.');
    }
    if (code === 'auth/code-expired') {
      throw new Error('OTP code expired. Tap "Send OTP" to request a fresh code.');
    }
    throw err instanceof Error ? err : new Error('Phone verification failed.');
  }
}

export async function signInWithGoogle(trustOwnerDevice = true): Promise<User> {
  let result;
  try {
    result = await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Domain "${host}" is not authorized in Firebase Console yet. Add "${host}" under Authentication → Settings → Authorized domains.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Sign-in popup was blocked by your browser. Please allow popups and try again.');
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google Sign-In was cancelled before finishing.');
    }
    throw err;
  }
  await upsertUserProfile(result.user);
  if (trustOwnerDevice) {
    const prof = await getUserProfile(result.user.uid).catch(() => null);
    await saveOwnerDevicePass({
      uid: result.user.uid,
      username: prof?.username,
      displayName: prof?.displayName || result.user.displayName || 'Aspirant',
      authEmail: result.user.email || '',
      method: 'google',
    }).catch(() => undefined);
  }
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || 'Aspirant').slice(0, 80);
  const email = (user.email || 'user@paper2cbt.app').slice(0, 160);
  const emailVerified = Boolean(user.emailVerified && !isInternalAuthEmail(email));
  const photoURL = sanitizePhotoUrl(user.photoURL);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        emailVerified,
        avatarId: 'focus_cat',
        ...(photoURL ? { photoURL } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await syncPublicProfile(user.uid, {
        displayName,
        photoURL,
        avatarId: 'focus_cat',
      });
    } else {
      const existingData = existingSnap.data();
      if (emailVerified && (!existingData.emailVerified || existingData.email !== email)) {
        await updateDoc(ref, {
          email,
          emailVerified: true,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      await syncPublicProfile(user.uid, {
        username: existingData.username,
        displayName: existingData.displayName || displayName,
        photoURL: existingData.photoURL || photoURL,
        avatarId: existingData.avatarId || 'focus_cat',
        ...(existingData.targetExam ? { targetExam: existingData.targetExam } : {}),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function serializeSectionsJson(sections?: TestSection[]): string | undefined {
  if (!sections || sections.length === 0) return undefined;
  const clean = sections.slice(0, 40).map((s) => ({
    id: (s.id || '').slice(0, 40),
    name: (s.name || 'Section').slice(0, 60),
    startQuestion: Math.max(1, Math.round(s.startQuestion)),
    endQuestion: Math.max(1, Math.round(s.endQuestion)),
  }));
  const json = JSON.stringify(clean);
  return json.length <= 8000 ? json : undefined;
}

function serializeChallengeMetaJson(meta?: ChallengeDuelMeta): string | undefined {
  if (!meta) return undefined;
  const json = JSON.stringify({
    challengeId: toSafeId(meta.challengeId),
    challengerUid: toSafeId(meta.challengerUid),
    challengerName: (meta.challengerName || 'Aspirant').slice(0, 80),
    challengerScore: Number(meta.challengerScore) || 0,
    challengerMaxScore: Number(meta.challengerMaxScore) || 0,
    challengerAccuracyPercent: Number(meta.challengerAccuracyPercent) || 0,
    challengerTimeSec: Math.max(0, Math.round(meta.challengerTimeSec || 0)),
  });
  return json.length <= 1500 ? json : undefined;
}

export async function saveTestAttemptToCloud(attempt: TestAttemptRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = toSafeId(attempt.id);
  const path = `testAttempts/${id}`;
  const sectionsJson = serializeSectionsJson(attempt.sections);
  const challengeMetaJson = serializeChallengeMetaJson(attempt.challengeMeta);
  try {
    await setDoc(doc(db, 'testAttempts', id), {
      id,
      ownerId: uid,
      testTitle: attempt.testTitle.slice(0, 120),
      pdfFileName: attempt.pdfFileName.slice(0, 160),
      totalQuestions: Math.max(1, Math.min(300, Math.round(attempt.totalQuestions))),
      durationMinutes: Math.max(1, Math.min(600, Math.round(attempt.durationMinutes))),
      marksCorrect: Math.max(0, Math.min(100, attempt.marksCorrect)),
      marksNegative: Math.max(0, Math.min(100, attempt.marksNegative)),
      ...(sectionsJson ? { sectionsJson } : {}),
      ...(attempt.publicTestId ? { publicTestId: toSafeId(attempt.publicTestId) } : {}),
      ...(attempt.stream ? { stream: attempt.stream.slice(0, 30) } : {}),
      ...(attempt.challengeId ? { challengeId: toSafeId(attempt.challengeId) } : {}),
      ...(challengeMetaJson ? { challengeMetaJson } : {}),
      status: attempt.status,
      answers: attempt.answers.slice(0, 300),
      markedForReview: attempt.markedForReview.slice(0, 300),
      timePerQuestionSec: attempt.timePerQuestionSec.slice(0, 300),
      answerKey: attempt.answerKey.slice(0, 300),
      attemptedCount: Math.round(attempt.attemptedCount),
      correctCount: Math.round(attempt.correctCount),
      wrongCount: Math.round(attempt.wrongCount),
      unattemptedCount: Math.round(attempt.unattemptedCount),
      score: attempt.score,
      maxScore: attempt.maxScore,
      accuracyPercent: attempt.accuracyPercent,
      totalTimeSec: Math.round(attempt.totalTimeSec),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTestAttemptGradingInCloud(attempt: TestAttemptRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = toSafeId(attempt.id);
  const path = `testAttempts/${id}`;
  try {
    await updateDoc(doc(db, 'testAttempts', id), {
      status: 'completed',
      answerKey: attempt.answerKey.slice(0, 300),
      attemptedCount: Math.round(attempt.attemptedCount),
      correctCount: Math.round(attempt.correctCount),
      wrongCount: Math.round(attempt.wrongCount),
      unattemptedCount: Math.round(attempt.unattemptedCount),
      score: attempt.score,
      maxScore: attempt.maxScore,
      accuracyPercent: attempt.accuracyPercent,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserAttemptsFromCloud(uid: string): Promise<TestAttemptRecord[]> {
  const path = 'testAttempts';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtMs =
        data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
      const updatedAtMs =
        data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtMs;
      const parsedSections = parseJsonSafe<TestSection[]>(data.sectionsJson, []);
      const parsedChallengeMeta = parseJsonSafe<ChallengeDuelMeta | undefined>(
        data.challengeMetaJson,
        undefined
      );
      return {
        id: data.id || d.id,
        ownerId: data.ownerId,
        testTitle: data.testTitle,
        pdfFileName: data.pdfFileName,
        totalQuestions: data.totalQuestions,
        durationMinutes: data.durationMinutes,
        marksCorrect: data.marksCorrect,
        marksNegative: data.marksNegative,
        ...(parsedSections.length > 0 ? { sections: parsedSections } : {}),
        ...(typeof data.publicTestId === 'string' && data.publicTestId
          ? { publicTestId: data.publicTestId }
          : {}),
        ...(typeof data.stream === 'string' && data.stream
          ? { stream: data.stream as ExamStream }
          : {}),
        ...(typeof data.challengeId === 'string' && data.challengeId
          ? { challengeId: data.challengeId }
          : {}),
        ...(parsedChallengeMeta?.challengeId ? { challengeMeta: parsedChallengeMeta } : {}),
        status: data.status,
        answers: data.answers || [],
        markedForReview: data.markedForReview || [],
        timePerQuestionSec: data.timePerQuestionSec || [],
        answerKey: data.answerKey || [],
        attemptedCount: data.attemptedCount ?? 0,
        correctCount: data.correctCount ?? 0,
        wrongCount: data.wrongCount ?? 0,
        unattemptedCount: data.unattemptedCount ?? 0,
        score: data.score ?? 0,
        maxScore: data.maxScore ?? 0,
        accuracyPercent: data.accuracyPercent ?? 0,
        totalTimeSec: data.totalTimeSec ?? 0,
        createdAtMs,
        updatedAtMs,
        syncedToCloud: true,
      } satisfies TestAttemptRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAttemptFromCloud(attemptId: string): Promise<void> {
  const id = toSafeId(attemptId);
  const path = `testAttempts/${id}`;
  try {
    await deleteDoc(doc(db, 'testAttempts', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapDocToLeaderboardEntry(id: string, data: Record<string, unknown>): LeaderboardEntryRecord {
  const createdAtMs =
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  return {
    id: (typeof data.id === 'string' && data.id) || id,
    ownerId: String(data.ownerId || ''),
    attemptId: String(data.attemptId || ''),
    displayName: String(data.displayName || 'Aspirant'),
    testTitle: String(data.testTitle || 'Mock Test'),
    ...(typeof data.publicTestId === 'string' && data.publicTestId
      ? { publicTestId: data.publicTestId }
      : {}),
    ...(typeof data.stream === 'string' && data.stream
      ? { stream: data.stream as ExamStream }
      : {}),
    totalQuestions: Number(data.totalQuestions) || 1,
    correctCount: Number(data.correctCount) || 0,
    wrongCount: Number(data.wrongCount) || 0,
    score: Number(data.score) || 0,
    maxScore: Number(data.maxScore) || 0,
    accuracyPercent: Number(data.accuracyPercent) || 0,
    totalTimeSec: Number(data.totalTimeSec) || 0,
    isPublic: true,
    createdAtMs,
  };
}

export async function publishToLeaderboardInCloud(
  attempt: TestAttemptRecord,
  displayName: string
): Promise<LeaderboardEntryRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to publish your score to the leaderboard.');
  }
  const entryId = toSafeId(`lb_${attempt.id}`);
  const path = `leaderboardEntries/${entryId}`;
  const cleanName = (displayName.trim() || 'Aspirant').slice(0, 60);
  const ref = doc(db, 'leaderboardEntries', entryId);

  try {
    // Guard against update:false rule failure if entry was already published from another device
    const existingSnap = await getDoc(ref).catch(() => null);
    if (existingSnap?.exists()) {
      return mapDocToLeaderboardEntry(existingSnap.id, existingSnap.data() as Record<string, unknown>);
    }

    await setDoc(ref, {
      id: entryId,
      ownerId: uid,
      attemptId: toSafeId(attempt.id),
      displayName: cleanName,
      testTitle: attempt.testTitle.slice(0, 120),
      ...(attempt.publicTestId ? { publicTestId: toSafeId(attempt.publicTestId) } : {}),
      ...(attempt.stream ? { stream: attempt.stream.slice(0, 30) } : {}),
      totalQuestions: Math.round(attempt.totalQuestions),
      correctCount: Math.round(attempt.correctCount),
      wrongCount: Math.round(attempt.wrongCount),
      score: attempt.score,
      maxScore: attempt.maxScore,
      accuracyPercent: attempt.accuracyPercent,
      totalTimeSec: Math.round(attempt.totalTimeSec),
      isPublic: true,
      createdAt: serverTimestamp(),
    });
    return {
      id: entryId,
      ownerId: uid,
      attemptId: toSafeId(attempt.id),
      displayName: cleanName,
      testTitle: attempt.testTitle,
      ...(attempt.publicTestId ? { publicTestId: toSafeId(attempt.publicTestId) } : {}),
      ...(attempt.stream ? { stream: attempt.stream } : {}),
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      score: attempt.score,
      maxScore: attempt.maxScore,
      accuracyPercent: attempt.accuracyPercent,
      totalTimeSec: attempt.totalTimeSec,
      isPublic: true,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchLeaderboardFromCloud(): Promise<LeaderboardEntryRecord[]> {
  const path = 'leaderboardEntries';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      orderBy('score', 'desc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToLeaderboardEntry(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchGlobalXpLeaderboard(seasonId: string): Promise<PublicProfile[]> {
  if (!auth.currentUser) return [];
  const path = 'publicProfiles';
  try {
    try {
      const q = query(
        collection(db, path),
        where('seasonId', '==', seasonId),
        orderBy('seasonXp', 'desc'),
        limit(60)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map((d) =>
          mapDocToPublicProfile(d.id, d.data() as Record<string, unknown>)
        );
      }
    } catch {
      // Composite index may not exist; fallback gracefully below
    }

    const snap = await getDocs(query(collection(db, path), limit(120)));
    const all = snap.docs.map((d) => {
      const prof = mapDocToPublicProfile(d.id, d.data() as Record<string, unknown>);
      if (prof.seasonId !== seasonId) {
        return { ...prof, seasonXp: 0, totalXp: 0 };
      }
      return prof;
    });
    return all.sort(
      (a, b) =>
        (b.seasonXp ?? 0) - (a.seasonXp ?? 0) ||
        (b.streakDays ?? 0) - (a.streakDays ?? 0)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudentLeaderboardEntries(uid: string): Promise<LeaderboardEntryRecord[]> {
  if (!auth.currentUser) return [];
  const safeUid = toSafeId(uid);
  try {
    const q = query(
      collection(db, 'leaderboardEntries'),
      where('isPublic', '==', true),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToLeaderboardEntry(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    const all = await fetchLeaderboardFromCloud().catch(() => []);
    return all.filter((e) => e.ownerId === safeUid);
  }
}

export async function removeLeaderboardEntryFromCloud(entryId: string): Promise<void> {
  const id = toSafeId(entryId);
  const path = `leaderboardEntries/${id}`;
  try {
    await deleteDoc(doc(db, 'leaderboardEntries', id));
  } catch {
    // ignore if leaderboard entry did not exist
  }
}

export async function fetchUserProgressFromCloud(uid: string): Promise<UserProgressRecord | null> {
  const path = `userProgress/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userProgress', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid || uid,
      totalXp: Number(d.totalXp) || 0,
      streakDays: Number(d.streakDays) || 0,
      xpStatsJson: typeof d.xpStatsJson === 'string' ? d.xpStatsJson : '{}',
      plannerTasksJson: typeof d.plannerTasksJson === 'string' ? d.plannerTasksJson : '[]',
      dailyMoodsJson: typeof d.dailyMoodsJson === 'string' ? d.dailyMoodsJson : '{}',
      updatedAtMs: d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProgressToCloud(
  uid: string,
  payload: {
    totalXp: number;
    streakDays: number;
    xpStatsJson: string;
    plannerTasksJson: string;
    dailyMoodsJson: string;
  }
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const path = `userProgress/${uid}`;
  try {
    await setDoc(doc(db, 'userProgress', uid), {
      uid,
      totalXp: Math.max(0, Math.min(1000000, Math.round(payload.totalXp))),
      streakDays: Math.max(0, Math.min(3650, Math.round(payload.streakDays))),
      xpStatsJson: payload.xpStatsJson.slice(0, 65000),
      plannerTasksJson: payload.plannerTasksJson.slice(0, 118000),
      dailyMoodsJson: payload.dailyMoodsJson.slice(0, 15500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// Public Mock Tests Hub (Admin Upload & Student Attempt)
// =========================================================================

async function recompressDataUrlForCloud(dataUrl: string, maxBytes = 150000): Promise<string> {
  if (dataUrl.length <= maxBytes || typeof document === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 1100;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const q78 = canvas.toDataURL('image/jpeg', 0.78);
      if (q78.length <= maxBytes) {
        resolve(q78);
        return;
      }
      resolve(canvas.toDataURL('image/jpeg', 0.65));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

interface CompactSlidePayload {
  index: number;
  questionNumber: number;
  pageNumber: number;
  sectionName?: string;
  imageDataUrl: string;
}

export async function publishPublicTestToCloud(params: {
  testId?: string;
  testTitle: string;
  stream: ExamStream;
  institution: string;
  publishedBy: string;
  bestFor: string;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: TestSection[];
  slides: QuestionSlide[];
  answerKey: AnswerOption[];
}): Promise<PublicTestRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first to publish a Public Test.');
  await user.reload().catch(() => undefined);

  const isAdmin = isVerifiedAdminUser(user);
  let resolvedPublisher = params.publishedBy.trim().slice(0, 60) || 'Admin';
  let isOfficialAdmin = isAdmin;

  if (!isAdmin) {
    const prof = await getUserProfile(user.uid).catch(() => null);
    const uname = prof?.username ? normalizeUsername(prof.username) : '';
    if (!uname) {
      throw new Error(
        'Please set your unique @username in your Profile first before publishing a public test.'
      );
    }
    resolvedPublisher = `@${uname}`;
    isOfficialAdmin = false;
  }

  if (!params.slides || params.slides.length === 0) {
    throw new Error('At least 1 question slide is required to publish.');
  }

  const testId = toSafeId(params.testId || `pub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  // Compress & pack slides into chunks <= 820KB each so Firestore never rejects payload size
  const compactSlides: CompactSlidePayload[] = [];
  for (let i = 0; i < params.slides.length; i++) {
    const s = params.slides[i];
    const compactImg = await recompressDataUrlForCloud(s.imageDataUrl);
    compactSlides.push({
      index: i,
      questionNumber: s.questionNumber,
      pageNumber: s.pageNumber,
      ...(s.sectionName ? { sectionName: s.sectionName.slice(0, 60) } : {}),
      imageDataUrl: compactImg,
    });
  }

  const chunks: CompactSlidePayload[][] = [];
  let currentBatch: CompactSlidePayload[] = [];
  for (const slide of compactSlides) {
    const candidate = [...currentBatch, slide];
    if (currentBatch.length > 0 && (candidate.length > 5 || JSON.stringify(candidate).length > 820000)) {
      chunks.push(currentBatch);
      currentBatch = [slide];
    } else {
      currentBatch = candidate;
    }
  }
  if (currentBatch.length > 0) chunks.push(currentBatch);

  const normalizedKey: AnswerOption[] = Array.from(
    { length: compactSlides.length },
    (_, i) => params.answerKey[i] || ''
  );
  const hasAnswerKey = normalizedKey.some((k) => k !== '');
  const sectionsJson = serializeSectionsJson(params.sections);

  try {
    // 1. Metadata doc
    const metaPayload = {
      id: testId,
      ownerId: user.uid,
      testTitle: params.testTitle.trim().slice(0, 120) || 'Public Mock Test',
      stream: params.stream,
      institution: params.institution.trim().slice(0, 100),
      publishedBy: resolvedPublisher,
      bestFor: params.bestFor.trim().slice(0, 140),
      totalQuestions: compactSlides.length,
      durationMinutes: Math.max(1, Math.min(600, Math.round(params.durationMinutes))),
      marksCorrect: Math.max(0, Math.min(100, Number(params.marksCorrect) || 4)),
      marksNegative: Math.max(0, Math.min(100, Number(params.marksNegative) || 0)),
      ...(sectionsJson ? { sectionsJson } : {}),
      chunkCount: chunks.length,
      hasAnswerKey,
      isPublished: true,
      isOfficialAdmin,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'publicTests', testId), metaPayload);

    // 2. Slide chunks
    for (let i = 0; i < chunks.length; i++) {
      await setDoc(doc(db, 'publicTests', testId, 'slideChunks', `chunk_${i}`), {
        testId,
        chunkIndex: i,
        slidesJson: JSON.stringify(chunks[i]),
      });
    }

    // 3. Official answer key
    await setDoc(doc(db, 'publicTests', testId, 'answerKey', 'key'), {
      testId,
      answerKey: normalizedKey,
      updatedAt: serverTimestamp(),
    });

    return {
      id: testId,
      ownerId: user.uid,
      testTitle: metaPayload.testTitle,
      stream: metaPayload.stream,
      institution: metaPayload.institution,
      publishedBy: metaPayload.publishedBy,
      bestFor: metaPayload.bestFor,
      totalQuestions: metaPayload.totalQuestions,
      durationMinutes: metaPayload.durationMinutes,
      marksCorrect: metaPayload.marksCorrect,
      marksNegative: metaPayload.marksNegative,
      ...(params.sections?.length ? { sections: params.sections } : {}),
      chunkCount: chunks.length,
      hasAnswerKey,
      isPublished: true,
      isOfficialAdmin,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicTests/${testId}`);
  }
}

export async function updatePublicTestAttributionInCloud(
  testId: string,
  publishedBy: string
): Promise<{ publishedBy: string; isOfficialAdmin: boolean }> {
  const user = auth.currentUser;
  if (!isVerifiedAdminUser(user)) {
    throw new Error('Only verified Admin can edit the publisher attribution.');
  }
  const safeId = toSafeId(testId);
  const cleanPublisher = publishedBy.trim().slice(0, 60) || 'Admin';
  const nextOfficialAdmin = cleanPublisher.toLowerCase() === 'admin';
  const path = `publicTests/${safeId}`;
  try {
    await updateDoc(doc(db, 'publicTests', safeId), {
      publishedBy: cleanPublisher,
      isOfficialAdmin: nextOfficialAdmin,
      updatedAt: serverTimestamp(),
    });
    return { publishedBy: cleanPublisher, isOfficialAdmin: nextOfficialAdmin };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchPublicTestsFromCloud(): Promise<PublicTestRecord[]> {
  const path = 'publicTests';
  try {
    const q = query(
      collection(db, path),
      where('isPublished', '==', true),
      limit(80)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const createdAtMs =
          data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedAtMs =
          data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtMs;
        const sections = parseJsonSafe<TestSection[]>(data.sectionsJson, []);
        const pubBy = data.publishedBy || 'Admin';
        return {
          id: data.id || d.id,
          ownerId: data.ownerId,
          testTitle: data.testTitle || 'Public Test',
          stream: (data.stream as ExamStream) || 'Other',
          institution: data.institution || '',
          publishedBy: pubBy,
          bestFor: data.bestFor || '',
          totalQuestions: Number(data.totalQuestions) || 1,
          durationMinutes: Number(data.durationMinutes) || 60,
          marksCorrect: Number(data.marksCorrect) ?? 4,
          marksNegative: Number(data.marksNegative) ?? 1,
          ...(sections.length > 0 ? { sections } : {}),
          chunkCount: Number(data.chunkCount) || 1,
          hasAnswerKey: Boolean(data.hasAnswerKey),
          isPublished: Boolean(data.isPublished),
          isOfficialAdmin:
            typeof data.isOfficialAdmin === 'boolean'
              ? data.isOfficialAdmin
              : pubBy.trim().toLowerCase() === 'admin',
          createdAtMs,
          updatedAtMs,
        } satisfies PublicTestRecord;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicTestSlidesFromCloud(testId: string): Promise<QuestionSlide[]> {
  const safeId = toSafeId(testId);
  const path = `publicTests/${safeId}/slideChunks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'publicTests', safeId, 'slideChunks'), where('testId', '==', safeId))
    );
    const chunks = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          chunkIndex: Number(data.chunkIndex) || 0,
          slides: parseJsonSafe<CompactSlidePayload[]>(data.slidesJson, []),
        };
      })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);

    const out: QuestionSlide[] = [];
    for (const c of chunks) {
      for (const s of c.slides) {
        const idx = out.length;
        out.push({
          index: typeof s.index === 'number' ? s.index : idx,
          questionNumber: s.questionNumber || idx + 1,
          pageNumber: s.pageNumber || 1,
          box: { ymin: 0, xmin: 0, ymax: 1000, xmax: 1000 },
          parts: [],
          imageDataUrl: s.imageDataUrl,
          ...(s.sectionName ? { sectionName: s.sectionName } : {}),
        });
      }
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicTestAnswerKeyFromCloud(testId: string): Promise<AnswerOption[]> {
  const safeId = toSafeId(testId);
  const path = `publicTests/${safeId}/answerKey/key`;
  try {
    const snap = await getDoc(doc(db, 'publicTests', safeId, 'answerKey', 'key'));
    if (!snap.exists()) return [];
    const data = snap.data();
    return Array.isArray(data.answerKey) ? (data.answerKey as AnswerOption[]) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deletePublicTestFromCloud(testId: string, chunkCount = 20): Promise<void> {
  const safeId = toSafeId(testId);
  const path = `publicTests/${safeId}`;
  try {
    await deleteDoc(doc(db, 'publicTests', safeId, 'answerKey', 'key')).catch(() => undefined);
    for (let i = 0; i < Math.max(1, chunkCount); i++) {
      await deleteDoc(doc(db, 'publicTests', safeId, 'slideChunks', `chunk_${i}`)).catch(() => undefined);
    }
    await deleteDoc(doc(db, 'publicTests', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 1v1 Test Challenges & Profile-Attemptable Papers
// =========================================================================

function mapDocToTestChallenge(id: string, data: Record<string, unknown>): TestChallengeRecord {
  const createdAtMs =
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  const updatedAtMs =
    data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtMs;
  const sections = parseJsonSafe<TestSection[]>(data.sectionsJson, []);
  return {
    id: (typeof data.id === 'string' && data.id) || id,
    ownerId: String(data.ownerId || ''),
    attemptId: String(data.attemptId || ''),
    creatorDisplayName: String(data.creatorDisplayName || 'Aspirant'),
    ...(typeof data.creatorUsername === 'string' && data.creatorUsername
      ? { creatorUsername: data.creatorUsername }
      : {}),
    testTitle: String(data.testTitle || 'Mock Test'),
    ...(typeof data.stream === 'string' && data.stream
      ? { stream: data.stream as ExamStream }
      : {}),
    ...(typeof data.publicTestId === 'string' && data.publicTestId
      ? { publicTestId: data.publicTestId }
      : {}),
    totalQuestions: Number(data.totalQuestions) || 1,
    durationMinutes: Number(data.durationMinutes) || 60,
    marksCorrect: Number(data.marksCorrect) ?? 4,
    marksNegative: Number(data.marksNegative) ?? 1,
    ...(sections.length > 0 ? { sections } : {}),
    creatorScore: Number(data.creatorScore) || 0,
    creatorMaxScore: Number(data.creatorMaxScore) || 0,
    creatorAccuracyPercent: Number(data.creatorAccuracyPercent) || 0,
    creatorTimeSec: Number(data.creatorTimeSec) || 0,
    answerKey: Array.isArray(data.answerKey) ? (data.answerKey as AnswerOption[]) : [],
    chunkCount: Number(data.chunkCount) || 0,
    isPublic: Boolean(data.isPublic),
    createdAtMs,
    updatedAtMs,
  };
}

export async function publishTestChallengeToCloud(params: {
  attempt: TestAttemptRecord;
  slides: QuestionSlide[];
  creatorDisplayName: string;
  creatorUsername?: string;
}): Promise<TestChallengeRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to host a 1v1 challenge.');

  const { attempt, slides } = params;
  const challengeId = toSafeId(`ch_${attempt.id}`);
  const path = `testChallenges/${challengeId}`;
  const docRef = doc(db, 'testChallenges', challengeId);

  try {
    const existingSnap = await getDoc(docRef).catch(() => null);
    if (existingSnap?.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (
        existingData.ownerId === user.uid &&
        Number(existingData.creatorScore) === attempt.score &&
        Number(existingData.chunkCount || 0) >= (slides.length > 0 ? 1 : 0)
      ) {
        return mapDocToTestChallenge(existingSnap.id, existingData);
      }
    }

    const chunks: CompactSlidePayload[][] = [];
    if (!attempt.publicTestId && slides.length > 0) {
      const compactSlides: CompactSlidePayload[] = [];
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const compactImg = await recompressDataUrlForCloud(s.imageDataUrl);
        compactSlides.push({
          index: i,
          questionNumber: s.questionNumber,
          pageNumber: s.pageNumber,
          ...(s.sectionName ? { sectionName: s.sectionName.slice(0, 60) } : {}),
          imageDataUrl: compactImg,
        });
      }

      let batch: CompactSlidePayload[] = [];
      for (const slide of compactSlides) {
        const candidate = [...batch, slide];
        if (batch.length > 0 && (candidate.length > 5 || JSON.stringify(candidate).length > 820000)) {
          chunks.push(batch);
          batch = [slide];
        } else {
          batch = candidate;
        }
      }
      if (batch.length > 0) chunks.push(batch);
    }

    const sectionsJson = serializeSectionsJson(attempt.sections);
    const cleanCreatorName = (params.creatorDisplayName.trim() || 'Aspirant').slice(0, 80);
    const cleanUsername = params.creatorUsername ? normalizeUsername(params.creatorUsername) : '';
    const existingCreatedAt = existingSnap?.exists()
      ? existingSnap.data()?.createdAt || serverTimestamp()
      : serverTimestamp();

    const metaPayload: Record<string, unknown> = {
      id: challengeId,
      ownerId: user.uid,
      attemptId: toSafeId(attempt.id),
      creatorDisplayName: cleanCreatorName,
      ...(cleanUsername ? { creatorUsername: cleanUsername.slice(0, 30) } : {}),
      testTitle: attempt.testTitle.slice(0, 120),
      ...(attempt.stream ? { stream: attempt.stream.slice(0, 30) } : {}),
      ...(attempt.publicTestId ? { publicTestId: toSafeId(attempt.publicTestId) } : {}),
      totalQuestions: Math.max(1, Math.min(300, Math.round(attempt.totalQuestions))),
      durationMinutes: Math.max(1, Math.min(600, Math.round(attempt.durationMinutes))),
      marksCorrect: Math.max(0, Math.min(100, attempt.marksCorrect)),
      marksNegative: Math.max(0, Math.min(100, attempt.marksNegative)),
      ...(sectionsJson ? { sectionsJson } : {}),
      creatorScore: attempt.score,
      creatorMaxScore: attempt.maxScore,
      creatorAccuracyPercent: attempt.accuracyPercent,
      creatorTimeSec: Math.max(0, Math.round(attempt.totalTimeSec)),
      answerKey: attempt.answerKey.slice(0, 300),
      chunkCount: chunks.length,
      isPublic: true,
      createdAt: existingCreatedAt,
      updatedAt: serverTimestamp(),
    };

    await setDoc(docRef, metaPayload);

    for (let i = 0; i < chunks.length; i++) {
      await setDoc(doc(db, 'testChallenges', challengeId, 'slideChunks', `chunk_${i}`), {
        challengeId,
        chunkIndex: i,
        slidesJson: JSON.stringify(chunks[i]),
      });
    }

    return {
      id: challengeId,
      ownerId: user.uid,
      attemptId: toSafeId(attempt.id),
      creatorDisplayName: cleanCreatorName,
      ...(cleanUsername ? { creatorUsername: cleanUsername } : {}),
      testTitle: attempt.testTitle,
      ...(attempt.stream ? { stream: attempt.stream } : {}),
      ...(attempt.publicTestId ? { publicTestId: attempt.publicTestId } : {}),
      totalQuestions: attempt.totalQuestions,
      durationMinutes: attempt.durationMinutes,
      marksCorrect: attempt.marksCorrect,
      marksNegative: attempt.marksNegative,
      ...(attempt.sections?.length ? { sections: attempt.sections } : {}),
      creatorScore: attempt.score,
      creatorMaxScore: attempt.maxScore,
      creatorAccuracyPercent: attempt.accuracyPercent,
      creatorTimeSec: attempt.totalTimeSec,
      answerKey: attempt.answerKey.slice(0, 300),
      chunkCount: chunks.length,
      isPublic: true,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchTestChallengeFromCloud(challengeId: string): Promise<TestChallengeRecord | null> {
  const safeId = toSafeId(challengeId);
  const path = `testChallenges/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'testChallenges', safeId));
    if (!snap.exists()) return null;
    return mapDocToTestChallenge(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserChallengesFromCloud(ownerUid: string): Promise<TestChallengeRecord[]> {
  if (!auth.currentUser) return [];
  const safeUid = toSafeId(ownerUid);
  const path = 'testChallenges';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToTestChallenge(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchChallengeSlidesFromCloud(challengeId: string): Promise<QuestionSlide[]> {
  const safeId = toSafeId(challengeId);
  const path = `testChallenges/${safeId}/slideChunks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'testChallenges', safeId, 'slideChunks'), where('challengeId', '==', safeId))
    );
    const chunks = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          chunkIndex: Number(data.chunkIndex) || 0,
          slides: parseJsonSafe<CompactSlidePayload[]>(data.slidesJson, []),
        };
      })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);

    const out: QuestionSlide[] = [];
    for (const c of chunks) {
      for (const s of c.slides) {
        const idx = out.length;
        out.push({
          index: typeof s.index === 'number' ? s.index : idx,
          questionNumber: s.questionNumber || idx + 1,
          pageNumber: s.pageNumber || 1,
          box: { ymin: 0, xmin: 0, ymax: 1000, xmax: 1000 },
          parts: [],
          imageDataUrl: s.imageDataUrl,
          ...(s.sectionName ? { sectionName: s.sectionName } : {}),
        });
      }
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteTestChallengeFromCloud(challengeId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = toSafeId(challengeId);
  try {
    const parentSnap = await getDoc(doc(db, 'testChallenges', safeId)).catch(() => null);
    if (!parentSnap?.exists() || parentSnap.data()?.ownerId !== user.uid) return;
    const chunkCount = Math.max(0, Number(parentSnap.data()?.chunkCount) || 0);
    for (let i = 0; i < chunkCount; i++) {
      await deleteDoc(doc(db, 'testChallenges', safeId, 'slideChunks', `chunk_${i}`)).catch(() => undefined);
    }
    await deleteDoc(doc(db, 'testChallenges', safeId));
  } catch {
    // ignore cleanup miss when challenge doc does not exist
  }
}

// =========================================================================
// Synchronized 1v1 Live Focus Lock Duels (/focusDuels/{duelId})
// =========================================================================

function mapDocToFocusDuel(id: string, data: Record<string, unknown>): FocusDuelRecord {
  const createdAtMs =
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  const updatedAtMs =
    data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtMs;
  const rawStatus = data.status;
  const status: FocusDuelRecord['status'] =
    rawStatus === 'active' || rawStatus === 'completed' ? rawStatus : 'waiting';
  return {
    id: (typeof data.id === 'string' && data.id) || id,
    hostUid: String(data.hostUid || ''),
    hostName: String(data.hostName || 'Aspirant'),
    ...(typeof data.hostUsername === 'string' && data.hostUsername
      ? { hostUsername: data.hostUsername }
      : {}),
    goalLabel: String(data.goalLabel || 'Deep Study Sprint'),
    durationMinutes: Math.max(5, Math.min(120, Number(data.durationMinutes) || 25)),
    status,
    startedAtMs: Math.max(0, Number(data.startedAtMs) || 0),
    hostBreaks: Math.max(0, Number(data.hostBreaks) || 0),
    hostFinished: Boolean(data.hostFinished),
    challengerUid: String(data.challengerUid || ''),
    ...(typeof data.challengerName === 'string' && data.challengerName
      ? { challengerName: data.challengerName }
      : {}),
    ...(typeof data.challengerUsername === 'string' && data.challengerUsername
      ? { challengerUsername: data.challengerUsername }
      : {}),
    challengerBreaks: Math.max(0, Number(data.challengerBreaks) || 0),
    challengerFinished: Boolean(data.challengerFinished),
    createdAtMs,
    updatedAtMs,
  };
}

export async function createFocusDuelInCloud(params: {
  goalLabel: string;
  durationMinutes: number;
  hostName: string;
  hostUsername?: string;
}): Promise<FocusDuelRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to create a 1v1 Focus Duel room.');
  const duelId = toSafeId(`fd_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`);
  const path = `focusDuels/${duelId}`;
  const cleanGoal = (params.goalLabel.trim() || 'Deep Study Sprint').slice(0, 80);
  const cleanMins = Math.max(5, Math.min(120, Math.round(params.durationMinutes)));
  const cleanHost = (params.hostName.trim() || 'Aspirant').slice(0, 80);
  const cleanUname = params.hostUsername ? normalizeUsername(params.hostUsername).slice(0, 30) : '';

  try {
    await setDoc(doc(db, 'focusDuels', duelId), {
      id: duelId,
      hostUid: user.uid,
      hostName: cleanHost,
      ...(cleanUname ? { hostUsername: cleanUname } : {}),
      goalLabel: cleanGoal,
      durationMinutes: cleanMins,
      status: 'waiting',
      startedAtMs: 0,
      hostBreaks: 0,
      hostFinished: false,
      challengerUid: '',
      challengerBreaks: 0,
      challengerFinished: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: duelId,
      hostUid: user.uid,
      hostName: cleanHost,
      ...(cleanUname ? { hostUsername: cleanUname } : {}),
      goalLabel: cleanGoal,
      durationMinutes: cleanMins,
      status: 'waiting',
      startedAtMs: 0,
      hostBreaks: 0,
      hostFinished: false,
      challengerUid: '',
      challengerBreaks: 0,
      challengerFinished: false,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchFocusDuelFromCloud(duelId: string): Promise<FocusDuelRecord | null> {
  if (!auth.currentUser) throw new Error('Please sign in first to join a 1v1 Focus Duel.');
  const safeId = toSafeId(duelId);
  const path = `focusDuels/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'focusDuels', safeId));
    if (!snap.exists()) return null;
    return mapDocToFocusDuel(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinFocusDuelInCloud(params: {
  duelId: string;
  challengerName: string;
  challengerUsername?: string;
}): Promise<FocusDuelRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first to join this 1v1 Focus Duel.');
  const safeId = toSafeId(params.duelId);
  const path = `focusDuels/${safeId}`;
  const docRef = doc(db, 'focusDuels', safeId);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      throw new Error('Focus Duel room not found or already closed.');
    }
    const existing = mapDocToFocusDuel(snap.id, snap.data() as Record<string, unknown>);
    if (existing.hostUid === user.uid || existing.challengerUid === user.uid) {
      return existing;
    }
    if (existing.challengerUid) {
      throw new Error('This Focus Duel room already has 2 locked-in students.');
    }

    const cleanName = (params.challengerName.trim() || 'Aspirant').slice(0, 80);
    const cleanUname = params.challengerUsername
      ? normalizeUsername(params.challengerUsername).slice(0, 30)
      : '';
    const startedNow = Date.now();

    await updateDoc(docRef, {
      challengerUid: user.uid,
      challengerName: cleanName,
      ...(cleanUname ? { challengerUsername: cleanUname } : {}),
      status: 'active',
      startedAtMs: existing.startedAtMs > 0 ? existing.startedAtMs : startedNow,
      challengerBreaks: 0,
      challengerFinished: false,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      challengerUid: user.uid,
      challengerName: cleanName,
      ...(cleanUname ? { challengerUsername: cleanUname } : {}),
      status: 'active',
      startedAtMs: existing.startedAtMs > 0 ? existing.startedAtMs : startedNow,
      challengerBreaks: 0,
      challengerFinished: false,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Focus Duel')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFocusDuelStateInCloud(
  duel: FocusDuelRecord,
  patch: Partial<
    Pick<
      FocusDuelRecord,
      'status' | 'startedAtMs' | 'hostBreaks' | 'hostFinished' | 'challengerBreaks' | 'challengerFinished'
    >
  >
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = toSafeId(duel.id);
  const path = `focusDuels/${safeId}`;
  const isHost = user.uid === duel.hostUid;
  const isChallenger = user.uid === duel.challengerUid;
  if (!isHost && !isChallenger) return;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.startedAtMs !== undefined) payload.startedAtMs = Math.max(0, Math.round(patch.startedAtMs));
  if (isHost) {
    if (patch.hostBreaks !== undefined) payload.hostBreaks = Math.max(0, Math.round(patch.hostBreaks));
    if (patch.hostFinished !== undefined) payload.hostFinished = Boolean(patch.hostFinished);
  }
  if (isChallenger) {
    if (patch.challengerBreaks !== undefined) {
      payload.challengerBreaks = Math.max(0, Math.round(patch.challengerBreaks));
    }
    if (patch.challengerFinished !== undefined) {
      payload.challengerFinished = Boolean(patch.challengerFinished);
    }
  }

  try {
    await updateDoc(doc(db, 'focusDuels', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeFocusDuel(
  duelId: string,
  onChange: (duel: FocusDuelRecord | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeId = toSafeId(duelId);
  const path = `focusDuels/${safeId}`;
  return onSnapshot(
    doc(db, 'focusDuels', safeId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(mapDocToFocusDuel(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function deleteFocusDuelInCloud(duelId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = toSafeId(duelId);
  const path = `focusDuels/${safeId}`;
  try {
    await deleteDoc(doc(db, 'focusDuels', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

