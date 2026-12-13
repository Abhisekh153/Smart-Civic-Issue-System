import * as SecureStore from "expo-secure-store";
import {
  GoogleOneTapSignIn,
  isSuccessResponse,
  isNoSavedCredentialFoundResponse,
  isCancelledResponse,
} from "react-native-nitro-google-signin";

import {
  GOOGLE_WEB_CLIENT_ID,
  API_BASE_URL,
} from "../config/auth";

export interface AuthUser {
  id: string;
  user_id?: number;
  email: string;
  name?: string;
  phone?: string;
  avatar?: string;
  role?: string;
}

export interface AuthResult {
  token: string;
  user: AuthUser;
}

export type GoogleLoginResult = AuthResult;

interface BackendAuthResponse {
  success?: boolean;
  access_token?: string;
  user?: AuthUser;
  message?: string;
}

interface BackendMeResponse {
  success?: boolean;
  user?: AuthUser;
  message?: string;
}

const TOKEN_KEY = "civic_lens_access_token";

GoogleOneTapSignIn.configure({
  webClientId: GOOGLE_WEB_CLIENT_ID,
});

function normalizeUser(raw: AuthUser): AuthUser {
  return {
    ...raw,
    id: raw.id ? String(raw.id) : String(raw.user_id ?? ""),
  };
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string,
  phone: string = ""
): Promise<AuthResult> {
  const response = await fetch(`${API_BASE_URL}/api/citizen/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      password,
    }),
  });

  const data: BackendAuthResponse = await response.json();

  if (!response.ok || !data.success || !data.access_token || !data.user) {
    throw new Error(data.message || "Could not create account.");
  }

  await SecureStore.setItemAsync(TOKEN_KEY, data.access_token);

  return {
    token: data.access_token,
    user: normalizeUser(data.user),
  };
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthResult> {
  const response = await fetch(`${API_BASE_URL}/api/citizen/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });

  const data: BackendAuthResponse = await response.json();

  if (!response.ok || !data.success || !data.access_token || !data.user) {
    throw new Error(data.message || "Invalid email or password.");
  }

  await SecureStore.setItemAsync(TOKEN_KEY, data.access_token);

  return {
    token: data.access_token,
    user: normalizeUser(data.user),
  };
}

export async function googleLogin(): Promise<GoogleLoginResult | null> {
  await GoogleOneTapSignIn.checkPlayServices();

  let response = await GoogleOneTapSignIn.signIn();

  if (isNoSavedCredentialFoundResponse(response)) {
    response = await GoogleOneTapSignIn.createAccount();
  }

  if (isNoSavedCredentialFoundResponse(response)) {
    response = await GoogleOneTapSignIn.presentExplicitSignIn();
  }

  if (isCancelledResponse(response)) {
    return null;
  }

  if (!isSuccessResponse(response)) {
    throw new Error("Google sign-in could not be completed.");
  }

  const { idToken } = response.data;

  if (!idToken) {
    throw new Error("Google did not return an ID token.");
  }

  const result = await fetch(`${API_BASE_URL}/api/auth/google`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id_token: idToken,
    }),
  });

  const data: BackendAuthResponse = await result.json();

  if (!result.ok || !data.access_token || !data.user) {
    throw new Error(data.message || "Backend authentication failed.");
  }

  await SecureStore.setItemAsync(TOKEN_KEY, data.access_token);

  return {
    token: data.access_token,
    user: normalizeUser(data.user),
  };
}

export async function getSavedToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function getCurrentUser(token: string): Promise<AuthUser> {
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error("Session expired.");
  }

  const data: BackendMeResponse | AuthUser = await response.json();
  const user = "user" in data && data.user ? data.user : (data as AuthUser);

  if (!user || !user.email) {
    throw new Error("Invalid user profile response.");
  }

  return normalizeUser(user);
}

export async function logout(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  try {
    await GoogleOneTapSignIn.signOut();
  } catch {
    // Ignore if Google One Tap was not active for an email/password session
  }
}
