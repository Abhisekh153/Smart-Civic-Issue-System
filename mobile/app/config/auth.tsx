export const GOOGLE_WEB_CLIENT_ID: string =
  "612560880532-ufuuc0vpl8vii9hnjoiejd04f5cp1rco.apps.googleusercontent.com";

// Default points to the host machine from an Android emulator.
// For a physical phone on the same Wi-Fi, set EXPO_PUBLIC_API_BASE_URL
// (for example in mobile/.env: EXPO_PUBLIC_API_BASE_URL=http://192.168.1.5:5000)
// or replace the fallback URL below with your computer's local IP.
export const API_BASE_URL: string =
  process.env.EXPO_PUBLIC_API_BASE_URL || "http://10.0.2.2:5000";
