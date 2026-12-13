
import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  console.warn(
    "Supabase credentials missing. Check your mobile/.env file."
  );
}

export const supabase = createClient(
  supabaseUrl || "https://dambtjcvuztygyilqgql.supabase.co",
  supabasePublishableKey || "sb_publishable_QAjrGewdj8WOmxl0IG3Omw_-f5Mu7n6",
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
