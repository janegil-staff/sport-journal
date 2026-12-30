// apps/mobile/app.config.js
// Adds what differs between builds to app.json. PASSKEY_DOMAIN is set for each profile in
// eas.json: the web admin's address, without https://.
module.exports = ({ config }) => {
  const domain = process.env.PASSKEY_DOMAIN;
  return {
    ...config,
    ios: { ...config.ios, ...(domain && { associatedDomains: [`webcredentials:${domain}`] }) },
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
