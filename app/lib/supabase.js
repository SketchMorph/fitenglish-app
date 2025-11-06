// /app/lib/supabase.js
import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Expo: 환경변수는 app.config(또는 app.json)의 EXPO_PUBLIC_* 로 노출되어야 함
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// 옵션: 환경변수 누락 시 경고
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    "[Supabase] Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY"
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,          // 모바일에서 세션 유지
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,      // 딥링크 콜백 URL 처리 비활성화(네이티브 앱)
  },
});
