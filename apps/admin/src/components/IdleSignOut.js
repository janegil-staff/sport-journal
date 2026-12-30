// apps/admin/src/components/IdleSignOut.js
// Signs out after 15 minutes without activity. Shared between tabs, so an open
// tab in the background doesn't sign out someone who is working in another.
'use client';

import { startTransition, useEffect } from 'react';
import { signOut } from '@/actions/auth';

const LIMIT_MS = 15 * 60 * 1000;
const KEY = 'last-active';

export function IdleSignOut() {
  useEffect(() => {
    let lastActive = Date.now();
    let done = false;

    const mark = () => {
      lastActive = Date.now();
      try {
        localStorage.setItem(KEY, String(lastActive));
      } catch {
        // Without storage, each tab keeps its own time
      }
    };
    const check = () => {
      let shared = 0;
      try {
        shared = Number(localStorage.getItem(KEY));
      } catch {
        // See above
      }
      if (!done && Date.now() - Math.max(lastActive, shared) >= LIMIT_MS) {
        done = true;
        startTransition(() => signOut(true));
      }
    };

    mark();
    const events = ['keydown', 'pointerdown', 'wheel'];
    events.forEach((name) => window.addEventListener(name, mark, { passive: true }));
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 10_000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      events.forEach((name) => window.removeEventListener(name, mark));
    };
  }, []);

  return null;
}
