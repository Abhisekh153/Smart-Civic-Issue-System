
import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { COLORS as C } from "../../constants/theme";
import { supabase } from "../config/supabase";

type Props = {
  onNavigate: (screen: string) => void;
};

export default function LoginScreen({ onNavigate }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success">("error");

  function showMessage(text: string, type: "error" | "success" = "error") {
    setMessage(text);
    setMessageType(type);
  }

  async function login() {
    const cleanEmail = email.trim().toLowerCase();

    setMessage("");

    if (!cleanEmail || !password) {
      showMessage("Please enter your email address and password.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showMessage("Please enter a valid email address.");
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const lowerMessage = error.message.toLowerCase();

        if (lowerMessage.includes("email not confirmed")) {
          showMessage(
            "Your email has not been verified yet. Please check your inbox for the confirmation link."
          );
        } else if (
          lowerMessage.includes("invalid login credentials")
        ) {
          showMessage(
            "Incorrect email or password. Check your details and try again."
          );
        } else {
          showMessage(error.message);
        }
      }
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : "Unable to connect. Check your internet connection."
      );
    } finally {
      setLoading(false);
    }
  }

  async function forgotPassword() {
    const cleanEmail = email.trim().toLowerCase();

    setMessage("");

    if (!cleanEmail) {
      showMessage("Enter your email address first.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showMessage("Please enter a valid email address.");
      return;
    }

    setResetLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        cleanEmail
      );

      if (error) {
        showMessage(error.message);
      } else {
        showMessage(
          "If an account exists for this email, a password reset link has been sent.",
          "success"
        );
      }
    } catch {
      showMessage("Unable to send the reset email. Please try again.");
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable
        style={s.back}
        onPress={() => onNavigate("welcome")}
      >
        <Ionicons name="chevron-back" size={25} color={C.text} />
      </Pressable>

      <View style={s.logo}>
        <Ionicons name="stats-chart" size={28} color={C.white} />
      </View>

      <Text style={s.eyebrow}>WELCOME BACK</Text>
      <Text style={s.heading}>Log in to Civic</Text>

      <Text style={s.subtitle}>
        Continue making a difference in your neighbourhood.
      </Text>

      <Text style={s.label}>Email address</Text>

      <View style={s.field}>
        <Ionicons name="mail-outline" size={20} color={C.muted} />
        <TextInput
          style={s.input}
          placeholder="you@example.com"
          placeholderTextColor="#9AA6A0"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setMessage("");
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          editable={!loading && !resetLoading}
          returnKeyType="next"
        />
      </View>

      <Text style={s.label}>Password</Text>

      <View style={s.field}>
        <Ionicons name="lock-closed-outline" size={20} color={C.muted} />
        <TextInput
          style={s.input}
          placeholder="Enter your password"
          placeholderTextColor="#9AA6A0"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setMessage("");
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          editable={!loading && !resetLoading}
          onSubmitEditing={login}
          returnKeyType="done"
        />
      </View>

      {message ? (
        <View
          style={[
            s.messageBox,
            messageType === "success"
              ? s.successBox
              : s.errorBox,
          ]}
        >
          <Ionicons
            name={
              messageType === "success"
                ? "checkmark-circle-outline"
                : "alert-circle-outline"
            }
            size={19}
            color={messageType === "success" ? "#26734D" : "#B42318"}
          />
          <Text
            style={[
              s.messageText,
              messageType === "success"
                ? s.successText
                : s.errorText,
            ]}
          >
            {message}
          </Text>
        </View>
      ) : null}

      <Pressable
        style={s.forgot}
        onPress={forgotPassword}
        disabled={loading || resetLoading}
      >
        {resetLoading ? (
          <ActivityIndicator size="small" color={C.primary} />
        ) : (
          <Text style={s.link}>Forgot password?</Text>
        )}
      </Pressable>

      <Pressable
        style={[s.button, loading && s.disabledButton]}
        onPress={login}
        disabled={loading || resetLoading}
      >
        {loading ? (
          <ActivityIndicator color={C.white} />
        ) : (
          <Text style={s.buttonText}>Log in</Text>
        )}
      </Pressable>

      <Pressable
        style={s.bottom}
        onPress={() => onNavigate("signup")}
        disabled={loading || resetLoading}
      >
        <Text style={s.muted}>Don't have an account? </Text>
        <Text style={s.link}>Create account</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: C.white,
  },
  content: {
    padding: 28,
    paddingTop: 10,
    paddingBottom: 35,
  },
  back: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 45,
    marginBottom: 38,
  },
  eyebrow: {
    color: C.primary,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  heading: {
    fontSize: 35,
    color: C.text,
    marginTop: 10,
  },
  subtitle: {
    fontSize: 15,
    color: C.muted,
    lineHeight: 23,
    marginTop: 10,
    marginBottom: 30,
  },
  label: {
    fontSize: 13,
    fontWeight: "800",
    color: C.text,
    marginBottom: 10,
    marginTop: 17,
  },
  field: {
    minHeight: 62,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#FAFCFB",
    paddingHorizontal: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: C.text,
    paddingVertical: 12,
  },
  messageBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    padding: 12,
    borderRadius: 12,
    marginTop: 17,
  },
  errorBox: {
    backgroundColor: "#FEF0EF",
  },
  successBox: {
    backgroundColor: "#EAF7EF",
  },
  messageText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  errorText: {
    color: "#B42318",
  },
  successText: {
    color: "#26734D",
  },
  forgot: {
    alignSelf: "flex-end",
    marginTop: 15,
    minHeight: 25,
    justifyContent: "center",
  },
  link: {
    color: C.primary,
    fontWeight: "900",
  },
  button: {
    height: 62,
    backgroundColor: C.primary,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 28,
  },
  disabledButton: {
    opacity: 0.7,
  },
  buttonText: {
    color: C.white,
    fontWeight: "900",
    fontSize: 16,
  },
  bottom: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 30,
  },
  muted: {
    color: C.muted,
  },
});
