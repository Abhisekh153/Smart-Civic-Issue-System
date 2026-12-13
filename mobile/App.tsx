import React, { useState, useEffect } from "react";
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

import { COLORS as C } from "./constants/theme";
import {
  AuthResult,
  AuthUser,
  getSavedToken,
  getCurrentUser,
  logout,
} from "./app/services/authService";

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

function AppContent() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    async function restoreSession() {
      try {
        const savedToken = await getSavedToken();

        if (savedToken) {
          const currentUser = await getCurrentUser(savedToken);
          setToken(savedToken);
          setUser(currentUser);
          setScreen("home");
        }
      } catch {
        await logout();
      } finally {
        setLoading(false);
      }
    }

    restoreSession();
  }, []);

  function handleAuthSuccess(result: AuthResult) {
    setToken(result.token);
    setUser(result.user);
    setScreen("home");
  }

  async function handleLogout() {
    await logout();
    setToken(null);
    setUser(null);
    setScreen("welcome");
  }

  const navigate = (next: string) => {
    const nextScreen = next as Screen;
    if (nextScreen === "home" || nextScreen === "reports") {
      setRefreshTrigger((prev) => prev + 1);
    }
    setScreen(nextScreen);
  };

  const isMainScreen = [
    "home",
    "report",
    "reports",
    "profile",
  ].includes(screen);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={C.primary} />
        </View>
      </SafeAreaView>
    );
  }

  function renderScreen() {
    switch (screen) {
      case "welcome":
        return <WelcomeScreen onNavigate={navigate} />;

      case "signup":
        return (
          <SignupScreen
            onNavigate={navigate}
            onAuthSuccess={handleAuthSuccess}
          />
        );

      case "login":
        return (
          <LoginScreen
            onNavigate={navigate}
            onAuthSuccess={handleAuthSuccess}
          />
        );

      case "home":
        return (
          <HomeScreen
            onNavigate={navigate}
            user={user}
            token={token}
            refreshTrigger={refreshTrigger}
          />
        );

      case "report":
        return (
          <ReportScreen
            user={user}
            token={token}
            onNavigate={navigate}
            onSubmitted={() => setRefreshTrigger((prev) => prev + 1)}
          />
        );

      case "reports":
        return (
          <ReportsScreen
            user={user}
            token={token}
            refreshTrigger={refreshTrigger}
          />
        );

      case "profile":
        return (
          <ProfileScreen
            user={user}
            token={token}
            onLogout={handleLogout}
          />
        );

      default:
        return <WelcomeScreen onNavigate={navigate} />;
    }
  }

  const tabs = [
    { name: "home", label: "Home", icon: "home-outline" },
    { name: "report", label: "Report", icon: "add" },
    { name: "reports", label: "My Reports", icon: "document-text-outline" },
    { name: "profile", label: "Profile", icon: "person-outline" },
  ] as const;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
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
                >
                  <View
                    style={[
                      styles.tabIcon,
                      active && tab.name === "report" && styles.reportIcon,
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
                    style={[styles.tabLabel, active && styles.activeLabel]}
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

  loadingContainer: {
    flex: 1,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
  },

  screen: {
    flex: 1,
  },

  bottomBar: {
    height: 72,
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
    height: 32,
    minWidth: 38,
    alignItems: "center",
    justifyContent: "center",
  },

  reportIcon: {
    backgroundColor: C.primary,
    borderRadius: 13,
    width: 42,
    height: 38,
  },

  tabLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#8A9992",
  },

  activeLabel: {
    color: C.primary,
    fontWeight: "900",
  },
});
