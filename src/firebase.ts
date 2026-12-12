import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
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
  LeaderboardEntryRecord,
  PublicProfile,
  TestAttemptRecord,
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
  return raw.trim().replace(/^@/, '').toLowerCase();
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
      photoURL: d.photoURL || undefined,
      avatarId: d.avatarId || undefined,
      phone: d.phone || undefined,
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
  const path = `publicProfiles/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', safeUid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid || safeUid,
      username: d.username || undefined,
      displayName: d.displayName || 'Aspirant',
      photoURL: d.photoURL || undefined,
      avatarId: d.avatarId || undefined,
      updatedAtMs: d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined,
    };
  } catch {
    return null;
  }
}

export async function searchPublicProfiles(queryText: string): Promise<PublicProfile[]> {
  if (!auth.currentUser) return [];
  const path = 'publicProfiles';
  try {
    const q = query(collection(db, path), limit(40));
    const snap = await getDocs(q);
    const list: PublicProfile[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: data.uid || d.id,
        username: data.username || undefined,
        displayName: data.displayName || 'Aspirant',
        photoURL: data.photoURL || undefined,
        avatarId: data.avatarId || undefined,
      };
    });
    const cleanQ = queryText.trim().replace(/^@/, '').toLowerCase();
    if (!cleanQ) return list;
    return list.filter(
      (p) =>
        (p.username && p.username.toLowerCase().includes(cleanQ)) ||
        p.displayName.toLowerCase().includes(cleanQ)
    );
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

export async function syncPublicProfile(
  uid: string,
  payload: {
    username?: string;
    displayName: string;
    photoURL?: string;
    avatarId?: string;
  }
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const cleanName = (payload.displayName.trim() || 'Aspirant').slice(0, 80);
  const cleanPhoto = sanitizePhotoUrl(payload.photoURL);
  const cleanAvatar = (payload.avatarId || '').trim().slice(0, 30);
  const cleanUsername = payload.username ? normalizeUsername(payload.username) : undefined;

  await setDoc(doc(db, 'publicProfiles', uid), {
    uid,
    ...(cleanUsername ? { username: cleanUsername } : {}),
    displayName: cleanName,
    ...(cleanPhoto ? { photoURL: cleanPhoto } : { photoURL: '' }),
    ...(cleanAvatar ? { avatarId: cleanAvatar } : {}),
    updatedAt: serverTimestamp(),
  });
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
          ...(photoURL ? { photoURL } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(publicRef, {
        uid: user.uid,
        username: clean,
        displayName,
        avatarId: userSnap.exists() ? userSnap.data()?.avatarId || 'focus_cat' : 'focus_cat',
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    });

    await updateProfile(user, { displayName }).catch(() => undefined);
    const refreshed = await getUserProfile(user.uid);
    return (
      refreshed || {
        uid: user.uid,
        username: clean,
        displayName,
        email,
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
      const oldUsername = userSnap.exists()
        ? (userSnap.data()?.username as string | undefined)
        : undefined;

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

      const email = (
        (userSnap.exists() ? userSnap.data()?.email : null) ||
        user.email ||
        usernameToAuthEmail(cleanUsername)
      ).slice(0, 160);

      if (!userSnap.exists()) {
        tx.set(userRef, {
          uid: user.uid,
          username: cleanUsername,
          displayName: cleanName,
          email,
          photoURL: cleanPhoto,
          avatarId: cleanAvatar || 'focus_cat',
          phone: cleanPhone,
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
          address: cleanAddress,
          targetExam: cleanTargetExam,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(publicRef, {
        uid: user.uid,
        username: cleanUsername,
        displayName: cleanName,
        photoURL: cleanPhoto,
        avatarId: cleanAvatar || 'focus_cat',
        updatedAt: serverTimestamp(),
      });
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
      await sendEmailVerification(cred.user)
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

export async function triggerRealEmailVerification(newRealEmail?: string): Promise<string> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in required.');
  const targetEmail = newRealEmail?.trim();
  if (targetEmail && targetEmail !== current.email) {
    await verifyBeforeUpdateEmail(current, targetEmail);
    return `Verification link sent to ${targetEmail}. Open your inbox and verify to link this email!`;
  }
  if (!current.email || isInternalAuthEmail(current.email)) {
    throw new Error('Enter your real Email ID first so we can send a verification link.');
  }
  await sendEmailVerification(current);
  return `Verification link sent to ${current.email}. Check your inbox (and Spam) then tap "Check".`;
}

export async function reloadAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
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
  const photoURL = sanitizePhotoUrl(user.photoURL);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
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
      await syncPublicProfile(user.uid, {
        username: existingData.username,
        displayName: existingData.displayName || displayName,
        photoURL: existingData.photoURL || photoURL,
        avatarId: existingData.avatarId || 'focus_cat',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function toSafeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function saveTestAttemptToCloud(attempt: TestAttemptRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = toSafeId(attempt.id);
  const path = `testAttempts/${id}`;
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
      return {
        id: data.id || d.id,
        ownerId: data.ownerId,
        testTitle: data.testTitle,
        pdfFileName: data.pdfFileName,
        totalQuestions: data.totalQuestions,
        durationMinutes: data.durationMinutes,
        marksCorrect: data.marksCorrect,
        marksNegative: data.marksNegative,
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
  try {
    await setDoc(doc(db, 'leaderboardEntries', entryId), {
      id: entryId,
      ownerId: uid,
      attemptId: toSafeId(attempt.id),
      displayName: cleanName,
      testTitle: attempt.testTitle.slice(0, 120),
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
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtMs =
        data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
      return {
        id: data.id || d.id,
        ownerId: data.ownerId,
        attemptId: data.attemptId,
        displayName: data.displayName,
        testTitle: data.testTitle,
        totalQuestions: data.totalQuestions,
        correctCount: data.correctCount,
        wrongCount: data.wrongCount,
        score: data.score,
        maxScore: data.maxScore,
        accuracyPercent: data.accuracyPercent,
        totalTimeSec: data.totalTimeSec,
        isPublic: true,
        createdAtMs,
      } satisfies LeaderboardEntryRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function removeLeaderboardEntryFromCloud(entryId: string): Promise<void> {
  const id = toSafeId(entryId);
  const path = `leaderboardEntries/${id}`;
  try {
    await deleteDoc(doc(db, 'leaderboardEntries', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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
