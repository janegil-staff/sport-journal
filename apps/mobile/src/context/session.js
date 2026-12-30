// src/context/session.js
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import * as authApi from '../api/auth';
import { request } from '../api/client';
import { INACTIVITY_MS, LOCKED_MS } from '../config';
import { canUnlock } from '../lib/unlock';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  // Kept in memory only, so nothing is left on the device after a restart
  const [session, setSession] = useState(null);
  const [expired, setExpired] = useState(false);
  const [locked, setLocked] = useState(false);
  const lastActive = useRef(0);
  const isLocked = useRef(false); // The same as locked, for what happens between two drawings
  const mayLock = useRef(false);

  const changeLock = useCallback((value) => {
    isLocked.current = value;
    setLocked(value);
  }, []);

  const markActive = useCallback(() => {
    // Touching the lock screen is not activity
    if (!isLocked.current) lastActive.current = Date.now();
  }, []);

  const unlock = useCallback(() => {
    // It can have waited too long while the phone was asking
    if (Date.now() - lastActive.current >= LOCKED_MS) return;
    lastActive.current = Date.now();
    changeLock(false);
  }, [changeLock]);

  const signIn = useCallback((nextSession) => {
    lastActive.current = Date.now();
    changeLock(false);
    setExpired(false);
    setSession(nextSession);
  }, [changeLock]);

  const signOut = useCallback(
    (becauseInactive = false) => {
      if (session) authApi.logout(session.token).catch(() => {});
      setExpired(becauseInactive);
      changeLock(false);
      setSession(null);
    },
    [session, changeLock]
  );

  const setUser = useCallback((user) => {
    setSession((current) => (current ? { ...current, user } : current));
  }, []);

  useEffect(() => {
    if (!session) return undefined;

    const findOut = () =>
      canUnlock().then((value) => {
        mayLock.current = value;
      });
    findOut();
    const check = () => {
      const idle = Date.now() - lastActive.current;
      if (idle < INACTIVITY_MS) return;
      if (!mayLock.current || idle >= LOCKED_MS) signOut(true);
      else if (!isLocked.current) changeLock(true);
    };
    const timer = setInterval(check, 5000);
    // Timers pause in the background, so check again on return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      check();
      findOut(); // The screen lock may have been turned on or off
    });

    const events = Platform.OS === 'web' ? ['keydown', 'pointerdown', 'wheel'] : [];
    events.forEach((name) => window.addEventListener(name, markActive));

    return () => {
      clearInterval(timer);
      subscription.remove();
      events.forEach((name) => window.removeEventListener(name, markActive));
    };
  }, [session, signOut, markActive, changeLock]);

  return (
    <SessionContext.Provider value={{ session, expired, locked, signIn, signOut, unlock, setUser, markActive }}>
      <View
        style={{ flex: 1 }}
        onStartShouldSetResponderCapture={() => {
          markActive();
          return false;
        }}
      >
        {children}
      </View>
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);

// api('/patients/1') sends the session along, and signs out if the server has ended it
export function useApi() {
  const { session, signOut } = useSession();
  const token = session?.token;
  const latestSignOut = useRef(signOut);
  useEffect(() => {
    latestSignOut.current = signOut;
  });

  return useMemo(
    () => async (path, options) => {
      try {
        return await request(path, { ...options, token });
      } catch (error) {
        if (error.code === 'NOT_SIGNED_IN') latestSignOut.current(true);
        throw error;
      }
    },
    [token]
  );
}
