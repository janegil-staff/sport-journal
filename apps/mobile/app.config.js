// apps/mobile/app.config.js
// Adds what differs between builds to app.json. Set for each profile in eas.json:
//   PASSKEY_DOMAIN  the web admin's address, without https://
//   IOS_BUNDLE_ID   only for test builds from another Apple account than Codelab's. Apple locks
//                   an ID to the account that uploads it first, so the real one is never used there.
module.exports = ({ config }) => {
  const domain = process.env.PASSKEY_DOMAIN;
  const bundleIdentifier = process.env.IOS_BUNDLE_ID || config.ios.bundleIdentifier;
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier, ...(domain && { associatedDomains: [`webcredentials:${domain}`] }) },
    plugins: [
      ...config.plugins,
      [
        'expo-build-properties',
        {
          android: {
            // Found by name while the app runs, so code shrinking must leave it alone
            extraProguardRules: '-keep class androidx.credentials.playservices.** { *; }',
          },
        },
      ],
    ],
  };
};
