
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  StatusBar,
  ActivityIndicator,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import {
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";

import { COLORS as C } from "./constants/theme";
import { supabase } from "./app/config/supabase";

import WelcomeScreen from "./app/screens/WelcomeScreen";
import SignupScreen from "./app/screens/SignupScreen";
import LoginScreen from "./app/screens/LoginScreen";
import HomeScreen from "./app/screens/HomeScreen";
import ReportScreen from "./app/screens/ReportScreen";
import ReportsScreen from "./app/screens/ReportsScreen";
import ProfileScreen from "./app/screens/ProfileScreen";

type Screen =
  | "welcome"
  | "signup"
  | "login"
  | "home"
  | "report"
  | "reports"
  | "profile";

const tabs = [
  { name: "home", label: "Home", icon: "home-outline" },
  { name: "report", label: "Report", icon: "add" },
  { name: "reports", label: "My Reports", icon: "document-text-outline" },
  { name: "profile", label: "Profile", icon: "person-outline" },
] as const;

function AppContent() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      setSession(nextSession);

      if (event === "INITIAL_SESSION") {
        setScreen(nextSession ? "home" : "welcome");
        setCheckingSession(false);
      }

      if (event === "SIGNED_IN" && nextSession) {
        setScreen("home");
      }

      if (event === "SIGNED_OUT") {
        setScreen("welcome");
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const navigate = (next: string) => {
    const allowed: Screen[] = [
      "welcome",
      "signup",
      "login",
      "home",
      "report",
      "reports",
      "profile",
    ];

    if (!allowed.includes(next as Screen)) return;

    const destination = next as Screen;

    if (
      !session &&
      ["home", "report", "reports", "profile"].includes(destination)
    ) {
      setScreen("login");
      return;
    }

    setScreen(destination);
  };

  function renderScreen() {
    if (!session) {
      if (screen === "signup") {
        return <SignupScreen onNavigate={navigate} />;
      }

      if (screen === "login") {
        return <LoginScreen onNavigate={navigate} />;
      }

      return <WelcomeScreen onNavigate={navigate} />;
    }

    switch (screen) {
      case "report":
        return <ReportScreen />;
      case "reports":
        return <ReportsScreen />;
      case "profile":
        return <ProfileScreen />;
      case "home":
      default:
        return <HomeScreen onNavigate={navigate} />;
    }
  }

  const isMainScreen =
    !!session &&
    ["home", "report", "reports", "profile"].includes(screen);

  if (checkingSession) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={C.primary} />
        <Text style={styles.loadingText}>Loading Civic Lens...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.container}>
        <View style={styles.screen}>{renderScreen()}</View>

        {isMainScreen && (
          <View style={styles.bottomBar}>
            {tabs.map((tab) => {
              const active = screen === tab.name;

              return (
                <Pressable
                  key={tab.name}
                  style={styles.tab}
                  onPress={() => navigate(tab.name)}
                  accessibilityRole="button"
                  accessibilityLabel={tab.label}
                >
                  <View
                    style={[
                      styles.tabIcon,
                      active &&
                        tab.name === "report" &&
                        styles.reportIcon,
                    ]}
                  >
                    <Ionicons
                      name={tab.icon as any}
                      size={tab.name === "report" ? 29 : 23}
                      color={
                        active
                          ? tab.name === "report"
                            ? C.white
                            : C.primary
                          : "#8A9992"
                      }
                    />
                  </View>

                  <Text
                    style={[
                      styles.tabLabel,
                      active && styles.activeLabel,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.background,
  },
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  screen: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.background,
  },
  loadingText: {
    color: C.muted,
    marginTop: 12,
  },
  bottomBar: {
    minHeight: 72,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 5,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  tabIcon: {
    width: 42,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  reportIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: C.primary,
    marginTop: -17,
  },
  tabLabel: {
    fontSize: 9,
    color: "#8A9992",
    fontWeight: "700",
  },
  activeLabel: {
    color: C.primary,
    fontWeight: "900",
  },
});
