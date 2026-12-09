import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  auth,
  checkGoogleRedirectResult,
  formatFirebaseAuthError,
  isBootstrappedAdminEmail,
  onAuthStateChanged,
  signInWithGoogleFirebase,
  signOutFirebase,
  testConnection,
  User,
} from '../firebase';
import { ensureFirebaseUserProfile } from '../services/firestoreSync';

interface FirebaseContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  isCloudConnected: boolean;
  isCloudAdmin: boolean;
  cloudRole: 'admin' | 'teacher' | null;
  cloudAuthError: string | null;
  clearCloudAuthError: () => void;
  signInGoogle: () => Promise<User>;
  signOutGoogle: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  firebaseUser: null,
  authReady: false,
  isCloudConnected: false,
  isCloudAdmin: false,
  cloudRole: null,
  cloudAuthError: null,
  clearCloudAuthError: () => {},
  signInGoogle: signInWithGoogleFirebase,
  signOutGoogle: signOutFirebase,
});

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudRole, setCloudRole] = useState<'admin' | 'teacher' | null>(null);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      checkGoogleRedirectResult().catch((err) => {
        if (active) {
          setCloudAuthError(formatFirebaseAuthError(err));
        }
      });
    }

    const syncUserProfileOnline = async (user: User) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        await testConnection();
        const role = await ensureFirebaseUserProfile(user);
        if (active) setCloudRole(role);
      } catch (err) {
        console.warn('Could not initialize Firebase profile:', err);
      }
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        setCloudAuthError(null);
        setCloudRole(isBootstrappedAdminEmail(user.email) ? 'admin' : 'teacher');
        setAuthReady(true);
        void syncUserProfileOnline(user);
      } else {
        setCloudRole(null);
        setAuthReady(true);
      }
    });

    const handleOnlineProfileSync = () => {
      if (auth.currentUser) {
        void syncUserProfileOnline(auth.currentUser);
      }
    };
    window.addEventListener('online', handleOnlineProfileSync);

    return () => {
      active = false;
      unsub();
      window.removeEventListener('online', handleOnlineProfileSync);
    };
  }, []);

  const wrappedSignInGoogle = async () => {
    setCloudAuthError(null);
    try {
      return await signInWithGoogleFirebase();
    } catch (err: any) {
      if (err?.message !== 'GOOGLE_REDIRECT_STARTED') {
        setCloudAuthError(formatFirebaseAuthError(err));
      }
      throw err;
    }
  };

  const value: FirebaseContextValue = {
    firebaseUser,
    authReady,
    isCloudConnected: Boolean(firebaseUser),
    isCloudAdmin: Boolean(firebaseUser && isBootstrappedAdminEmail(firebaseUser.email)),
    cloudRole,
    cloudAuthError,
    clearCloudAuthError: () => setCloudAuthError(null),
    signInGoogle: wrappedSignInGoogle,
    signOutGoogle: signOutFirebase,
  };

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebase() {
  return useContext(FirebaseContext);
}
