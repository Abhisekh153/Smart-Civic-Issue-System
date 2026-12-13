
import React, { useEffect, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { COLORS as C } from "../../constants/theme";
import { supabase } from "../config/supabase";

export default function ProfileScreen() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      const { data, error } = await supabase.auth.getUser();

      if (error) {
        console.warn("Could not load profile:", error.message);
      }

      setUser(data.user);
      setLoading(false);
    }

    loadUser();
  }, []);

  async function logout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      Alert.alert("Could not log out", error.message);
    }
  }

  if (loading) {
    return (
      <View style={s.loading}>
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  const name =
    user?.user_metadata?.full_name ||
    "Civic Lens Citizen";

  const email = user?.email || "";

  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part: string) => part[0]?.toUpperCase())
      .join("") || "CL";

  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.content}
    >
      <View style={s.header}>
        <View style={s.logo}>
          <Ionicons
            name="stats-chart"
            size={24}
            color={C.white}
          />
        </View>

        <Text style={s.heading}>Profile</Text>

        <View style={{ width: 44 }} />
      </View>

      <View style={s.profileCard}>
        <View style={s.avatar}>
          <Text style={s.initials}>{initials}</Text>
        </View>

        <Text style={s.name}>{name}</Text>
        <Text style={s.email}>{email}</Text>

        <View style={s.divider} />

        <Text style={s.member}>Civic Lens account</Text>
      </View>

      <View style={s.group}>
        {[
          {
            icon: "person-outline",
            title: "Personal information",
            value: name,
          },
          {
            icon: "mail-outline",
            title: "Email address",
            value: email,
          },
          {
            icon: "shield-checkmark-outline",
            title: "Account security",
            value: "Email and password",
          },
        ].map((item) => (
          <View key={item.title} style={s.item}>
            <View style={s.itemIcon}>
              <Ionicons
                name={item.icon as any}
                size={21}
                color={C.primary}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={s.itemTitle}>
                {item.title}
              </Text>

              <Text style={s.itemValue}>
                {item.value}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <Pressable style={s.logout} onPress={logout}>
        <Ionicons
          name="log-out-outline"
          size={20}
          color={C.danger}
        />

        <Text style={s.logoutText}>Log out</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: C.background,
  },

  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  content: {
    padding: 14,
    paddingTop: 12,
    paddingBottom: 30,
  },

  header: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },

  logo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  heading: {
    fontSize: 19,
    fontWeight: "900",
    color: C.text,
  },

  profileCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    padding: 23,
    alignItems: "center",
    marginTop: 5,
    marginBottom: 15,
  },

  avatar: {
    width: 90,
    height: 90,
    borderRadius: 28,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  initials: {
    fontSize: 28,
    color: C.white,
    fontWeight: "900",
  },

  name: {
    fontSize: 21,
    color: C.text,
    marginTop: 13,
  },

  email: {
    fontSize: 11,
    color: C.muted,
    marginTop: 5,
  },

  divider: {
    height: 1,
    backgroundColor: C.border,
    width: "100%",
    marginVertical: 20,
  },

  member: {
    fontSize: 12,
    color: C.primary,
    fontWeight: "800",
  },

  group: {
    backgroundColor: C.white,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 15,
    marginBottom: 14,
  },

  item: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },

  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: C.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  itemTitle: {
    fontSize: 12,
    color: C.text,
    fontWeight: "900",
  },

  itemValue: {
    fontSize: 11,
    color: C.muted,
    marginTop: 4,
  },

  logout: {
    height: 58,
    borderRadius: 18,
    backgroundColor: "#FFF2F1",
    borderWidth: 1,
    borderColor: "#F4D8D5",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  logoutText: {
    color: C.danger,
    fontWeight: "900",
  },
});
