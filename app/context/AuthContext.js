// app/context/AuthContext.js
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { Alert } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { supabase } from "../lib/supabase";

// 브라우저에서 OAuth 세션이 끝났으면 정리
WebBrowser.maybeCompleteAuthSession();

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // ---- 초기 세션 + onAuthStateChange 구독 ----
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (error) {
          console.warn("getSession error:", error);
        }
        if (mounted) {
          setUser(session?.user ?? null);
          setLoading(false);
        }
      } catch (e) {
        console.warn("getSession exception:", e);
        if (mounted) setLoading(false);
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      console.log("onAuthStateChange:", event);
      setUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  // ---- 이메일 로그인 ----
  const signIn = useCallback(async (email, password) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        Alert.alert("로그인 실패", error.message);
        return { ok: false, error };
      }
      setUser(data.user ?? null);
      return { ok: true, data };
    } catch (e) {
      console.warn("signIn exception:", e);
      Alert.alert("로그인 실패", e.message || "로그인 중 오류가 발생했습니다.");
      return { ok: false, error: e };
    }
  }, []);

  // ---- 이메일 회원가입 ----
  const signUp = useCallback(async (email, password) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });
      if (error) {
        Alert.alert("회원가입 실패", error.message);
        return { ok: false, error };
      }
      Alert.alert(
        "회원가입 완료",
        "확인 메일이 발송되었습니다. 메일을 확인해 주세요."
      );
      return { ok: true, data };
    } catch (e) {
      console.warn("signUp exception:", e);
      Alert.alert("회원가입 실패", e.message || "회원가입 중 오류가 발생했습니다.");
      return { ok: false, error: e };
    }
  }, []);

  // ---- 로그아웃 ----
  const signOutFn = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        Alert.alert("로그아웃 실패", error.message);
        return { ok: false, error };
      }
      setUser(null);
      return { ok: true };
    } catch (e) {
      console.warn("signOut exception:", e);
      Alert.alert("로그아웃 실패", e.message || "로그아웃 중 오류가 발생했습니다.");
      return { ok: false, error: e };
    }
  }, []);

  // ---- 구글 로그인 (이미 잘 동작하는 버전) ----
  const signInWithGoogle = useCallback(async () => {
    try {
      const redirectUri = Linking.createURL("/auth/callback");
      console.log("Google login redirectUri:", redirectUri);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUri,
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        console.warn("signInWithGoogle signInWithOAuth error:", error);
        Alert.alert("로그인 실패", error.message);
        return { ok: false, error };
      }

      const authUrl = data?.url;
      if (!authUrl) {
        Alert.alert("로그인 실패", "로그인 URL을 받지 못했습니다.");
        return { ok: false };
      }

      const result = await WebBrowser.openAuthSessionAsync(
        authUrl,
        redirectUri
      );
      console.log("openAuthSessionAsync (google) result:", result);

      if (result.type !== "success" || !result.url) {
        Alert.alert("로그인 실패", "브라우저에서 로그인이 취소되었습니다.");
        return { ok: false };
      }

      const url = result.url;
      const hashIndex = url.indexOf("#");
      if (hashIndex === -1) {
        Alert.alert("로그인 실패", "리디렉트 URL 형식이 올바르지 않습니다.");
        return { ok: false };
      }

      const hash = url.slice(hashIndex + 1);
      const params = {};
      hash.split("&").forEach((pair) => {
        if (!pair) return;
        const [k, v] = pair.split("=");
        if (!k) return;
        params[decodeURIComponent(k)] = decodeURIComponent(v || "");
      });

      if (params.error || params.error_description) {
        const msg =
          params.error_description || "로그인 중 오류가 발생했습니다.";
        Alert.alert("로그인 실패", msg);
        return { ok: false };
      }

      const accessToken = params.access_token;
      const refreshToken = params.refresh_token;

      if (!accessToken || !refreshToken) {
        Alert.alert("로그인 실패", "토큰 정보를 받지 못했습니다.");
        return { ok: false };
      }

      const { data: sessionData, error: setError } =
        await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

      if (setError) {
        console.warn("setSession (google) error:", setError);
        Alert.alert("로그인 실패", setError.message);
        return { ok: false, error: setError };
      }

      setUser(sessionData.session?.user ?? null);
      return { ok: true };
    } catch (e) {
      console.warn("signInWithGoogle exception:", e);
      Alert.alert(
        "로그인 실패",
        e.message || "구글 로그인 중 오류가 발생했습니다."
      );
      return { ok: false, error: e };
    }
  }, []);

  // ---- 카카오 로그인 ----
  const signInWithKakao = useCallback(async () => {
    try {
      const redirectUri = Linking.createURL("/auth/callback");
      console.log("카카오 login redirectUri:", redirectUri);

      // 1) Supabase 에게 Kakao OAuth URL 요청
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "kakao",
        options: {
          redirectTo: redirectUri,
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        console.warn("signInWithKakao signInWithOAuth error:", error);
        Alert.alert("로그인 실패", error.message);
        return { ok: false, error };
      }

      const authUrl = data?.url;
      if (!authUrl) {
        Alert.alert("로그인 실패", "로그인 URL을 받지 못했습니다.");
        return { ok: false };
      }

      // 2) 브라우저로 Kakao 로그인 페이지 열기
      const result = await WebBrowser.openAuthSessionAsync(
        authUrl,
        redirectUri
      );
      console.log("openAuthSessionAsync (kakao) result:", result);

      // 여기서 result.type === 'success' 이고 result.url 이 exp://... 으로 돌아와야 정상
      if (result.type !== "success" || !result.url) {
        Alert.alert("로그인 실패", "브라우저에서 로그인이 취소되었습니다.");
        return { ok: false };
      }

      // 3) redirectUri 로 돌아온 URL 에서 해시 부분 파싱
      const url = result.url;
      const hashIndex = url.indexOf("#");
      if (hashIndex === -1) {
        Alert.alert("로그인 실패", "리디렉트 URL 형식이 올바르지 않습니다.");
        return { ok: false };
      }

      const hash = url.slice(hashIndex + 1); // access_token=...&refresh_token=...
      const params = {};
      hash.split("&").forEach((pair) => {
        if (!pair) return;
        const [k, v] = pair.split("=");
        if (!k) return;
        params[decodeURIComponent(k)] = decodeURIComponent(v || "");
      });

      if (params.error || params.error_description) {
        const msg =
          params.error_description || "로그인 중 오류가 발생했습니다.";
        Alert.alert("로그인 실패", msg);
        return { ok: false };
      }

      const accessToken = params.access_token;
      const refreshToken = params.refresh_token;

      if (!accessToken || !refreshToken) {
        Alert.alert("로그인 실패", "토큰 정보를 받지 못했습니다.");
        return { ok: false };
      }

      // 4) Supabase 세션으로 세팅
      const { data: sessionData, error: setError } =
        await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

      if (setError) {
        console.warn("setSession (kakao) error:", setError);
        Alert.alert("로그인 실패", setError.message);
        return { ok: false, error: setError };
      }

      setUser(sessionData.session?.user ?? null);
      return { ok: true };
    } catch (e) {
      console.warn("signInWithKakao exception:", e);
      Alert.alert(
        "로그인 실패",
        e.message || "카카오 로그인 중 오류가 발생했습니다."
      );
      return { ok: false, error: e };
    }
  }, []);

  const value = {
    user,
    loading,
    signIn,
    signUp,
    signOut: signOutFn,
    signInWithGoogle,
    signInWithKakao,   // 👈 Kakao 함수 export
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
