import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreDb;
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const ADMIN_EMAIL = 'nafiz007khira@gmail.com';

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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function toSafeFirestoreId(raw: string, prefix = 'doc'): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  if (clean && /^[a-zA-Z0-9_-]+$/.test(clean)) {
    return clean;
  }
  return `${prefix}_${Date.now()}`;
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

export async function computeClaimHash(identifier: string, password: string): Promise<string> {
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  let normId = String(identifier || '')
    .trim()
    .toLowerCase()
    .replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
  if (!normId.includes('@')) {
    normId = normId.replace(/[\s-]+/g, '');
    if (normId.startsWith('+8801') && normId.length === 14) {
      normId = normId.slice(3);
    } else if (normId.startsWith('8801') && normId.length === 13) {
      normId = normId.slice(2);
    }
  }
  const cleanPass = String(password || '').trim();
  const input = `maktab_v1:${normId}:${cleanPass}`;
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatFirebaseAuthError(err: any): string {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return `এই ওয়েবসাইট ডোমেইন (${host}) এখনো Firebase Authorized Domains-এ যুক্ত করা হয়নি। Firebase Console > Authentication > Settings > Authorized domains-এ "${host}" যুক্ত করুন।`;
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google ইমেইল সাইন-ইন বাতিল করা হয়েছে।';
  }
  if (code === 'auth/popup-blocked') {
    return 'ব্রাউজার পপ-আপ ব্লক করেছে; রিডাইরেক্ট মোডে সাইন-ইন চালু করা হচ্ছে...';
  }
  if (code === 'auth/network-request-failed') {
    return 'ইন্টারনেট সংযোগের সমস্যার কারণে Google ইমেইল যাচাই করা যায়নি।';
  }
  return msg || 'Google ইমেইল ক্লাউড সংযোগ সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

export async function signInWithGoogleFirebase(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    return result.user;
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-browser') {
      await signInWithRedirect(auth, googleAuthProvider);
      throw new Error('GOOGLE_REDIRECT_STARTED');
    }
    throw err;
  }
}

export async function checkGoogleRedirectResult(): Promise<User | null> {
  try {
    const res = await getRedirectResult(auth);
    return res?.user || null;
  } catch (err) {
    throw err;
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged };
export type { User };
