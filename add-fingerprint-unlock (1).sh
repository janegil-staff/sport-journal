#!/usr/bin/env bash
# add-fingerprint-unlock.sh
# Run from the top folder of the sport-journal monorepo, after add-emergency-sheet.sh.
set -euo pipefail
config=apps/mobile/src/config.js
if [ ! -f apps/mobile/src/components/ExportButtons.js ]; then
  echo "Run add-emergency-sheet.sh first, and run this from the top folder of sport-journal." >&2
  exit 1
fi
if [ -f apps/mobile/src/components/LockScreen.js ]; then
  echo "This is already in place. Nothing was changed."
  exit 0
fi
if ! grep -q "export const INACTIVITY_MS" "$config"; then
  echo "INACTIVITY_MS was not found in $config. Nothing was changed. This is the file:" >&2
  cat "$config" >&2
  exit 1
fi
patch_file="$(mktemp)"
trap 'rm -f "$patch_file"' EXIT
cat > "$patch_file" <<'UNLOCK_PATCH'
diff --git a/apps/mobile/app.json b/apps/mobile/app.json
index 209d613..05ac9e5 100644
--- a/apps/mobile/app.json
+++ b/apps/mobile/app.json
@@ -32,6 +32,12 @@
       "expo-router",
       "expo-secure-store",
       "expo-localization",
+      [
+        "expo-local-authentication",
+        {
+          "faceIDPermission": "SportJournal bruker Face ID til å låse opp appen. / SportJournal uses Face ID to unlock the app."
+        }
+      ],
       [
         "expo-camera",
         {
diff --git a/apps/mobile/package.json b/apps/mobile/package.json
index 712aeaa..f0f4b31 100644
--- a/apps/mobile/package.json
+++ b/apps/mobile/package.json
@@ -13,6 +13,7 @@
     "expo-file-system": "~58.0.18",
     "expo-image-picker": "~58.0.10",
     "expo-linking": "~58.0.18",
+    "expo-local-authentication": "~58.0.3",
     "expo-localization": "~58.0.5",
     "expo-print": "~58.0.9",
     "expo-router": "~58.1.2",
diff --git a/apps/mobile/src/app/(tabs)/settings.js b/apps/mobile/src/app/(tabs)/settings.js
index 9c962b7..9cea7ca 100644
--- a/apps/mobile/src/app/(tabs)/settings.js
+++ b/apps/mobile/src/app/(tabs)/settings.js
@@ -1,16 +1,22 @@
 // src/app/(tabs)/settings.js
+import { useEffect, useState } from 'react';
 import { StyleSheet, Text } from 'react-native';
 import { LanguagePicker } from '../../components/LanguagePicker';
 import { Passkeys } from '../../components/Passkeys';
 import { Button, Card, Row, Screen } from '../../components/ui';
-import { INACTIVITY_MS } from '../../config';
+import { INACTIVITY_MS, LOCKED_MS } from '../../config';
 import { useSession } from '../../context/session';
 import { useLanguage } from '../../i18n';
+import { canUnlock } from '../../lib/unlock';
 import { colors } from '../../theme';
 
 export default function Settings() {
   const { t } = useLanguage();
   const { session, signOut } = useSession();
+  const [locks, setLocks] = useState(false);
+  useEffect(() => {
+    canUnlock().then(setLocks);
+  }, []);
   if (!session) return null;
 
   const { name, role } = session.user;
@@ -25,7 +31,12 @@ export default function Settings() {
       </Card>
       <Passkeys />
       <Card title={t('SETTINGS_SECURITY')}>
-        <Text style={styles.text}>{t('SETTINGS_SECURITY_INFO', { minutes: INACTIVITY_MS / 60000 })}</Text>
+        <Text style={styles.text}>
+          {t(locks ? 'SETTINGS_SECURITY_INFO' : 'SETTINGS_SECURITY_NO_LOCK', {
+            minutes: INACTIVITY_MS / 60000,
+            signOut: LOCKED_MS / 60000,
+          })}
+        </Text>
       </Card>
       <Button title={t('AUTH_SIGN_OUT')} onPress={() => signOut()} variant="secondary" />
     </Screen>
diff --git a/apps/mobile/src/app/_layout.js b/apps/mobile/src/app/_layout.js
index ac6aac6..39c70a8 100644
--- a/apps/mobile/src/app/_layout.js
+++ b/apps/mobile/src/app/_layout.js
@@ -1,6 +1,7 @@
 // apps/mobile/src/app/_layout.js
 import { Stack } from 'expo-router';
 import { StatusBar } from 'expo-status-bar';
+import { LockScreen } from '../components/LockScreen';
 import { ScreenGuard } from '../components/ScreenGuard';
 import { SessionProvider, useSession } from '../context/session';
 import { deleteExports } from '../lib/exportFile';
@@ -57,7 +58,9 @@ export default function RootLayout() {
       <SessionProvider>
         <ScreenGuard />
         <StatusBar style="dark" />
-        <Navigation />
+        <LockScreen>
+          <Navigation />
+        </LockScreen>
       </SessionProvider>
     </LanguageProvider>
   );
diff --git a/apps/mobile/src/components/LockScreen.js b/apps/mobile/src/components/LockScreen.js
new file mode 100644
index 0000000..51d14dc
--- /dev/null
+++ b/apps/mobile/src/components/LockScreen.js
@@ -0,0 +1,82 @@
+// apps/mobile/src/components/LockScreen.js
+// Covers the app after some minutes without activity. What the doctor was writing is still
+// there underneath, but can't be seen, touched or read aloud until the phone has been unlocked.
+import { useEffect, useState } from 'react';
+import { BackHandler, Keyboard, StyleSheet, Text, View } from 'react-native';
+import { useSafeAreaInsets } from 'react-native-safe-area-context';
+import { useSession } from '../context/session';
+import { useLanguage } from '../i18n';
+import { askToUnlock } from '../lib/unlock';
+import { colors, maxWidth, space } from '../theme';
+import { Button, Notice } from './ui';
+
+export function LockScreen({ children }) {
+  const { locked } = useSession();
+  return (
+    <View style={styles.fill}>
+      <View
+        style={styles.fill}
+        pointerEvents={locked ? 'none' : 'auto'}
+        accessibilityElementsHidden={locked}
+        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
+        aria-hidden={locked}
+      >
+        {children}
+      </View>
+      {locked ? <Cover /> : null}
+    </View>
+  );
+}
+
+function Cover() {
+  const { t } = useLanguage();
+  const { session, unlock, signOut } = useSession();
+  const insets = useSafeAreaInsets();
+  const [asking, setAsking] = useState(false);
+  const [failed, setFailed] = useState(false);
+
+  useEffect(() => {
+    Keyboard.dismiss();
+    // The back button must not move the page underneath
+    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
+    return () => subscription.remove();
+  }, []);
+
+  async function open() {
+    if (asking) return;
+    setAsking(true);
+    setFailed(false);
+    const answer = await askToUnlock({ message: t('LOCK_PROMPT'), cancel: t('CANCEL') });
+    setAsking(false);
+    if (answer === 'OK') unlock();
+    else setFailed(answer === 'FAILED');
+  }
+
+  return (
+    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.cover, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
+      <View style={styles.column}>
+        <Text accessibilityRole="header" style={styles.title}>
+          {t('LOCK_TITLE')}
+        </Text>
+        <Text style={styles.text}>{t('LOCK_HELP', { name: session?.user.name ?? '' })}</Text>
+        {failed ? <Notice tone="danger">{t('LOCK_FAILED')}</Notice> : null}
+        <Button title={t('LOCK_OPEN')} onPress={open} loading={asking} />
+        <Button title={t('AUTH_SIGN_OUT')} onPress={() => signOut()} variant="secondary" disabled={asking} />
+      </View>
+    </View>
+  );
+}
+
+const styles = StyleSheet.create({
+  fill: { flex: 1 },
+  cover: {
+    zIndex: 1000,
+    elevation: 1000,
+    alignItems: 'center',
+    justifyContent: 'center',
+    backgroundColor: colors.background,
+  },
+  column: { width: '100%', maxWidth, padding: space.md, gap: space.md },
+  title: { fontSize: 26, fontWeight: '700', color: colors.text },
+  text: { fontSize: 16, lineHeight: 22, color: colors.text },
+});
diff --git a/apps/mobile/src/context/session.js b/apps/mobile/src/context/session.js
index ab9a13c..7b6a0db 100644
--- a/apps/mobile/src/context/session.js
+++ b/apps/mobile/src/context/session.js
@@ -3,7 +3,8 @@ import { createContext, useCallback, useContext, useEffect, useMemo, useRef, use
 import { AppState, Platform, View } from 'react-native';
 import * as authApi from '../api/auth';
 import { request } from '../api/client';
-import { INACTIVITY_MS } from '../config';
+import { INACTIVITY_MS, LOCKED_MS } from '../config';
+import { canUnlock } from '../lib/unlock';
 
 const SessionContext = createContext(null);
 
@@ -11,25 +12,43 @@ export function SessionProvider({ children }) {
   // Kept in memory only, so nothing is left on the device after a restart
   const [session, setSession] = useState(null);
   const [expired, setExpired] = useState(false);
+  const [locked, setLocked] = useState(false);
   const lastActive = useRef(0);
+  const isLocked = useRef(false); // The same as locked, for what happens between two drawings
+  const mayLock = useRef(false);
+
+  const changeLock = useCallback((value) => {
+    isLocked.current = value;
+    setLocked(value);
+  }, []);
 
   const markActive = useCallback(() => {
-    lastActive.current = Date.now();
+    // Touching the lock screen is not activity
+    if (!isLocked.current) lastActive.current = Date.now();
   }, []);
 
+  const unlock = useCallback(() => {
+    // It can have waited too long while the phone was asking
+    if (Date.now() - lastActive.current >= LOCKED_MS) return;
+    lastActive.current = Date.now();
+    changeLock(false);
+  }, [changeLock]);
+
   const signIn = useCallback((nextSession) => {
     lastActive.current = Date.now();
+    changeLock(false);
     setExpired(false);
     setSession(nextSession);
-  }, []);
+  }, [changeLock]);
 
   const signOut = useCallback(
     (becauseInactive = false) => {
       if (session) authApi.logout(session.token).catch(() => {});
       setExpired(becauseInactive);
+      changeLock(false);
       setSession(null);
     },
-    [session]
+    [session, changeLock]
   );
 
   const setUser = useCallback((user) => {
@@ -39,13 +58,23 @@ export function SessionProvider({ children }) {
   useEffect(() => {
     if (!session) return undefined;
 
+    const findOut = () =>
+      canUnlock().then((value) => {
+        mayLock.current = value;
+      });
+    findOut();
     const check = () => {
-      if (Date.now() - lastActive.current >= INACTIVITY_MS) signOut(true);
+      const idle = Date.now() - lastActive.current;
+      if (idle < INACTIVITY_MS) return;
+      if (!mayLock.current || idle >= LOCKED_MS) signOut(true);
+      else if (!isLocked.current) changeLock(true);
     };
     const timer = setInterval(check, 5000);
     // Timers pause in the background, so check again on return
     const subscription = AppState.addEventListener('change', (state) => {
-      if (state === 'active') check();
+      if (state !== 'active') return;
+      check();
+      findOut(); // The screen lock may have been turned on or off
     });
 
     const events = Platform.OS === 'web' ? ['keydown', 'pointerdown', 'wheel'] : [];
@@ -56,10 +85,10 @@ export function SessionProvider({ children }) {
       subscription.remove();
       events.forEach((name) => window.removeEventListener(name, markActive));
     };
-  }, [session, signOut, markActive]);
+  }, [session, signOut, markActive, changeLock]);
 
   return (
-    <SessionContext.Provider value={{ session, expired, signIn, signOut, setUser, markActive }}>
+    <SessionContext.Provider value={{ session, expired, locked, signIn, signOut, unlock, setUser, markActive }}>
       <View
         style={{ flex: 1 }}
         onStartShouldSetResponderCapture={() => {
diff --git a/apps/mobile/src/i18n/locales/en.json b/apps/mobile/src/i18n/locales/en.json
index 59f3bcc..25d63d5 100644
--- a/apps/mobile/src/i18n/locales/en.json
+++ b/apps/mobile/src/i18n/locales/en.json
@@ -208,6 +208,11 @@
   "ITEM_END": "End",
   "ITEM_ENDED": "Ended {date}: {name}",
   "ITEM_END_CONFIRM": "End \"{name}\"? It stays visible as earlier information.",
+  "LOCK_FAILED": "Couldn't unlock. Try again, or sign out.",
+  "LOCK_HELP": "The app is locked because it hasn't been used. What you wrote is still here. Signed in: {name}.",
+  "LOCK_OPEN": "Unlock",
+  "LOCK_PROMPT": "Unlock SportJournal",
+  "LOCK_TITLE": "SportJournal is locked",
   "MEDICATION_ADD": "Add medicine",
   "MEDICATION_DETAILS": "Other information, such as effect and side effects",
   "MEDICATION_NAME": "Medicine",
@@ -316,7 +321,8 @@
   "ROLE_DOCTOR": "Doctor",
   "SETTINGS_LANGUAGE": "Language",
   "SETTINGS_SECURITY": "Security",
-  "SETTINGS_SECURITY_INFO": "You are signed out automatically after {minutes} minutes without activity, and when the app restarts.",
+  "SETTINGS_SECURITY_INFO": "The app locks after {minutes} minutes without activity. You open it again with your fingerprint, Face ID or screen lock. You are signed out after {signOut} minutes, and when the app restarts.",
+  "SETTINGS_SECURITY_NO_LOCK": "You are signed out automatically after {minutes} minutes without activity, and when the app restarts.",
   "SETTINGS_USER": "Signed in as",
   "SHEET_ALL": "Choose all",
   "SHEET_CHOOSE": "Who is going?",
diff --git a/apps/mobile/src/i18n/locales/no.json b/apps/mobile/src/i18n/locales/no.json
index cef81f6..4e85dc3 100644
--- a/apps/mobile/src/i18n/locales/no.json
+++ b/apps/mobile/src/i18n/locales/no.json
@@ -208,6 +208,11 @@
   "ITEM_END": "Avslutt",
   "ITEM_ENDED": "Avsluttet {date}: {name}",
   "ITEM_END_CONFIRM": "Avslutte «{name}»? Den blir stående som tidligere opplysning.",
+  "LOCK_FAILED": "Kunne ikke låse opp. Prøv igjen, eller logg ut.",
+  "LOCK_HELP": "Appen er låst fordi den ikke har vært i bruk. Det du skrev, er fortsatt her. Innlogget: {name}.",
+  "LOCK_OPEN": "Lås opp",
+  "LOCK_PROMPT": "Lås opp SportJournal",
+  "LOCK_TITLE": "SportJournal er låst",
   "MEDICATION_ADD": "Legg til legemiddel",
   "MEDICATION_DETAILS": "Annet, for eksempel virkning og bivirkninger",
   "MEDICATION_NAME": "Legemiddel",
@@ -316,7 +321,8 @@
   "ROLE_DOCTOR": "Lege",
   "SETTINGS_LANGUAGE": "Språk",
   "SETTINGS_SECURITY": "Sikkerhet",
-  "SETTINGS_SECURITY_INFO": "Du logges ut automatisk etter {minutes} minutter uten aktivitet, og når appen startes på nytt.",
+  "SETTINGS_SECURITY_INFO": "Appen låses etter {minutes} minutter uten aktivitet. Du åpner den igjen med fingeravtrykk, Face ID eller skjermlås. Du logges ut etter {signOut} minutter, og når appen startes på nytt.",
+  "SETTINGS_SECURITY_NO_LOCK": "Du logges ut automatisk etter {minutes} minutter uten aktivitet, og når appen startes på nytt.",
   "SETTINGS_USER": "Innlogget som",
   "SHEET_ALL": "Velg alle",
   "SHEET_CHOOSE": "Hvem skal være med?",
diff --git a/apps/mobile/src/lib/unlock.js b/apps/mobile/src/lib/unlock.js
new file mode 100644
index 0000000..8593aee
--- /dev/null
+++ b/apps/mobile/src/lib/unlock.js
@@ -0,0 +1,27 @@
+// apps/mobile/src/lib/unlock.js
+// Asks the phone for fingerprint, Face ID or the screen lock. The phone does the check itself,
+// so SportJournal never sees or stores the fingerprint or face.
+import * as LocalAuthentication from 'expo-local-authentication';
+
+// A phone without a screen lock can't tell who is holding it
+export async function canUnlock() {
+  const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
+  return level !== LocalAuthentication.SecurityLevel.NONE;
+}
+
+const cancelled = ['user_cancel', 'system_cancel', 'app_cancel'];
+
+// 'OK', 'CANCELLED' or 'FAILED'
+export async function askToUnlock({ message, cancel }) {
+  try {
+    const result = await LocalAuthentication.authenticateAsync({
+      promptMessage: message,
+      cancelLabel: cancel,
+      biometricsSecurityLevel: 'strong',
+    });
+    if (result.success) return 'OK';
+    return cancelled.includes(result.error) ? 'CANCELLED' : 'FAILED';
+  } catch {
+    return 'FAILED';
+  }
+}
diff --git a/apps/mobile/src/lib/unlock.web.js b/apps/mobile/src/lib/unlock.web.js
new file mode 100644
index 0000000..a239674
--- /dev/null
+++ b/apps/mobile/src/lib/unlock.web.js
@@ -0,0 +1,4 @@
+// apps/mobile/src/lib/unlock.web.js
+// A browser can't ask for this, so there the person is signed out instead
+export const canUnlock = async () => false;
+export const askToUnlock = async () => 'FAILED';
diff --git a/package-lock.json b/package-lock.json
index f758a92..554491c 100644
--- a/package-lock.json
+++ b/package-lock.json
@@ -55,6 +55,7 @@
         "expo-file-system": "~58.0.18",
         "expo-image-picker": "~58.0.10",
         "expo-linking": "~58.0.18",
+        "expo-local-authentication": "~58.0.3",
         "expo-localization": "~58.0.5",
         "expo-print": "~58.0.9",
         "expo-router": "~58.1.2",
@@ -6531,6 +6532,18 @@
         "react-native": "*"
       }
     },
+    "node_modules/expo-local-authentication": {
+      "version": "58.0.3",
+      "resolved": "https://registry.npmjs.org/expo-local-authentication/-/expo-local-authentication-58.0.3.tgz",
+      "integrity": "sha512-noeEnLGIjzawKsNF1mdzx6hUTihaD89AsiWdZGhZFfktwFU9P0dCEn9ed3D3E8WmEGNoejWnNUfImEB3HwIznQ==",
+      "license": "MIT",
+      "dependencies": {
+        "invariant": "^2.2.4"
+      },
+      "peerDependencies": {
+        "expo": "*"
+      }
+    },
     "node_modules/expo-localization": {
       "version": "58.0.5",
       "resolved": "https://registry.npmjs.org/expo-localization/-/expo-localization-58.0.5.tgz",
UNLOCK_PATCH
# Changes nothing if any part doesn't fit
if ! git apply --check "$patch_file"; then
  echo "The code doesn't match. Nothing was changed." >&2
  exit 1
fi
git apply "$patch_file"
# Your own version of this file is kept. Only the new time is added.
if ! grep -q "export const LOCKED_MS" "$config"; then
  cat >> "$config" <<'CONFIG'

// INACTIVITY_MS locks the app. A phone without a screen lock, and the browser, sign out instead.
// Sign out after this long, also when locked. The API ends the session at the same time.
export const LOCKED_MS = 30 * 60 * 1000;
CONFIG
fi
echo "Done. Now run: npm install"
echo "Your setting in $config, normally 5 * 60 * 1000 (5 minutes):"
grep "export const INACTIVITY_MS" "$config"
