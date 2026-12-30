// src/context/session.js
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import * as authApi from '../api/auth';
import { request } from '../api/client';
import { INACTIVITY_MS } from '../config';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  // Kept in memory only, so nothing is left on the device after a restart
  const [session, setSession] = useState(null);
  const [expired, setExpired] = useState(false);
  const lastActive = useRef(0);

  const markActive = useCallback(() => {
    lastActive.current = Date.now();
  }, []);

  const signIn = useCallback((nextSession) => {
    lastActive.current = Date.now();
    setExpired(false);
    setSession(nextSession);
  }, []);

  const signOut = useCallback(
    (becauseInactive = false) => {
      if (session) authApi.logout(session.token).catch(() => {});
      setExpired(becauseInactive);
      setSession(null);
    },
    [session]
  );

  const setUser = useCallback((user) => {
    setSession((current) => (current ? { ...current, user } : current));
  }, []);

  useEffect(() => {
    if (!session) return undefined;

    const check = () => {
      if (Date.now() - lastActive.current >= INACTIVITY_MS) signOut(true);
    };
    const timer = setInterval(check, 5000);
    // Timers pause in the background, so check again on return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });

    const events = Platform.OS === 'web' ? ['keydown', 'pointerdown', 'wheel'] : [];
    events.forEach((name) => window.addEventListener(name, markActive));

    return () => {
      clearInterval(timer);
      subscription.remove();
      events.forEach((name) => window.removeEventListener(name, markActive));
    };
  }, [session, signOut, markActive]);

  return (
    <SessionContext.Provider value={{ session, expired, signIn, signOut, setUser, markActive }}>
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
