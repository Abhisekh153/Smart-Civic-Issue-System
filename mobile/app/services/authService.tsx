
import * as SecureStore from "expo-secure-store";

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  avatar?: string;
  role?: string;
}

export interface GoogleLoginResult {
  token: string;
  user: AuthUser;
}

const TOKEN_KEY = "civic_lens_access_token";

// Google authentication is temporarily disabled.

export async function googleLogin(): Promise<GoogleLoginResult | null> {
  return null;
}

export async function getSavedToken(): Promise<string | null> {
  return null;
}

export async function getCurrentUser(_token: string): Promise<AuthUser> {
  throw new Error("Authentication is currently disabled.");
}

export async function logout(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
