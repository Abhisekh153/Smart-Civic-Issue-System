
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

export default function SignupScreen({ onNavigate }: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"error" | "success">("error");

  function showNotice(
    text: string,
    type: "error" | "success" = "error"
  ) {
    setNotice(text);
    setNoticeType(type);
  }

  async function createAccount() {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    setNotice("");

    if (!cleanName || !cleanEmail || !password) {
      showNotice("Please complete all the fields.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showNotice("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      showNotice("Your password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
          },
        },
      });

      if (error) {
        showNotice(error.message);
        return;
      }

      if (data.session) {
        showNotice(
          "Your account has been created successfully. Welcome to Civic Lens!",
          "success"
        );
      } else {
        showNotice(
          "Your account has been created. Please check your email and click the verification link before logging in.",
          "success"
        );
      }

      setPassword("");
    } catch (error) {
      showNotice(
        error instanceof Error
          ? error.message
          : "Unable to connect. Please check your internet connection."
      );
    } finally {
      setLoading(false);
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

      <View style={s.brandRow}>
        <View style={s.logo}>
          <Ionicons name="stats-chart" size={28} color={C.white} />
        </View>

        <View>
          <Text style={s.brand}>Civic</Text>
          <Text style={s.brandSub}>INTELLIGENCE</Text>
        </View>
      </View>

      <Text style={s.eyebrow}>JOIN YOUR COMMUNITY</Text>
      <Text style={s.heading}>Create your account</Text>

      <Text style={s.subtitle}>
        Start reporting and tracking issues in your neighbourhood.
      </Text>

      <Text style={s.label}>Full name</Text>
      <View style={s.field}>
        <Ionicons name="person-outline" size={20} color={C.muted} />
        <TextInput
          style={s.input}
          placeholder="Enter your full name"
          placeholderTextColor="#9AA6A0"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setNotice("");
          }}
          autoCapitalize="words"
          editable={!loading}
          autoComplete="name"
        />
      </View>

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
            setNotice("");
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          editable={!loading}
        />
      </View>

      <Text style={s.label}>Password</Text>
      <View style={s.field}>
        <Ionicons name="lock-closed-outline" size={20} color={C.muted} />
        <TextInput
          style={s.input}
          placeholder="Minimum 8 characters"
          placeholderTextColor="#9AA6A0"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setNotice("");
          }}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoComplete="new-password"
          editable={!loading}
        />

        <Pressable onPress={() => setShow(!show)} disabled={loading}>
          <Ionicons
            name={show ? "eye-off-outline" : "eye-outline"}
            size={21}
            color={C.muted}
          />
        </Pressable>
      </View>

      {notice ? (
        <View
          style={[
            s.noticeBox,
            noticeType === "success"
              ? s.successBox
              : s.errorBox,
          ]}
        >
          <Ionicons
            name={
              noticeType === "success"
                ? "checkmark-circle-outline"
                : "alert-circle-outline"
            }
            size={19}
            color={noticeType === "success" ? "#26734D" : "#B42318"}
          />
          <Text
            style={[
              s.noticeText,
              noticeType === "success"
                ? s.successText
                : s.errorText,
            ]}
          >
            {notice}
          </Text>
        </View>
      ) : null}

      <Pressable
        style={[s.button, loading && { opacity: 0.7 }]}
        onPress={createAccount}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={C.white} />
        ) : (
          <Text style={s.buttonText}>Create account</Text>
        )}
      </Pressable>

      <View style={s.separator}>
        <View style={s.line} />
        <Text style={s.or}>or continue with</Text>
        <View style={s.line} />
      </View>

      <Pressable
        style={s.google}
        onPress={() =>
          showNotice(
            "Google sign-in will be available once Google OAuth is configured."
          )
        }
        disabled={loading}
      >
        <Ionicons name="logo-google" size={21} color={C.text} />
        <Text style={s.googleText}>Continue with Google</Text>
      </Pressable>

      <Pressable
        style={s.bottom}
        onPress={() => onNavigate("login")}
        disabled={loading}
      >
        <Text style={s.muted}>Already have an account? </Text>
        <Text style={s.link}>Log in</Text>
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
    paddingHorizontal: 29,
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
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    marginTop: 28,
    marginBottom: 50,
  },
  logo: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    color: C.text,
    fontSize: 23,
    fontWeight: "900",
  },
  brandSub: {
    color: C.primary,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2.2,
  },
  eyebrow: {
    color: C.primary,
    fontWeight: "900",
    letterSpacing: 1.5,
    fontSize: 11,
  },
  heading: {
    color: C.text,
    fontSize: 35,
    marginTop: 10,
  },
  subtitle: {
    color: C.muted,
    fontSize: 16,
    lineHeight: 25,
    marginTop: 12,
    marginBottom: 16,
  },
  label: {
    color: C.text,
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 10,
    marginLeft: 3,
    marginTop: 18,
  },
  field: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#FAFCFB",
    borderRadius: 17,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  input: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    paddingVertical: 14,
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    padding: 12,
    borderRadius: 12,
    marginTop: 18,
  },
  errorBox: {
    backgroundColor: "#FEF0EF",
  },
  successBox: {
    backgroundColor: "#EAF7EF",
  },
  noticeText: {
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
  button: {
    height: 64,
    borderRadius: 18,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 25,
  },
  buttonText: {
    color: C.white,
    fontSize: 16,
    fontWeight: "900",
  },
  separator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 20,
    marginBottom: 25,
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: C.border,
  },
  or: {
    color: C.muted,
    fontSize: 12,
  },
  google: {
    height: 64,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 13,
  },
  googleText: {
    color: C.text,
    fontSize: 15,
    fontWeight: "800",
  },
  bottom: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 27,
  },
  muted: {
    color: C.muted,
    fontSize: 13,
  },
  link: {
    color: C.primary,
    fontWeight: "900",
    fontSize: 13,
  },
});
