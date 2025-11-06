// /app/context/LearningContext.js
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import { Alert } from "react-native";
// 🔌 Supabase & Auth
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";
// 🌟 로컬 저장 (단어장, 복습 등)
import AsyncStorage from "@react-native-async-storage/async-storage";

const LearningContext = createContext(null);

// 로컬 저장 키들
const WORDBOOK_KEY = "fit:wordbook:v1";
const REVIEW_QUEUE_KEY = "fit:reviewQueue:v1";
const REVIEW_BACKUP_KEY = "fit:reviewBackups:v1";
const QUIZ_HISTORY_KEY = "fit:quizHistory:v1"; // 단어장 퀴즈 히스토리

export function LearningProvider({ children }) {
  // ===== 문장·학습 흐름 =====
  const [sentences, _setSentences] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);

  // ===== 사용자 약점/즐겨찾기/단어 관리 =====
  const [weakness, setWeakness] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [wordbook, setWordbook] = useState([]);
  const [wordInfo, setWordInfo] = useState(null);

  // ===== 음성(TTS) 설정 =====
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsPitch, setTtsPitch] = useState(1.0);

  // ===== 학습 진행도 (로컬) =====
  const [progress, setProgress] = useState({ percent: 0, time: 0 });

  // ===== 자동 이어듣기 플래그 =====
  const [continueOnTranslate, setContinueOnTranslate] = useState(false);

  // ===== 전역 네비 요청 =====
  const [navRequest, setNavRequest] = useState(null);

  // ===== 번역 & 패턴 결과 =====
  const [translationResults, _setTranslationResults] = useState({});

  // 🔹 번역 패턴 페이지 전용 "자체 북마크"
  const [translationBookmarks, setTranslationBookmarks] = useState({});

  // ===== 복습 큐 & 백업 =====
  const [reviewQueue, setReviewQueue] = useState([]);
  const [reviewBackups, setReviewBackups] = useState([]);

  // ✅ 단어장 퀴즈 히스토리
  const [quizHistory, setQuizHistory] = useState([]);

  // ------------------------------------------------------------------
  // 👇 Supabase 클라우드 동기화 상태
  // ------------------------------------------------------------------
  const auth = useAuth();
  const user = auth?.user ?? null;

  const [cloudWeaknesses, setCloudWeaknesses] = useState([]);
  const [cloudBookmarks, setCloudBookmarks] = useState([]);
  const [cloudProgress, setCloudProgress] = useState(null);
  const [loadingCloudData, setLoadingCloudData] = useState(false);

  const ensureUserOrWarn = useCallback(() => {
    if (!user) {
      Alert.alert("Login required", "Please sign in first.");
      return false;
    }
    return true;
  }, [user]);

  // ------------------------------------------------------------------
  // 🌟 단어장 로컬 저장/불러오기 + 로그인 시 Supabase 동기화
  // ------------------------------------------------------------------

  // 1) 앱 처음 켤 때: 로컬에서 단어장 불러오기 (로그인 여부와 상관없이)
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(WORDBOOK_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setWordbook(parsed);
        }
      } catch (e) {
        console.warn("load wordbook error:", e);
      }
    })();
  }, []);

  // 2) 단어장이 바뀔 때마다: 항상 로컬에 저장
  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem(
          WORDBOOK_KEY,
          JSON.stringify(wordbook || [])
        );
      } catch (e) {
        console.warn("save wordbook error:", e);
      }
    })();
  }, [wordbook]);

  // 3) 로그인 상태가 될 때:
  //    Supabase wordbook 로드 → "기존 단어장에 추가"만 수행 (중복 허용)
  useEffect(() => {
    if (!user) return;

    let cancelled = false;

    (async () => {
      try {
        const { data, error } = await supabase
          .from("wordbook")
          .select("word, meaning")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (error) {
          console.log("fetch wordbook cloud error:", error);
          return;
        }

        if (cancelled) return;

        const cloudItems =
          data?.map((row) => ({
            word: row.word,
            meaning: row.meaning ?? "",
          })) ?? [];

        if (!cloudItems.length) return;

        // 🔸 기존 로컬 단어장에 "추가"만 한다. (덮어쓰기 X, 리셋 X)
        setWordbook((prev) => [...(prev || []), ...cloudItems]);
      } catch (e) {
        console.log("wordbook cloud load exception:", e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // 4) 로그인 중 + 단어장 변경 시: Supabase에 전체 스냅샷 저장
  useEffect(() => {
    if (!user) return;

    (async () => {
      try {
        // 이 유저의 단어장 전체 삭제
        const { error: delError } = await supabase
          .from("wordbook")
          .delete()
          .eq("user_id", user.id);

        if (delError) {
          console.log("wordbook cloud delete error:", delError);
          // 실패해도 계속 진행
        }

        const payload = (wordbook || []).map((w) => ({
          user_id: user.id,
          word: w.word,
          meaning: w.meaning ?? "",
        }));

        if (!payload.length) return;

        const { error: insError } = await supabase
          .from("wordbook")
          .insert(payload);

        if (insError) {
          console.log("wordbook cloud insert error:", insError);
        }
      } catch (e) {
        console.log("wordbook cloud sync exception:", e);
      }
    })();
  }, [wordbook, user]);

  // ------------------------------------------------------------------
  // 🌟 복습 큐 / 백업 로컬 저장/불러오기
  // ------------------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const [rawQueue, rawBackups] = await Promise.all([
          AsyncStorage.getItem(REVIEW_QUEUE_KEY),
          AsyncStorage.getItem(REVIEW_BACKUP_KEY),
        ]);

        if (rawQueue) {
          const parsedQ = JSON.parse(rawQueue);
          if (Array.isArray(parsedQ)) {
            setReviewQueue(parsedQ);
          }
        }

        if (rawBackups) {
          const parsedB = JSON.parse(rawBackups);
          if (Array.isArray(parsedB)) {
            setReviewBackups(parsedB);
          }
        }
      } catch (e) {
        console.warn("load review local error:", e);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem(
          REVIEW_QUEUE_KEY,
          JSON.stringify(reviewQueue || [])
        );
      } catch (e) {
        console.warn("save reviewQueue error:", e);
      }
    })();
  }, [reviewQueue]);

  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem(
          REVIEW_BACKUP_KEY,
          JSON.stringify(reviewBackups || [])
        );
      } catch (e) {
        console.warn("save reviewBackups error:", e);
      }
    })();
  }, [reviewBackups]);

  // ------------------------------------------------------------------
  // 🌟 단어장 퀴즈 히스토리 로컬 저장/불러오기
  // ------------------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(QUIZ_HISTORY_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setQuizHistory(parsed);
        }
      } catch (e) {
        console.warn("load quizHistory error:", e);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem(
          QUIZ_HISTORY_KEY,
          JSON.stringify(quizHistory || [])
        );
      } catch (e) {
        console.warn("save quizHistory error:", e);
      }
    })();
  }, [quizHistory]);

  // ------------------------------------------------------------------
  // ❗ 문장 / 번역결과 Setter 래핑
  // ------------------------------------------------------------------
  const setTranslationResults = useCallback((updater) => {
    _setTranslationResults((prev) =>
      typeof updater === "function" ? updater(prev) : updater || {}
    );
  }, []);

  const setSentences = useCallback(
    (next) => {
      _setSentences(next || []);
      _setTranslationResults({});
      setTranslationBookmarks({});
    },
    [setTranslationBookmarks]
  );

  // ------------------------------------------------------------------
  // === Weaknesses (클라우드) ===
  // ------------------------------------------------------------------
  const fetchWeaknesses = useCallback(async () => {
    if (!user) {
      setCloudWeaknesses([]);
      return;
    }
    const { data, error } = await supabase
      .from("weaknesses")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.log("fetchWeaknesses error:", error);
      return;
    }
    setCloudWeaknesses(data || []);
  }, [user]);

  const addWeaknessCloud = useCallback(
    async ({ source_sentence, issue_summary, issue_detail }) => {
      if (!ensureUserOrWarn()) return;
      const { error } = await supabase.from("weaknesses").insert([
        {
          user_id: user.id,
          source_sentence,
          issue_summary,
          issue_detail,
        },
      ]);
      if (error) {
        console.log("addWeaknessCloud error:", error);
        Alert.alert("Error", "Failed to save weakness.");
        return;
      }
      fetchWeaknesses();
    },
    [user, ensureUserOrWarn, fetchWeaknesses]
  );

  // ------------------------------------------------------------------
  // === Bookmarks (클라우드) ===
  // ------------------------------------------------------------------
  const fetchBookmarksCloud = useCallback(async () => {
    if (!user) {
      setCloudBookmarks([]);
      return;
    }
    const { data, error } = await supabase
      .from("bookmarks")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.log("fetchBookmarksCloud error:", error);
      return;
    }
    setCloudBookmarks(data || []);
  }, [user]);

  const addBookmarkCloud = useCallback(
    async ({ sentence_en, sentence_ko, note }) => {
      if (!ensureUserOrWarn()) return;
      const { error } = await supabase.from("bookmarks").insert([
        {
          user_id: user.id,
          sentence_en,
          sentence_ko,
          note: note ?? "",
          reviewed: false,
        },
      ]);
      if (error) {
        console.log("addBookmarkCloud error:", error);
        Alert.alert("Error", "Failed to save bookmark.");
        return;
      }
      fetchBookmarksCloud();
    },
    [user, ensureUserOrWarn, fetchBookmarksCloud]
  );

  const toggleBookmarkReviewedCloud = useCallback(
    async (bookmarkId, newReviewedValue) => {
      if (!ensureUserOrWarn()) return;
      const { error } = await supabase
        .from("bookmarks")
        .update({ reviewed: newReviewedValue })
        .eq("id", bookmarkId);
      if (error) {
        console.log("toggleBookmarkReviewedCloud error:", error);
        Alert.alert("Error", "Failed to update bookmark.");
        return;
      }
      fetchBookmarksCloud();
    },
    [ensureUserOrWarn, fetchBookmarksCloud]
  );

  // ------------------------------------------------------------------
  // === Progress (클라우드) ===
  // ------------------------------------------------------------------
  const fetchProgressCloud = useCallback(async () => {
    if (!user) {
      setCloudProgress(null);
      return;
    }
    const { data, error } = await supabase
      .from("progress")
      .select("*")
      .eq("user_id", user.id)
      .limit(1)
      .single();
    if (error) {
      console.log("fetchProgressCloud info:", error);
      return;
    }
    if (data) {
      setCloudProgress(data);
    }
  }, [user]);

  const updateProgressCloud = useCallback(
    async ({ current_sentence_idx, mastery_percent }) => {
      if (!ensureUserOrWarn()) return;

      const row = {
        user_id: user.id,
        current_sentence_idx,
        mastery_percent,
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from("progress")
        .upsert([row], { onConflict: "user_id" })
        .select()
        .single();

      if (error) {
        console.log("updateProgressCloud error:", error);
        Alert.alert("Error", "Failed to update progress.");
        return;
      }

      setCloudProgress(data);
      setProgress((prev) => ({
        ...prev,
        percent: Number(data.mastery_percent || 0),
      }));
    },
    [user, ensureUserOrWarn]
  );

  // === 전체 새로고침 ===
  const refreshAllUserData = useCallback(async () => {
    if (!user) {
      setCloudWeaknesses([]);
      setCloudBookmarks([]);
      setCloudProgress(null);
      return;
    }
    setLoadingCloudData(true);
    await Promise.all([
      fetchWeaknesses(),
      fetchBookmarksCloud(),
      fetchProgressCloud(),
    ]);
    setLoadingCloudData(false);
  }, [user, fetchWeaknesses, fetchBookmarksCloud, fetchProgressCloud]);

  useEffect(() => {
    refreshAllUserData();
  }, [user, refreshAllUserData]);

  // ------------------------------------------------------------------
  // ====== ReviewQueue helpers ======
  // ------------------------------------------------------------------
  function hasReviewItem(id) {
    return reviewQueue.some((it) => it.id === id);
  }

  function addToReview(newItem) {
    setReviewQueue((prev) => {
      if (!newItem?.id) return prev;
      if (prev.some((it) => it.id === newItem.id)) return prev;
      return [
        ...prev,
        {
          ...newItem,
          stats: {
            attempts: 0,
            correct: 0,
            lastResult: null,
          },
        },
      ];
    });
  }

  function markReviewResult(id, passed) {
    setReviewQueue((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const attempts = (it.stats?.attempts ?? 0) + 1;
        const correct = (it.stats?.correct ?? 0) + (passed ? 1 : 0);
        return {
          ...it,
          stats: {
            attempts,
            correct,
            lastResult: passed ? "pass" : "fail",
          },
        };
      })
    );
  }

  function removeFromReview(id) {
    setReviewQueue((prev) => prev.filter((it) => it.id !== id));
  }

  // 문장 전체 약점 카드
  function sendSentenceWeaknessToReview(sentenceIdx) {
    const data = translationResults[sentenceIdx];
    const raw = sentences[sentenceIdx];
    const origSentence =
      typeof raw === "object" ? raw?.en || "" : raw || "";
    if (!origSentence) return;
    const bestSuggestion = data?.suggestion || "";
    const weaknessNote = (data?.criticalWeaknesses || [])
      .slice(0, 2)
      .join(", ");
    const reviewId = `sentFull:${sentenceIdx}`;
    addToReview({
      id: reviewId,
      type: "sentence",
      prompt:
        weaknessNote ||
        "이 문장은 아직 번역/패턴이 불안정합니다.",
      answer: bestSuggestion || "(자연스러운 번역 제안 없음)",
      notes: `문장 ${sentenceIdx + 1} 전체 약점`,
      meta: {
        sentenceIdx,
        originalEnglish: origSentence,
        weaknessBulletsFull: data?.criticalWeaknesses || [],
      },
    });
  }

  // bullet별 약점 카드
  function sendAllWeaknessBulletsToReview(sentenceIdx) {
    const data = translationResults[sentenceIdx];
    const raw = sentences[sentenceIdx];
    const originalEnglish =
      typeof raw === "object" ? raw?.en || "" : raw || "";
    if (!originalEnglish) return;
    const bulletsFull = data?.criticalWeaknesses || [];
    if (!bulletsFull.length) return;
    const correctedMeaning =
      data?.suggestion ||
      "(원문 의미를 자연스럽게 옮긴 해석 참고)";

    bulletsFull.forEach((fullBullet, i) => {
      let compact = fullBullet.split(/[.?!]/)[0];
      compact = compact.split("—")[0];
      compact = compact.split("–")[0];
      compact = compact.trim();
      const reviewId = `sentWeak:${sentenceIdx}:${i}`;
      addToReview({
        id: reviewId,
        type: "sentenceWeakness",
        prompt: `• ${compact}`,
        answer: correctedMeaning,
        notes: `문장 ${sentenceIdx + 1}의 치명적 약점 #${i + 1}`,
        meta: {
          sentenceIdx,
          originalEnglish,
          weaknessBulletsFull: [fullBullet],
        },
      });
    });
  }

  function sendPatternToReview(sentenceIdx, patternObj) {
    if (!patternObj) return;
    const reviewId = `pat:${sentenceIdx}:${patternObj.title}`;
    addToReview({
      id: reviewId,
      type: "pattern",
      prompt: patternObj.title || "(패턴)",
      answer:
        patternObj.explanation ||
        "이 패턴의 의미/용법을 네 말로 다시 설명해봐.",
      notes: "패턴 반복 연습 필요",
      meta: {
        sentenceIdx,
        patternTitle: patternObj.title,
      },
    });
  }

  // ===== 복습 스냅샷 =====
  const saveReviewBackup = useCallback(
    (summaryMeta) => {
      const timestamp = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const humanId = `${timestamp.getFullYear()}-${pad(
        timestamp.getMonth() + 1
      )}-${pad(timestamp.getDate())} ${pad(
        timestamp.getHours()
      )}:${pad(timestamp.getMinutes())}`;
      const snapshot = {
        id: humanId,
        createdAt: Date.now(),
        summary: summaryMeta,
        queue: reviewQueue.map((it) => ({
          ...it,
          stats: { ...(it.stats || {}) },
          meta: { ...(it.meta || {}) },
        })),
      };
      setReviewBackups((prev) => [snapshot, ...prev]);
    },
    [reviewQueue]
  );

  const restoreReviewBackup = useCallback(
    (id) => {
      const target = reviewBackups.find((b) => b.id === id);
      if (!target) return;
      setReviewQueue(
        target.queue.map((it) => ({
          ...it,
          stats: { ...(it.stats || {}) },
          meta: { ...(it.meta || {}) },
        }))
      );
    },
    [reviewBackups]
  );

  const deleteReviewBackup = useCallback((id) => {
    setReviewBackups((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // 🔹 백업 전체 교체 (JSON 불러오기용)
  const replaceReviewBackups = useCallback((nextBackups) => {
    if (!Array.isArray(nextBackups)) {
      setReviewBackups([]);
      return;
    }
    setReviewBackups(nextBackups);
  }, []);

  // ===== Context value =====
  const value = {
    // 학습 흐름
    sentences,
    setSentences,
    currentIdx,
    setCurrentIdx,

    // 취약점 / 북마크 / 단어장
    weakness,
    setWeakness,
    bookmarks,
    setBookmarks,
    wordbook,
    setWordbook,
    wordInfo,
    setWordInfo,

    // 음성 설정
    ttsRate,
    setTtsRate,
    ttsPitch,
    setTtsPitch,

    // 진행도
    progress,
    setProgress,

    // 탭/자동읽기
    continueOnTranslate,
    setContinueOnTranslate,
    navRequest,
    setNavRequest,

    // 번역&패턴 결과
    translationResults,
    setTranslationResults,

    // 번역패턴 페이지 전용 북마크
    translationBookmarks,
    setTranslationBookmarks,

    // 복습 큐 & 유틸
    reviewQueue,
    addToReview,
    markReviewResult,
    removeFromReview,
    sendSentenceWeaknessToReview,
    sendAllWeaknessBulletsToReview,
    sendPatternToReview,
    hasReviewItem,

    // 복습 백업
    reviewBackups,
    saveReviewBackup,
    restoreReviewBackup,
    deleteReviewBackup,
    replaceReviewBackups,

    // 단어장 퀴즈 히스토리
    quizHistory,
    setQuizHistory,

    // Supabase 클라우드 동기화 정보
    loadingCloudData,
    cloudWeaknesses,
    fetchWeaknesses,
    addWeaknessCloud,

    cloudBookmarks,
    fetchBookmarksCloud,
    addBookmarkCloud,
    toggleBookmarkReviewedCloud,

    cloudProgress,
    fetchProgressCloud,
    updateProgressCloud,

    refreshAllUserData,
  };

  return (
    <LearningContext.Provider value={value}>
      {children}
    </LearningContext.Provider>
  );
}

export function useLearning() {
  const ctx = useContext(LearningContext);
  if (!ctx) {
    throw new Error("useLearning() must be used inside <LearningProvider />");
  }
  return ctx;
}
