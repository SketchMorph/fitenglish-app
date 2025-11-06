// /app/screens/ListeningReadingScreen.js
import React, {
  useCallback,
  useRef,
  useState,
  useEffect,
} from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Modal,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  TextInput,
  useWindowDimensions,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FS from "expo-file-system/legacy";
import * as Speech from "expo-speech";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import SettingsButton from "../components/SettingsButton";
import PronunciationModal from "../components/PronunciationModal";
import { useLearning } from "../context/LearningContext";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

// 현재 문장을 화면 상단 근처에 위치시키는 오프셋
const HEADER_OFFSET_PX = 80;

// 간단한 문자열 해시 → 같은 TXT는 항상 같은 ID
function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

export default function ListeningReadingScreen() {
  // ===== 컨텍스트 =====
  const {
    sentences,
    setSentences,
    currentIdx,
    setCurrentIdx,
    bookmarks,
    setBookmarks,
    wordbook,
    setWordbook,
    ttsRate,
    setTtsRate,
    ttsPitch,
    setTtsPitch,
    setProgress,
    setNavRequest,
  } = useLearning();

  // AuthContext (로그인/로그아웃 + user)
  const auth = useAuth();
  const user = auth?.user ?? null;
  const authLoading = auth?.loading ?? false;
  const signIn = auth?.signIn;
  const signUp = auth?.signUp;
  const signOut = auth?.signOut;
  const signInWithGoogle = auth?.signInWithGoogle;
  const signInWithKakao = auth?.signInWithKakao; // ★ 카카오 추가

  // ===== 화면 크기 / 방향 =====
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  // ===== 로컬 상태 =====
  const [loading, setLoading] = useState(false);
  const [wordPopup, setWordPopup] = useState(null);
  const [pronounceOpen, setPronounceOpen] = useState(false);
  const [sentenceReading, setSentenceReading] = useState(false);
  const [fullReading, _setFullReading] = useState(false);
  const fullReadingRef = useRef(false);
  const setFullReading = (v) => {
    fullReadingRef.current = v;
    _setFullReading(v);
  };
  const speakingRef = useRef(false);
  const scrollRef = useRef(null);
  const yPositionsRef = useRef({});
  const currSentence = sentences[currentIdx] || "";
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [jumpModalVisible, setJumpModalVisible] = useState(false);
  const [bookmarkModalVisible, setBookmarkModalVisible] = useState(false);

  // 명령 큐
  const [command, setCommand] = useState(null);
  const pendingImportRef = useRef(false);

  // ===== 세션(지난 학습) 저장용 (로컬 + Supabase) =====
  const SESS_LIST_KEY = "fit:sessions:list";
  const SESS_PREFIX = "fit:session:";
  const currentSessionIdRef = useRef(null);
  const [sessionsModalVisible, setSessionsModalVisible] = useState(false);
  // [{id, savedAt, title, sentences, currentIdx}]
  const [sessionList, setSessionList] = useState([]);
  const [hasAnySession, setHasAnySession] = useState(false);
  const saveTimerRef = useRef(null);
  const lastSavedSentencesRef = useRef(null);

  // 현재 세션 ID 반환 (없으면 null)
  const getCurrentSessionId = () => currentSessionIdRef.current;

  // 로그인 패널용 입력값
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [mode, setMode] = useState("signIn"); // signIn | signUp | reset
  const [authBusy, setAuthBusy] = useState(false);

  // ===== 이메일 로그인/회원가입/비번 재설정 =====
  const handleAuth = async () => {
    try {
      if (!email.trim()) {
        Alert.alert("이메일을 입력해주세요.");
        return;
      }
      setAuthBusy(true);
      if (mode === "signIn") {
        if (!signIn) {
          Alert.alert("오류", "로그인 기능이 준비되지 않았습니다.");
          return;
        }
        const res = await signIn(email.trim(), pw);
        if (!res?.ok) return;
      } else if (mode === "signUp") {
        if (!pw.trim()) {
          Alert.alert("비밀번호를 입력해주세요.");
          return;
        }
        if (!signUp) {
          Alert.alert("오류", "회원가입 기능이 준비되지 않았습니다.");
          return;
        }
        const res = await signUp(email.trim(), pw);
        if (!res?.ok) return;
      } else {
        const { error } =
          await supabase.auth.resetPasswordForEmail(email.trim());
        if (error) throw error;
        Alert.alert("발송 완료", "비밀번호 재설정 메일을 보냈습니다.");
      }
    } catch (err) {
      Alert.alert("오류", err.message || "로그인 오류가 발생했습니다.");
    } finally {
      setAuthBusy(false);
    }
  };

  // ===== 구글 로그인 버튼 =====
  const handleGoogleLogin = async () => {
    if (!signInWithGoogle) {
      Alert.alert("오류", "구글 로그인 기능이 준비되지 않았습니다.");
      return;
    }
    try {
      setAuthBusy(true);
      await signInWithGoogle();
    } finally {
      setAuthBusy(false);
    }
  };

  // ===== 카카오 로그인 버튼 =====
  const handleKakaoLogin = async () => {
    if (!signInWithKakao) {
      Alert.alert("오류", "카카오 로그인 기능이 준비되지 않았습니다.");
      return;
    }
    try {
      setAuthBusy(true);
      await signInWithKakao();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (signOut) {
        await signOut();
      }
    } catch (e) {
      console.warn("logout error:", e);
    }
  };

  // ===== 지난 학습 리스트 새로고침 =====
  const refreshSessionsList = useCallback(async () => {
    try {
      // 1) 로그인 중이면 Supabase reading_sessions에서 가져오기
      if (user) {
        const { data, error } = await supabase
          .from("reading_sessions")
          .select("id, title, payload, updated_at")
          .order("updated_at", { ascending: false });

        if (error) {
          console.warn("refreshSessionsList cloud error:", error);
          // 클라우드 오류시, 로컬 fallback
        } else if (data) {
          const mapped =
            data.map((row) => ({
              id: row.id,
              savedAt: new Date(row.updated_at || Date.now()).getTime(),
              title: row.title || (row.payload?.sentences?.[0] || ""),
              sentences: row.payload?.sentences || [],
              currentIdx: row.payload?.currentIdx ?? 0,
            })) || [];
          setSessionList(mapped);
          setHasAnySession(mapped.length > 0);
          return; // 클라우드 성공하면 여기서 종료
        }
      }

      // 2) 비로그인(또는 클라우드 실패) → 기존 로컬 AsyncStorage
      const listRaw = await AsyncStorage.getItem(SESS_LIST_KEY);
      const ids = listRaw ? JSON.parse(listRaw) : [];
      if (!ids.length) {
        setSessionList([]);
        setHasAnySession(false);
        return;
      }
      const items = await Promise.all(
        ids.map(async (id) => {
          const raw = await AsyncStorage.getItem(SESS_PREFIX + id);
          if (!raw) return null;
          try {
            return JSON.parse(raw);
          } catch {
            return null;
          }
        })
      );
      const filtered = items.filter(Boolean);
      setSessionList(filtered);
      setHasAnySession(filtered.length > 0);
    } catch (e) {
      console.warn("refreshSessionsList error:", e);
    }
  }, [user]);

  // 처음 한 번 리스트 확인
  useEffect(() => {
    refreshSessionsList();
  }, [refreshSessionsList]);

  // TXT에서 새 세션 등록 (같은 TXT → 항상 같은 id, 덮어쓰기)
  const registerNewSessionFromText = useCallback(
    async (rawTxt, parts) => {
      try {
        const hash = hashString(rawTxt || "");
        const id = `T${hash}`;
        currentSessionIdRef.current = id;
        const payloadLocal = {
          id,
          savedAt: Date.now(),
          title: (parts[0] || "").slice(0, 60),
          sentences: parts,
          currentIdx: 0,
        };

        const listRaw = await AsyncStorage.getItem(SESS_LIST_KEY);
        const list = listRaw ? JSON.parse(listRaw) : [];
        const filtered = list.filter((x) => x !== id);
        const nextList = [id, ...filtered].slice(0, 50);
        await AsyncStorage.setItem(SESS_LIST_KEY, JSON.stringify(nextList));

        await AsyncStorage.setItem(
          SESS_PREFIX + id,
          JSON.stringify(payloadLocal)
        );

        if (user) {
          const row = {
            user_id: user.id,
            id,
            title: payloadLocal.title,
            payload: {
              sentences: parts,
              currentIdx: 0,
            },
            updated_at: new Date().toISOString(),
          };
          const { error } = await supabase
            .from("reading_sessions")
            .upsert([row], { onConflict: "user_id,id" });
          if (error) {
            console.warn("registerNewSessionFromText cloud error:", error);
          }
        }
        await refreshSessionsList();
      } catch (e) {
        console.warn("registerNewSessionFromText error:", e);
      }
    },
    [user, refreshSessionsList]
  );

  // ===== 세션 자동 저장 (디바운스, 같은 TXT는 한 세션만) =====
  useEffect(() => {
    if (!sentences?.length) return;
    const sessionId = getCurrentSessionId();
    if (!sessionId) return;
    const serialized = JSON.stringify(sentences);
    if (serialized === lastSavedSentencesRef.current) return;
    lastSavedSentencesRef.current = serialized;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(async () => {
      try {
        const payloadLocal = {
          id: sessionId,
          savedAt: Date.now(),
          title: (sentences[0] || "").slice(0, 60),
          sentences,
          currentIdx,
        };

        await AsyncStorage.setItem(
          SESS_PREFIX + sessionId,
          JSON.stringify(payloadLocal)
        );
        const listRaw = await AsyncStorage.getItem(SESS_LIST_KEY);
        const list = listRaw ? JSON.parse(listRaw) : [];
        if (!list.includes(sessionId)) {
          await AsyncStorage.setItem(
            SESS_LIST_KEY,
            JSON.stringify([sessionId, ...list].slice(0, 50))
          );
        }

        if (user) {
          const row = {
            user_id: user.id,
            id: sessionId,
            title: payloadLocal.title,
            payload: {
              sentences,
              currentIdx,
            },
            updated_at: new Date().toISOString(),
          };
          const { error } = await supabase
            .from("reading_sessions")
            .upsert([row], { onConflict: "user_id,id" });
          if (error) {
            console.warn("auto save reading_sessions error:", error);
          }
        }
      } catch (err) {
        console.warn("session save failed:", err);
      }
    }, 500);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [sentences, currentIdx, user]);

  // ===== 세션 로드/삭제 =====
  const handleLoadSession = useCallback(
    async (id) => {
      try {
        const obj = sessionList.find((s) => s.id === id);
        let target = obj;

        if (!target) {
          const raw = await AsyncStorage.getItem(SESS_PREFIX + id);
          if (!raw) return;
          target = JSON.parse(raw);
        }

        const parts = target.sentences || [];
        if (!parts.length) return;

        setSentences(parts);
        setCurrentIdx(
          Math.min(target.currentIdx ?? 0, Math.max(parts.length - 1, 0))
        );

        currentSessionIdRef.current = id;
        yPositionsRef.current = {};
        setBookmarks([]);
        setSessionsModalVisible(false);
      } catch (e) {
        console.warn("handleLoadSession error:", e);
      }
    },
    [sessionList, setSentences, setCurrentIdx, setBookmarks]
  );

  const handleDeleteSession = useCallback(
    async (id) => {
      try {
        await AsyncStorage.removeItem(SESS_PREFIX + id);
        const listRaw = await AsyncStorage.getItem(SESS_LIST_KEY);
        const list = listRaw ? JSON.parse(listRaw) : [];
        const next = list.filter((x) => x !== id);
        await AsyncStorage.setItem(SESS_LIST_KEY, JSON.stringify(next));

        if (user) {
          const { error } = await supabase
            .from("reading_sessions")
            .delete()
            .eq("user_id", user.id)
            .eq("id", id);
          if (error) {
            console.warn("handleDeleteSession cloud error:", error);
          }
        }
        if (currentSessionIdRef.current === id) {
          currentSessionIdRef.current = null;
        }

        setSessionList((prev) => prev.filter((s) => s.id !== id));
        setHasAnySession((prev) =>
          prev ? sessionList.filter((s) => s.id !== id).length > 0 : false
        );
      } catch (e) {
        console.warn("handleDeleteSession error:", e);
      }
    },
    [user, sessionList]
  );

  // ===== 스크롤 이동 =====
  const scrollToIdx = useCallback((idx) => {
    const y = yPositionsRef.current[idx];
    if (typeof y === "number") {
      const offset = Math.max(0, y - HEADER_OFFSET_PX);
      scrollRef.current?.scrollTo({ y: offset, animated: true });
    }
  }, []);

  useEffect(() => {
    if (sentences.length) {
      requestAnimationFrame(() => {
        scrollToIdx(currentIdx);
      });
    }
  }, [sentences.length, currentIdx, scrollToIdx]);

  // ===== TXT 불러오기 =====
  const importTXTInternal = useCallback(async () => {
    if (pendingImportRef.current) return;
    pendingImportRef.current = true;
    setLoading(true);
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: "text/plain",
        copyToCacheDirectory: true,
      });
      if (pick.canceled) return;
      const file = pick.assets && pick.assets[0];
      if (!file?.uri) throw new Error("선택된 파일이 없습니다.");

      const uri = file.uri;
      let txt = "";
      try {
        txt = await FS.readAsStringAsync(uri, { encoding: "utf8" });
      } catch (e1) {
        try {
          if (uri.startsWith("content://") && FS.StorageAccessFramework) {
            txt = await FS.StorageAccessFramework.readAsStringAsync(uri, {
              encoding: "utf8",
            });
          } else throw e1;
        } catch (e2) {
          try {
            const target =
              (FS.cacheDirectory || "") + (file.name || "picked.txt");
            await FS.copyAsync({ from: uri, to: target });
            txt = await FS.readAsStringAsync(target, { encoding: "utf8" });
          } catch (e3) {
            console.error("read fail:", e1, e2, e3);
            throw new Error("파일을 읽을 수 없습니다.");
          }
        }
      }

      const parts = txt
        .replace(/\r/g, "")
        .replace(/\n{2,}/g, "\n")
        .replace(/([.!?])\s+(?=[A-Z0-9"'])/g, "$1\n")
        .split(/\n+/)
        .flatMap((line) =>
          line.split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
        )
        .map((s) => s.trim())
        .filter(Boolean);

      if (!parts.length) throw new Error("문장이 감지되지 않았습니다.");

      setSentences(parts);
      setCurrentIdx(0);
      setBookmarks([]);
      yPositionsRef.current = {};
      fullReadingRef.current = false;
      setFullReading(false);
      setSentenceReading(false);
      speakingRef.current = false;
      setProgress((p) => ({
        ...p,
        percent: Math.round((1 / parts.length) * 100),
      }));

      await registerNewSessionFromText(txt, parts);

      requestAnimationFrame(() =>
        scrollRef.current?.scrollTo({ y: 0, animated: false })
      );
    } catch (e) {
      console.error(e);
      Alert.alert(
        "오류",
        e.message || "TXT 파일을 불러오는 중 문제가 발생했습니다."
      );
    } finally {
      setLoading(false);
      pendingImportRef.current = false;
    }
  }, [
    setSentences,
    setCurrentIdx,
    setFullReading,
    setSentenceReading,
    setProgress,
    setBookmarks,
    registerNewSessionFromText,
  ]);

  // ===== 명령 처리 (이전/다음/TTS 등) =====
  useEffect(() => {
    if (!command) return;

    const hardStopSpeech = () => {
      try {
        Speech.stop();
      } catch {}
      speakingRef.current = false;
      fullReadingRef.current = false;
      setFullReading(false);
      setSentenceReading(false);
    };

    const doToggleReadOne = () => {
      if (speakingRef.current && sentenceReading) {
        hardStopSpeech();
      } else {
        hardStopSpeech();
        const text = sentences[currentIdx];
        if (!text) return;
        speakingRef.current = true;
        setSentenceReading(true);
        Speech.speak(text, {
          language: "en-US",
          rate: ttsRate,
          pitch: ttsPitch,
          onDone: () => {
            speakingRef.current = false;
            setSentenceReading(false);
          },
          onStopped: () => {
            speakingRef.current = false;
            setSentenceReading(false);
          },
        });
      }
    };

    const doReadAll = () => {
      hardStopSpeech();
      fullReadingRef.current = true;
      setFullReading(true);

      const loop = (idx) => {
        if (!fullReadingRef.current) {
          setFullReading(false);
          return;
        }
        const line = sentences[idx];
        if (!line) {
          fullReadingRef.current = false;
          setFullReading(false);
          return;
        }
        setCurrentIdx(idx);
        scrollToIdx(idx);
        speakingRef.current = true;
        Speech.speak(line, {
          language: "en-US",
          rate: ttsRate,
          pitch: ttsPitch,
          onDone: () => {
            speakingRef.current = false;
            const next = idx + 1;
            setProgress((p) => {
              const pct = Math.round((next / sentences.length) * 100);
              return { ...p, percent: Math.min(100, pct) };
            });
            if (fullReadingRef.current && next < sentences.length) {
              loop(next);
            } else {
              fullReadingRef.current = false;
              setFullReading(false);
            }
          },
          onStopped: () => {
            speakingRef.current = false;
          },
        });
      };

      loop(currentIdx);
    };

    const goPrev = () => {
      hardStopSpeech();
      if (currentIdx <= 0) return;
      const next = currentIdx - 1;
      setCurrentIdx(next);
      scrollToIdx(next);
    };

    const goNext = () => {
      hardStopSpeech();
      if (currentIdx >= sentences.length - 1) return;
      const next = currentIdx + 1;
      setCurrentIdx(next);
      scrollToIdx(next);
    };

    const openPronounce = () => {
      hardStopSpeech();
      setPronounceOpen(true);
    };

    switch (command.type) {
      case "PREV":
        goPrev();
        break;
      case "NEXT":
        goNext();
        break;
      case "TOGGLE_READ_ONE":
        doToggleReadOne();
        break;
      case "READ_ALL":
        doReadAll();
        break;
      case "STOP":
        hardStopSpeech();
        break;
      case "IMPORT_TXT":
        hardStopSpeech();
        importTXTInternal();
        break;
      case "OPEN_PRONOUNCE":
        openPronounce();
        break;
      default:
        break;
    }
    setCommand(null);
  }, [
    command,
    currentIdx,
    sentences,
    ttsRate,
    ttsPitch,
    sentenceReading,
    scrollToIdx,
    setCurrentIdx,
    setFullReading,
    setSentenceReading,
    setProgress,
    importTXTInternal,
  ]);

  // ===== 단어 눌렀을 때 (사전 조회 + 팝업) =====
  const handleWordPress = async (rawWord, sentenceIdx) => {
    const clean = (rawWord || "")
      .replace(/^[“”‘’"'`()[\]{},.?!;:]+|[“”‘’"'`()[\]{},.?!;:]+$/g, "")
      .replace(/[“”‘’"'`]/g, "")
      .trim();
    if (!clean) return;
    try {
      const res = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(
          clean
        )}`
      );
      if (!res.ok) throw new Error("not found");
      const data = await res.json();
      const meaning =
        data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition ||
        "뜻을 찾지 못했습니다.";
      setWordPopup({ word: clean, meaning, idx: sentenceIdx });
    } catch {
      setWordPopup({
        word: clean,
        meaning: "뜻을 찾지 못했습니다.",
        idx: sentenceIdx,
      });
    }
  };

  // ===== 상단 헤더 =====
  const Header = (
    <View style={styles.stickyHeader}>
      <View style={styles.headerRowSimple}>
        <Pressable
          delayPressIn={0}
          hitSlop={10}
          style={styles.headerStatusPressable}
          onPress={() => {
            if (sentences.length > 1) setJumpModalVisible(true);
          }}
        >
          <Text style={styles.headerStatusText}>
            문장 {currentIdx + 1} / {sentences.length || 0}
          </Text>
        </Pressable>
        <View style={styles.settingsHitbox}>
          <SettingsButton onPress={() => setSettingsVisible(true)} />
        </View>
      </View>
    </View>
  );

  // ===== 문장 블록 렌더 =====
  const renderSentenceBlock = (sentence, idx) => {
    const isActive = idx === currentIdx;
    const words = sentence.split(/\s+/);
    return (
      <View
        key={String(idx)}
        onLayout={(e) => {
          yPositionsRef.current[idx] = e.nativeEvent.layout.y;
        }}
        style={[
          styles.sentenceBlock,
          isActive && styles.sentenceBlockActive,
        ]}
      >
        <Text style={styles.sentenceText}>
          {words.map((w, i) => (
            <Text
              key={String(i)}
              onPress={() => handleWordPress(w, idx)}
              style={[styles.word, isActive && styles.activeWord]}
            >
              {w + " "}
            </Text>
          ))}
        </Text>
        {isActive && (
          <View style={styles.inlineBarRow}>
            <Pressable
              onPress={() => setCommand({ type: "PREV" })}
              style={styles.inlineBtnLight}
            >
              <Text style={styles.inlineBtnLightTxt}>←</Text>
            </Pressable>
            <Pressable
              onPress={() => setCommand({ type: "OPEN_PRONOUNCE" })}
              style={styles.inlineBtnBlue}
            >
              <Text style={styles.inlineBtnBlueTxt}>발음/억양</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const already = bookmarks.includes(sentence);
                if (already) {
                  setBookmarks(bookmarks.filter((s) => s !== sentence));
                } else {
                  setBookmarks([...bookmarks, sentence]);
                }
              }}
              style={styles.inlineBtnDark}
            >
              <Text style={styles.inlineBtnDarkTxt}>
                {bookmarks.includes(sentence) ? "북마크 해제" : "북마크"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCommand({ type: "TOGGLE_READ_ONE" })}
              style={styles.inlineBtnBlack}
            >
              <Text style={styles.inlineBtnBlackTxt}>
                {speakingRef.current && sentenceReading ? "정지" : "읽기"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCommand({ type: "NEXT" })}
              style={styles.inlineBtnLight}
            >
              <Text style={styles.inlineBtnLightTxt}>→</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  // ===== 실제 렌더 =====
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : sentences.length ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ paddingBottom: 100 }}
          stickyHeaderIndices={[0]}
          showsVerticalScrollIndicator
        >
          {Header}
          {sentences.map((s, idx) => renderSentenceBlock(s, idx))}
        </ScrollView>
      ) : (
        <>
          {Header}
          <View style={styles.center}>
            <Text>설정에서 TXT를 불러와 시작하세요.</Text>
          </View>
        </>
      )}

      {/* 문장 점프 모달 */}
      <Modal
        visible={jumpModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setJumpModalVisible(false)}
      >
        <Pressable
          onPress={() => setJumpModalVisible(false)}
          style={styles.jumpBackdrop}
        />
        <View
          style={[
            styles.jumpSheet,
            {
              top: height * (isLandscape ? 0.1 : 0.15),
              bottom: height * (isLandscape ? 0.1 : 0.15),
            },
          ]}
        >
          <FlatList
            data={sentences}
            keyExtractor={(_, i) => String(i)}
            style={[
              styles.jumpList,
              { maxHeight: height * (isLandscape ? 0.7 : 0.5) },
            ]}
            initialNumToRender={20}
            getItemLayout={(_, index) => ({
              length: 44,
              offset: 44 * index,
              index,
            })}
            renderItem={({ item, index }) => (
              <Pressable
                style={[
                  styles.jumpRow,
                  index === currentIdx && styles.jumpRowActive,
                ]}
                onPress={() => {
                  setCurrentIdx(index);
                  requestAnimationFrame(() => {
                    scrollToIdx(index);
                  });
                  setJumpModalVisible(false);
                }}
              >
                <Text
                  style={[
                    styles.jumpRowTextNum,
                    index === currentIdx && styles.jumpRowTextActive,
                  ]}
                >
                  {index + 1}.
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.jumpRowTextPreview,
                    index === currentIdx && styles.jumpRowTextActive,
                  ]}
                >
                  {item}
                </Text>
              </Pressable>
            )}
          />
          <Pressable
            style={styles.jumpCloseBtn}
            onPress={() => setJumpModalVisible(false)}
          >
            <Text style={styles.jumpCloseTxt}>닫기</Text>
          </Pressable>
        </View>
      </Modal>

      {/* 북마크 목록 모달 */}
      <Modal
        visible={bookmarkModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setBookmarkModalVisible(false)}
      >
        <Pressable
          onPress={() => setBookmarkModalVisible(false)}
          style={styles.jumpBackdrop}
        />
        <View
          style={[
            styles.jumpSheet,
            {
              top: height * (isLandscape ? 0.1 : 0.15),
              bottom: height * (isLandscape ? 0.1 : 0.15),
            },
          ]}
        >
          {bookmarks.length ? (
            <FlatList
              data={bookmarks}
              keyExtractor={(item, i) => String(i)}
              style={[
                styles.jumpList,
                { maxHeight: height * (isLandscape ? 0.7 : 0.5) },
              ]}
              getItemLayout={(_, index) => ({
                length: 60,
                offset: 60 * index,
                index,
              })}
              renderItem={({ item }) => {
                const sentenceIndex = sentences.indexOf(item);
                return (
                  <Pressable
                    style={styles.bmRow}
                    onPress={() => {
                      if (sentenceIndex >= 0) {
                        setCurrentIdx(sentenceIndex);
                        requestAnimationFrame(() => {
                          scrollToIdx(sentenceIndex);
                        });
                      }
                      setBookmarkModalVisible(false);
                      setSettingsVisible(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.bmRowIdx,
                        sentenceIndex === currentIdx && {
                          color: "#007aff",
                        },
                      ]}
                    >
                      {sentenceIndex >= 0
                        ? `문장 ${sentenceIndex + 1}`
                        : "문장 ?"}
                    </Text>
                    <Text numberOfLines={2} style={styles.bmRowPreview}>
                      {item}
                    </Text>
                  </Pressable>
                );
              }}
            />
          ) : (
            <View style={{ padding: 16 }}>
              <Text style={{ color: "#444" }}>
                저장된 북마크가 없습니다.
              </Text>
            </View>
          )}
          <Pressable
            style={styles.jumpCloseBtn}
            onPress={() => setBookmarkModalVisible(false)}
          >
            <Text style={styles.jumpCloseTxt}>닫기</Text>
          </Pressable>
        </View>
      </Modal>

      {/* 지난 학습 불러오기 모달 */}
      <Modal
        visible={sessionsModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSessionsModalVisible(false)}
      >
        <Pressable
          style={styles.jumpBackdrop}
          onPress={() => setSessionsModalVisible(false)}
        />
        <View
          style={[
            styles.sessionSheet,
            {
              top: height * (isLandscape ? 0.1 : 0.15),
              bottom: height * (isLandscape ? 0.1 : 0.15),
            },
          ]}
        >
          <Text style={styles.sessionTitle}>지난 학습 불러오기</Text>
          {sessionList.length ? (
            <FlatList
              data={sessionList}
              keyExtractor={(item) => item.id}
              style={[
                styles.sessionList,
                { maxHeight: height * (isLandscape ? 0.7 : 0.5) },
              ]}
              renderItem={({ item }) => {
                const date = new Date(item.savedAt || Date.now());
                const pad = (n) => String(n).padStart(2, "0");
                const label = `${date.getFullYear()}-${pad(
                  date.getMonth() + 1
                )}-${pad(date.getDate())} ${pad(
                  date.getHours()
                )}:${pad(date.getMinutes())}`;
                return (
                  <Pressable
                    style={styles.sessionRow}
                    onPress={() => handleLoadSession(item.id)}
                  >
                    <Text style={styles.sessionDate}>{label}</Text>
                    <Text
                      numberOfLines={2}
                      style={styles.sessionTitlePreview}
                    >
                      {item.title || (item.sentences?.[0] ?? "")}
                    </Text>
                    <Pressable
                      onPress={() => handleDeleteSession(item.id)}
                    >
                      <Text style={styles.sessionDelete}>삭제</Text>
                    </Pressable>
                  </Pressable>
                );
              }}
            />
          ) : (
            <View style={{ padding: 16 }}>
              <Text style={{ color: "#444" }}>
                저장된 학습 세션이 없습니다.
              </Text>
            </View>
          )}
          <Pressable
            style={styles.jumpCloseBtn}
            onPress={() => setSessionsModalVisible(false)}
          >
            <Text style={styles.jumpCloseTxt}>닫기</Text>
          </Pressable>
        </View>
      </Modal>

      {/* 단어 뜻 팝업 */}
      <Modal
        visible={!!wordPopup}
        transparent
        animationType="fade"
        onRequestClose={() => setWordPopup(null)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setWordPopup(null)}
        />
        <View style={styles.bottomSheet}>
          <View style={styles.popupHeaderRow}>
            <Text style={styles.popupWord}>{wordPopup?.word}</Text>
            <Pressable
              hitSlop={10}
              onPress={() => {
                const tgt = wordPopup?.idx;
                if (typeof tgt === "number") {
                  setCurrentIdx(tgt);
                  requestAnimationFrame(() => {
                    scrollToIdx(tgt);
                  });
                }
                setWordPopup(null);
              }}
              style={styles.popupJumpBtn}
            >
              <Text style={styles.popupJumpTxt}>↗</Text>
            </Pressable>
          </View>
          <Text style={styles.popupMeaning}>
            {wordPopup?.meaning}
          </Text>
          <View style={styles.popupBottomBtnsRow}>
            <Pressable
              style={styles.popupBottomBtnGray}
              hitSlop={10}
              onPress={() => {
                setWordPopup(null);
              }}
            >
              <Text style={styles.popupBottomBtnGrayTxt}>닫기</Text>
            </Pressable>
            <Pressable
              style={styles.popupBottomBtnBlue}
              hitSlop={10}
              onPress={() => {
                if (wordPopup?.word) {
                  const exists = wordbook.find(
                    (w) => w.word === wordPopup.word
                  );
                  if (!exists) {
                    setWordbook([
                      ...wordbook,
                      {
                        word: wordPopup.word,
                        meaning: wordPopup.meaning,
                      },
                    ]);
                  }
                }
                setWordPopup(null);
                setNavRequest("단어장");
              }}
            >
              <Text style={styles.popupBottomBtnBlueTxt}>
                단어장으로 이동
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 발음/억양 연습 모달 */}
      <PronunciationModal
        visible={pronounceOpen}
        onClose={() => {
          setPronounceOpen(false);
        }}
        sentence={currSentence}
        ttsRate={ttsRate}
        ttsPitch={ttsPitch}
        onSave={null}
      />

      {/* 설정 패널 */}
      {settingsVisible && (
        <View style={styles.settingsOverlay} pointerEvents="box-none">
          <Pressable
            style={styles.overlayBackdrop}
            onPress={() => setSettingsVisible(false)}
          />
          <View
            style={[
              styles.sidePanelStatic,
              {
                width: isLandscape ? width * 0.4 : width * 0.7,
              },
            ]}
          >
            <ScrollView
              style={styles.panelScroll}
              contentContainerStyle={styles.panelInner}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.panelTitle}>설정</Text>

              {/* TXT 불러오기 */}
              <Pressable
                onPress={() => setCommand({ type: "IMPORT_TXT" })}
                style={styles.compactBtnBlue}
              >
                <Text style={styles.compactBtnBlueTxt}>TXT</Text>
              </Pressable>

              {/* 지난 학습 불러오기 */}
              <Pressable
                onPress={async () => {
                  await refreshSessionsList();
                  setSessionsModalVisible(true);
                }}
                style={[
                  styles.compactBtnGray,
                  !hasAnySession && styles.compactBtnDisabled,
                ]}
                disabled={!hasAnySession}
              >
                <Text
                  style={[
                    styles.compactBtnGrayTxt,
                    !hasAnySession && styles.compactBtnDisabledTxt,
                  ]}
                >
                  지난 학습 불러오기
                </Text>
              </Pressable>

              {/* 북마크 모달 열기 */}
              <Pressable
                onPress={() => setBookmarkModalVisible(true)}
                style={styles.compactBtnGray}
              >
                <Text style={styles.compactBtnGrayTxt}>북마크</Text>
              </Pressable>

              {/* 전체듣기 / 중지 */}
              {!fullReading ? (
                <Pressable
                  onPress={() => setCommand({ type: "READ_ALL" })}
                  style={styles.compactBtnBlue}
                >
                  <Text style={styles.compactBtnBlueTxt}>전체듣기</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setCommand({ type: "STOP" })}
                  style={styles.compactBtnRed}
                >
                  <Text style={styles.compactBtnRedTxt}>중지</Text>
                </Pressable>
              )}

              {/* 속도 / 톤 조절 (나란히) */}
              <View style={styles.dualAdjustRow}>
                <View style={styles.adjustBlock}>
                  <Text style={styles.adjustLabel}>
                    속도 {ttsRate?.toFixed(2)}
                  </Text>
                  <View style={styles.rowBtns}>
                    <Pressable
                      style={styles.smallAdjBtn}
                      onPress={() =>
                        setTtsRate(Math.max(0.5, ttsRate - 0.05))
                      }
                    >
                      <Text style={styles.smallAdjTxt}>-</Text>
                    </Pressable>
                    <Pressable
                      style={styles.smallAdjBtn}
                      onPress={() =>
                        setTtsRate(Math.min(1.5, ttsRate + 0.05))
                      }
                    >
                      <Text style={styles.smallAdjTxt}>+</Text>
                    </Pressable>
                  </View>
                </View>
                <View style={styles.adjustBlock}>
                  <Text style={styles.adjustLabel}>
                    톤 {ttsPitch?.toFixed(2)}
                  </Text>
                  <View style={styles.rowBtns}>
                    <Pressable
                      style={styles.smallAdjBtn}
                      onPress={() =>
                        setTtsPitch(Math.max(0.5, ttsPitch - 0.05))
                      }
                    >
                      <Text style={styles.smallAdjTxt}>-</Text>
                    </Pressable>
                    <Pressable
                      style={styles.smallAdjBtn}
                      onPress={() =>
                        setTtsPitch(Math.min(1.5, ttsPitch + 0.05))
                      }
                    >
                      <Text style={styles.smallAdjTxt}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* 로그인 영역 (AuthContext 사용) */}
              <View style={styles.authBox}>
                <Text style={styles.panelTitle}>로그인</Text>
                {authLoading ? (
                  <Text>세션 확인 중...</Text>
                ) : user ? (
                  <>
                    <Text style={{ marginBottom: 6, fontSize: 13 }}>
                      {user.email}님 로그인 중
                    </Text>
                    <Pressable
                      onPress={handleLogout}
                      style={styles.compactBtnGray}
                    >
                      <Text style={styles.compactBtnGrayTxt}>
                        로그아웃
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    {/* 구글 로그인 버튼 */}
                    <Pressable
                      style={styles.googleBtn}
                      onPress={handleGoogleLogin}
                      disabled={authBusy}
                    >
                      <Text style={styles.googleBtnTxt}>
                        Google 계정으로 로그인
                      </Text>
                    </Pressable>

                    {/* 카카오 로그인 버튼 */}
                    <Pressable
                      style={styles.kakaoBtn}
                      onPress={handleKakaoLogin}
                      disabled={authBusy}
                    >
                      <Text style={styles.kakaoBtnTxt}>
                        카카오 계정으로 로그인
                      </Text>
                    </Pressable>

                    <TextInput
                      placeholder="이메일"
                      value={email}
                      onChangeText={setEmail}
                      style={styles.input}
                      autoCapitalize="none"
                    />
                    {mode !== "reset" && (
                      <TextInput
                        placeholder="비밀번호"
                        secureTextEntry
                        value={pw}
                        onChangeText={setPw}
                        style={styles.input}
                      />
                    )}
                    <Pressable
                      onPress={handleAuth}
                      style={styles.compactBtnBlue}
                      disabled={authBusy}
                    >
                      <Text style={styles.compactBtnBlueTxt}>
                        {mode === "signIn"
                          ? "로그인"
                          : mode === "signUp"
                          ? "회원가입"
                          : "재설정 메일"}
                      </Text>
                    </Pressable>
                    <View style={styles.linkRow}>
                      <Pressable
                        onPress={() => setMode("signIn")}
                        style={styles.linkBtn}
                      >
                        <Text style={styles.link}>로그인</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setMode("signUp")}
                        style={styles.linkBtn}
                      >
                        <Text style={styles.link}>회원가입</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setMode("reset")}
                        style={styles.linkBtn}
                      >
                        <Text style={styles.link}>비밀번호 재설정</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </View>

              <Pressable
                onPress={() => setSettingsVisible(false)}
                style={[
                  styles.compactBtnBlue,
                  { marginTop: 6, marginBottom: 8 },
                ]}
              >
                <Text style={styles.compactBtnBlueTxt}>닫기</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

// ===== 스타일 =====
const { width: SCREEN_W2, height: SCREEN_H2 } = Dimensions.get("window");

const styles = StyleSheet.create({
  /* 헤더 */
  stickyHeader: {
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  headerRowSimple: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 0,
    minHeight: 36,
  },
  headerStatusPressable: {
    paddingVertical: 4,
    paddingRight: 8,
  },
  headerStatusText: {
    fontSize: 14,
    color: "#111",
    fontWeight: "600",
  },
  settingsHitbox: {
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderRadius: 8,
  },
  /* 로딩 화면 */
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  /* 문장 블록 */
  sentenceBlock: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginTop: 8,
  },
  sentenceBlockActive: {
    backgroundColor: "rgba(0,122,255,0.08)",
  },
  sentenceText: {
    lineHeight: 28,
    flexWrap: "wrap",
  },
  word: {
    fontSize: 20,
    color: "#111",
  },
  activeWord: {
    fontWeight: "600",
  },
  /* 하이라이트 툴바 */
  inlineBarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  inlineBtnLight: {
    backgroundColor: "#e5e7eb",
    borderRadius: 6,
    minHeight: 30,
    minWidth: 38,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineBtnLightTxt: {
    color: "#111",
    fontWeight: "700",
    fontSize: 14,
  },
  inlineBtnBlue: {
    backgroundColor: "#007aff",
    borderRadius: 6,
    minHeight: 30,
    minWidth: 60,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineBtnBlueTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  inlineBtnDark: {
    backgroundColor: "#374151",
    borderRadius: 6,
    minHeight: 30,
    minWidth: 56,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineBtnDarkTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  inlineBtnBlack: {
    backgroundColor: "#111827",
    borderRadius: 6,
    minHeight: 30,
    minWidth: 56,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineBtnBlackTxt: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },

  /* jump / bookmark 모달 공통 */
  jumpBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  jumpSheet: {
    position: "absolute",
    left: 20,
    right: 20,
    top: SCREEN_H2 * 0.15,
    bottom: SCREEN_H2 * 0.15,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  jumpList: {
    flexGrow: 0,
    flexShrink: 1,
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    maxHeight: SCREEN_H2 * 0.5,
  },
  jumpRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    height: 44,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    backgroundColor: "#fff",
  },
  jumpRowActive: {
    backgroundColor: "rgba(0,122,255,0.08)",
  },
  jumpRowTextNum: {
    width: 32,
    fontWeight: "600",
    color: "#111",
    fontSize: 13,
  },
  jumpRowTextPreview: {
    flex: 1,
    color: "#444",
    fontSize: 13,
  },
  jumpRowTextActive: {
    color: "#007aff",
  },
  jumpCloseBtn: {
    alignSelf: "center",
    marginTop: 16,
    backgroundColor: "#007aff",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    minWidth: 100,
    alignItems: "center",
  },
  jumpCloseTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },

  /* 북마크 모달 전용 row */
  bmRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    backgroundColor: "#fff",
  },
  bmRowIdx: {
    fontWeight: "600",
    color: "#111",
    marginBottom: 4,
    fontSize: 13,
  },
  bmRowPreview: {
    color: "#444",
    fontSize: 13,
    lineHeight: 18,
  },

  /* 지난 학습 모달 */
  sessionSheet: {
    position: "absolute",
    left: 20,
    right: 20,
    top: SCREEN_H2 * 0.15,
    bottom: SCREEN_H2 * 0.15,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  sessionTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 10,
    color: "#111",
  },
  sessionList: {
    flexGrow: 0,
    flexShrink: 1,
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    maxHeight: SCREEN_H2 * 0.5,
  },
  sessionRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  sessionDate: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 4,
    color: "#111",
  },
  sessionTitlePreview: {
    fontSize: 13,
    color: "#444",
  },
  sessionDelete: {
    marginTop: 4,
    fontSize: 13,
    color: "#dc2626",
  },

  /* 단어 bottom sheet */
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  bottomSheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 24,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  popupHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  popupWord: {
    fontWeight: "700",
    fontSize: 20,
    color: "#111",
    paddingRight: 12,
    flexShrink: 1,
  },
  popupJumpBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#007aff",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  popupJumpTxt: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 18,
  },
  popupMeaning: {
    fontSize: 16,
    lineHeight: 22,
    color: "#111",
    marginTop: 10,
    marginBottom: 20,
  },
  popupBottomBtnsRow: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 8,
  },
  popupBottomBtnGray: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: "#eee",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  popupBottomBtnGrayTxt: {
    color: "#111",
    fontWeight: "600",
    fontSize: 14,
  },
  popupBottomBtnBlue: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: "#007aff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  popupBottomBtnBlueTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },

  /* 설정 패널 오버레이 */
  settingsOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
  },
  overlayBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.001)",
  },

  /* 사이드 패널 */
  sidePanelStatic: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: SCREEN_W2 * 0.55,
    backgroundColor: "#fff",
    borderLeftWidth: 1,
    borderColor: "#ddd",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: -2, height: 4 },
    elevation: 10,
  },
  panelScroll: {
    flex: 1,
  },
  panelInner: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 18,
  },
  panelTitle: {
    fontWeight: "700",
    fontSize: 14,
    color: "#111",
    marginBottom: 8,
  },

  /* 설정 패널 버튼 */
  compactBtnBlue: {
    backgroundColor: "#007aff",
    borderRadius: 6,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    marginBottom: 6,
  },
  compactBtnBlueTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  compactBtnGray: {
    backgroundColor: "#e5e7eb",
    borderRadius: 6,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    marginBottom: 6,
  },
  compactBtnGrayTxt: {
    color: "#111",
    fontWeight: "600",
    fontSize: 13,
  },
  compactBtnRed: {
    backgroundColor: "#b91c1c",
    borderRadius: 6,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    marginBottom: 6,
  },
  compactBtnRedTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  compactBtnDisabled: {
    opacity: 0.6,
  },
  compactBtnDisabledTxt: {
    color: "#9ca3af",
  },

  /* 속도/톤 라벨 + 배치 */
  dualAdjustRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    marginBottom: 10,
    columnGap: 8,
  },
  adjustBlock: {
    flex: 1,
  },
  adjustLabel: {
    fontWeight: "600",
    color: "#111",
    marginBottom: 4,
    fontSize: 12,
  },
  rowBtns: {
    flexDirection: "row",
    columnGap: 6,
  },
  smallAdjBtn: {
    backgroundColor: "#007aff",
    borderRadius: 6,
    minWidth: 38,
    minHeight: 28,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  smallAdjTxt: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
    textAlign: "center",
  },

  /* 로그인 박스 */
  authBox: {
    borderTopWidth: 1,
    borderColor: "#eee",
    marginTop: 8,
    paddingTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 5,
    fontSize: 13,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginTop: 4,
    marginBottom: 4,
  },
  linkBtn: {
    paddingHorizontal: 4,
    paddingVertical: 3,
    marginRight: 4,
    marginBottom: 2,
  },
  link: {
    color: "#007aff",
    fontWeight: "600",
    fontSize: 12,
  },

  /* 구글 로그인 버튼 */
  googleBtn: {
    width: "100%",
    minHeight: 38,
    marginBottom: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  googleBtnTxt: {
    fontSize: 13,
    fontWeight: "600",
    color: "#111",
  },

  /* 카카오 로그인 버튼 */
  kakaoBtn: {
    width: "100%",
    minHeight: 38,
    marginBottom: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#FEE500",
    backgroundColor: "#FEE500",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  kakaoBtnTxt: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
  },
});
