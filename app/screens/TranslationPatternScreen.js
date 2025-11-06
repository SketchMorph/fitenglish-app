// /app/screens/TranslationPatternScreen.js
import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  StyleSheet,
  Alert,
  Keyboard,
  useWindowDimensions,
} from "react-native";
import * as Speech from "expo-speech";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLearning } from "../context/LearningContext";
import SettingsButton from "../components/SettingsButton";
import { buildExternalPrompt } from "../utils/buildExternalPrompt";
import {
  copyPromptToClipboard,
  openChatGPT,
} from "../utils/externalCheck";

export default function TranslationPatternScreen() {
  const {
    sentences,
    currentIdx,
    setCurrentIdx,

    continueOnTranslate,
    setContinueOnTranslate,

    ttsRate,
    ttsPitch,

    translationResults,
    setTranslationResults,

    weakness,
    setWeakness,

    sendAllWeaknessBulletsToReview,
    sendPatternToReview,

    // 전역 자체 북마크
    translationBookmarks,
    setTranslationBookmarks,
  } = useLearning();

  // 📐 현재 화면 크기 / 방향
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const totalSentences = sentences.length;
  const currSentenceRaw = sentences[currentIdx] || "";

  // 문장은 string 또는 { en, ko }
  const originalEnglish =
    typeof currSentenceRaw === "object" && currSentenceRaw.en
      ? currSentenceRaw.en
      : currSentenceRaw;
  const referenceKorean =
    typeof currSentenceRaw === "object" && currSentenceRaw.ko
      ? currSentenceRaw.ko
      : "";

  // ===== 로컬 상태 =====
  const [userTranslation, setUserTranslation] = useState("");

  // GPT 전체 답변 붙여넣는 영역
  const [gptRawFeedback, setGptRawFeedback] = useState("");

  // 파싱 반영된 상태
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(null);
  const [suggestion, setSuggestion] = useState("");
  const [fullReport, setFullReport] = useState("");

  const [criticalWeaknesses, setCriticalWeaknesses] = useState([]);
  const [patternsForPractice, setPatternsForPractice] = useState([]);

  // 내 약점 메모 (수동 태깅)
  const [selfWeakNote, setSelfWeakNote] = useState("");
  const [weaknessTagsLocal, setWeaknessTagsLocal] = useState([]);

  // 패턴 연습 모달
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [practiceTarget, setPracticeTarget] = useState(null);

  // 내가 쓴 연습 문장
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceScore, setPracticeScore] = useState(null);
  const [practiceFeedback, setPracticeFeedback] = useState("");

  // 이번 문장에서 연습한 기록
  const [practiceHistory, setPracticeHistory] = useState([]);

  // 학습 상태 플래그 (이 문장에 대해 패턴 연습을 끝냈는지 여부)
  const [patternPracticeDone, setPatternPracticeDone] = useState(false);

  // 이번 문장 채점 시도 횟수 / 마지막 채점 시각
  const [gptAttempts, setGptAttempts] = useState(0);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);

  // 북마크 패널 표시 여부
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [note, setNote] = useState("");

  // ===== 전체 학습률 계산 =====
  const { masteredCount, masteredPercent } = useMemo(() => {
    const keys = Object.keys(translationResults || {});
    if (!keys.length || totalSentences === 0) {
      return { masteredCount: 0, masteredPercent: 0 };
    }

    let doneCount = 0;
    keys.forEach((k) => {
      const idx = parseInt(k, 10);
      const data = translationResults[idx];
      if (data?.patternPracticeDone) {
        doneCount += 1;
      }
    });

    const pct =
      totalSentences > 0
        ? Math.round((doneCount / totalSentences) * 100)
        : 0;

    return { masteredCount: doneCount, masteredPercent: pct };
  }, [translationResults, totalSentences]);

  // ===== 문장 숙련 여부 (참고용) =====
  const isSentenceMastered =
    submitted && (score ?? 0) >= 70 && patternPracticeDone;

  // ===== 북마크 관련 계산 =====
  const currentBookmark =
    translationBookmarks?.[currentIdx] || null;

  const bookmarkList = useMemo(() => {
    const values = Object.values(translationBookmarks || {});
    return values.sort(
      (a, b) => (a.idx ?? 0) - (b.idx ?? 0)
    );
  }, [translationBookmarks]);

  // ===== 문장 바뀔 때 기존 저장값 불러오기 =====
  useEffect(() => {
    const prev = translationResults?.[currentIdx];
    if (prev) {
      setUserTranslation(prev.userTranslation || "");
      setSubmitted(!!prev.submitted);
      setScore(prev.score ?? null);
      setSuggestion(prev.suggestion || "");
      setFullReport(prev.fullReport || "");
      setCriticalWeaknesses(prev.criticalWeaknesses || []);
      setPatternsForPractice(prev.patternsForPractice || []);
      setWeaknessTagsLocal(prev.weaknessTags || []);
      setPatternPracticeDone(!!prev.patternPracticeDone);
      setNote(prev.note || "");
      setPracticeHistory(prev.practiceHistory || []);
      setGptAttempts(prev.gptAttempts || 0);
      setLastUpdatedAt(prev.lastUpdatedAt || null);
    } else {
      // 초기화
      setUserTranslation("");
      setSubmitted(false);
      setScore(null);
      setSuggestion("");
      setFullReport("");
      setCriticalWeaknesses([]);
      setPatternsForPractice([]);
      setWeaknessTagsLocal([]);
      setPatternPracticeDone(false);
      setNote("");
      setPracticeHistory([]);
      setGptAttempts(0);
      setLastUpdatedAt(null);
    }

    // 새 문장 갈 때마다 부가 상태 초기화
    setGptRawFeedback("");
    setPracticeOpen(false);
    setPracticeTarget(null);
    setPracticeAnswer("");
    setPracticeScore(null);
    setPracticeFeedback("");
    setSelfWeakNote("");
  }, [currentIdx, translationResults]);

  // ===== 자동듣기 플래그 초기화 =====
  useEffect(() => {
    if (continueOnTranslate) {
      setContinueOnTranslate(false);
    }
  }, [continueOnTranslate, setContinueOnTranslate]);

  // ===== 유틸: 공백/제로폭문자 제거 =====
  const hardTrim = (str = "") =>
    str.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();

  const formatBookmarkTime = (ts) => {
    if (!ts) return "-";
    try {
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return "-";
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mi = String(d.getMinutes()).padStart(2, "0");
      return `${mm}/${dd} ${hh}:${mi}`;
    } catch (e) {
      return "-";
    }
  };

  // ===== 파싱 유틸 =====
  function findSectionIndex(lines, labels) {
    for (let i = 0; i < lines.length; i++) {
      const clean = hardTrim(lines[i]).toLowerCase();
      for (const rawLab of labels) {
        const lab = rawLab.toLowerCase();
        if (clean.includes(lab)) {
          return i;
        }
      }
    }
    return -1;
  }

  function extractBlockLines(lines, startIdx, stopIdxList) {
    const out = [];
    for (let i = startIdx + 1; i < lines.length; i++) {
      if (stopIdxList.includes(i)) break;
      out.push(lines[i].replace(/[\u200B-\u200D\uFEFF]/g, ""));
    }
    while (out.length && !hardTrim(out[0])) out.shift();
    while (out.length && !hardTrim(out[out.length - 1])) out.pop();
    return out;
  }

  function extractBulletItems(blockLines) {
    return blockLines
      .map((raw) => hardTrim(raw))
      .filter((l) => /^([-*•]\s+|\d+\.\s+)/.test(l))
      .map((l) => l.replace(/^([-*•]\s+|\d+\.\s+)/, ""))
      .filter(Boolean);
  }

  function stripPatternPrefix(txt = "") {
    let out = txt;
    out = out.replace(/^\**\s*pattern\s*\**\s*[:：-]?\s*/i, "");
    out = out.replace(/^\**\s*pattern\s*\**\s*[:：-]?\s*/i, "");
    out = out.replace(/^\*+\s*/, "");
    return hardTrim(out);
  }

  // ===== 패턴 bullets -> {id,title,explanation,example,drillPrompt}[] =====
  function parsePatternBullets(rawBullets) {
    return rawBullets.map((raw, idx) => {
      const cleanFull = hardTrim(raw);

      let title = "";
      const boldPatternMatch = cleanFull.match(
        /\*\*pattern\*\*\s*[:：-]?\s*([^/→\n]+)/i
      );
      if (boldPatternMatch) {
        title = hardTrim(boldPatternMatch[1]);
      } else {
        const firstChunk = cleanFull.split(/[\/→]/)[0];
        title = hardTrim(firstChunk);
      }
      title = stripPatternPrefix(title);

      let example = "";
      const exMatch = cleanFull.match(/"([^"]+)"\s*→\s*"([^"]+)"/);
      if (exMatch) {
        example = `${exMatch[1]} → ${exMatch[2]}`;
      } else {
        const tmp = cleanFull.split("/")[1] || "";
        const quoteAgain = tmp.match(/"([^"]+)"/);
        if (quoteAgain) {
          example = quoteAgain[1];
        }
      }

      let explanation = "";
      const slashSplit = cleanFull.split("/");
      if (slashSplit.length > 0) {
        explanation = stripPatternPrefix(slashSplit[0]);
        if (explanation.length > 80) {
          explanation = explanation.slice(0, 80).trim() + " …";
        }
      } else {
        explanation = stripPatternPrefix(cleanFull);
      }

      const cleanTitle = title || "(직접 복습용)";

      return {
        id: `${Date.now()}_${idx}`,
        title: cleanTitle,
        explanation:
          explanation ||
          "이 표현(시제/전치사 등)을 포함해서 너만의 예문을 직접 만들어보세요.",
        example,
        drillPrompt: `이 패턴 "${cleanTitle}" 을(를) 사용해서 네가 스스로 자연스럽다고 생각하는 영어 문장을 써봐.`,
      };
    });
  }

  // ===== 전체 GPT 응답에서 점수/제안/약점/패턴 추출 =====
  function minimalParse(fullTextRaw) {
    const text = fullTextRaw || "";
    if (!text.trim()) {
      return {
        parsedScore: null,
        parsedSuggestion: "",
        parsedWeaknessBullets: [],
        parsedPatterns: [],
      };
    }

    const lines = text.split(/\r?\n/).map((l) => l.replace(/\r/g, ""));

    const scoreIdx = findSectionIndex(lines, ["점수", "score"]);
    const natIdx = findSectionIndex(lines, [
      "자연스러운 번역 제안",
      "자연스러운 번역",
      "more natural translation",
      "natural suggestion",
    ]);
    const weakIdx = findSectionIndex(lines, [
      "치명적인 약점",
      "약점",
      "weakness",
      "weak points",
    ]);
    const patIdx = findSectionIndex(lines, ["패턴", "patterns", "pattern"]);

    const stopForNat = [weakIdx, patIdx]
      .filter((x) => x >= 0)
      .sort((a, b) => a - b);
    const stopForWeak = [patIdx]
      .filter((x) => x >= 0)
      .sort((a, b) => a - b);

    // 점수 파싱
    let parsedScore = null;
    if (scoreIdx >= 0) {
      const candidateLines = [
        lines[scoreIdx + 1],
        lines[scoreIdx],
        lines[scoreIdx + 2],
      ].filter(Boolean);

      outer: for (const ln of candidateLines) {
        const nums = ln.replace(/[^0-9]/g, " ").trim().split(/\s+/);
        for (const tok of nums) {
          const n = parseInt(tok, 10);
          if (!isNaN(n) && n >= 0 && n <= 100) {
            parsedScore = n;
            break outer;
          }
        }
      }
    }

    // 자연스러운 번역 제안
    let parsedSuggestion = "";
    if (natIdx >= 0) {
      const sugBlock = extractBlockLines(lines, natIdx, stopForNat);
      parsedSuggestion = sugBlock
        .filter(
          (l) => !/^([-*•]\s+|\d+\.\s+)/.test(l.trim())
        )
        .join(" ")
        .replace(/^["“”'「『]+/, "")
        .replace(/["“”'」』]+$/, "")
        .trim();
    }

    // 치명적인 약점 bullets
    let parsedWeaknessBullets = [];
    if (weakIdx >= 0) {
      const weakBlock = extractBlockLines(lines, weakIdx, stopForWeak);
      parsedWeaknessBullets = extractBulletItems(weakBlock);
    }

    // 패턴 bullets
    let parsedPatterns = [];
    if (patIdx >= 0) {
      const patBlock = extractBlockLines(lines, patIdx, []);
      const rawPatternBullets = extractBulletItems(patBlock);

      if (rawPatternBullets.length > 0) {
        parsedPatterns = parsePatternBullets(rawPatternBullets);
      } else {
        const joined = hardTrim(patBlock.join(" "));
        if (joined) {
          parsedPatterns = [
            {
              id: `${Date.now()}_fallback`,
              title: "(직접 복습용)",
              explanation:
                joined ||
                "문장에서 헷갈린 표현을 골라서 예문을 직접 만들어보세요.",
              example: "",
              drillPrompt:
                "방금 헷갈린 문법/표현을 반드시 포함해서 자연스러운 영어 문장을 써보세요.",
            },
          ];
        }
      }
    }

    if (!parsedPatterns.length) {
      parsedPatterns = [
        {
          id: `${Date.now()}_fallback2`,
          title: "(직접 복습용)",
          explanation:
            "문장에서 헷갈린 표현(시제, 전치사, to부정사 등)을 골라서 예문을 직접 만들어보세요.",
          example: "",
          drillPrompt:
            "방금 헷갈린 문법/표현을 반드시 포함해서 자연스러운 영어 문장을 써보세요.",
        },
      ];
    }

    return {
      parsedScore,
      parsedSuggestion,
      parsedWeaknessBullets,
      parsedPatterns,
    };
  }

  // ===== 전역 저장 헬퍼 =====
  const persistResult = useCallback(
    (extra = {}) => {
      const next = {
        ...translationResults,
        [currentIdx]: {
          userTranslation,
          submitted,
          score,
          suggestion,
          fullReport,
          criticalWeaknesses,
          patternsForPractice,
          weaknessTags: weaknessTagsLocal,
          patternPracticeDone,
          note,
          practiceHistory,
          gptAttempts,
          lastUpdatedAt,
          ...extra,
        },
      };
      setTranslationResults(next);
    },
    [
      translationResults,
      currentIdx,
      userTranslation,
      submitted,
      score,
      suggestion,
      fullReport,
      criticalWeaknesses,
      patternsForPractice,
      weaknessTagsLocal,
      patternPracticeDone,
      note,
      practiceHistory,
      gptAttempts,
      lastUpdatedAt,
      setTranslationResults,
    ]
  );

  // ===== 다시 듣기 =====
  const speakAgain = () => {
    if (!originalEnglish) return;
    Speech.speak(originalEnglish, {
      language: "en-US",
      rate: ttsRate,
      pitch: ttsPitch,
    });
  };

  const goPrev = () => {
    if (currentIdx <= 0) return;
    setCurrentIdx(currentIdx - 1);
  };

  const goNext = () => {
    if (currentIdx >= totalSentences - 1) return;
    setCurrentIdx(currentIdx + 1);
  };

  // ===== ChatGPT 프롬프트 복사 + 열기 =====
  const handleBuildAndOpen = useCallback(async () => {
    const safeUser = userTranslation.trim() || "(아직 번역 없음)";
    const prompt = buildExternalPrompt({
      originalEnglish,
      userKorean: safeUser,
    });
    await copyPromptToClipboard(prompt);
    await openChatGPT();
  }, [originalEnglish, userTranslation]);

  // ===== "결과 반영" 버튼 =====
  const handleApplyGPTFeedback = useCallback(() => {
    const raw = gptRawFeedback.trim();
    if (!raw) {
      Alert.alert("안내", "먼저 ChatGPT 답변을 붙여넣어 주세요.");
      return;
    }

    setFullReport(raw);

    const {
      parsedScore,
      parsedSuggestion,
      parsedWeaknessBullets,
      parsedPatterns,
    } = minimalParse(raw);

    const newAttempts = (gptAttempts || 0) + 1;
    const now = Date.now();

    setSubmitted(true);
    setScore(parsedScore ?? null);
    setSuggestion(parsedSuggestion || "");
    setCriticalWeaknesses(parsedWeaknessBullets || []);
    setPatternsForPractice(parsedPatterns || []);
    setGptAttempts(newAttempts);
    setLastUpdatedAt(now);

    persistResult({
      submitted: true,
      score: parsedScore ?? null,
      suggestion: parsedSuggestion || "",
      fullReport: raw,
      criticalWeaknesses: parsedWeaknessBullets || [],
      patternsForPractice: parsedPatterns || [],
      gptAttempts: newAttempts,
      lastUpdatedAt: now,
    });

    Alert.alert("반영 완료", "채점 결과가 저장되었어요.", [
      {
        text: "OK",
        onPress: () => {
          Keyboard.dismiss();
        },
      },
    ]);
  }, [gptRawFeedback, gptAttempts, persistResult]);

  // ===== 패턴 연습 채점 =====
  const evaluatePatternPractice = (pattern, answer) => {
    if (!pattern) {
      return {
        score: 0,
        feedback: "패턴 정보가 없습니다.",
      };
    }
    const ans = (answer || "").trim().toLowerCase();
    const key =
      (pattern.title || "").toLowerCase().split(" ")[0] || "";
    const ok = key && ans.includes(key);

    return ok
      ? {
          score: 100,
          feedback:
            "핵심 표현을 잘 썼어요! 의미도 자연스럽습니다.",
        }
      : {
          score: 60,
          feedback:
            "패턴의 핵심 표현(제목에 있는 표현)을 답문장에 그대로 써보면 더 좋아요.",
        };
  };

  const gradePractice = () => {
    const res = evaluatePatternPractice(practiceTarget, practiceAnswer);

    setPracticeScore(res.score);
    setPracticeFeedback(res.feedback);

    const newEntry = {
      patternTitle: practiceTarget?.title || "",
      answer: practiceAnswer,
      score: res.score,
      feedback: res.feedback,
    };
    const newHistory = [...practiceHistory, newEntry];
    setPracticeHistory(newHistory);

    persistResult({
      practiceHistory: newHistory,
    });

    if (!patternPracticeDone) {
      setPatternPracticeDone(true);
      persistResult({
        patternPracticeDone: true,
        practiceHistory: newHistory,
      });
    }
  };

  const startPractice = (patternObj) => {
    setPracticeTarget(patternObj);
    setPracticeAnswer("");
    setPracticeScore(null);
    setPracticeFeedback("");
    setPracticeOpen(true);
  };

  // ===== 약점 기록 수동 추가 =====
  const handleAddWeakNote = () => {
    if (!selfWeakNote.trim()) return;
    const item = selfWeakNote.trim();

    const mergedLocal = Array.from(new Set([...weaknessTagsLocal, item]));
    const mergedGlobal = Array.from(new Set([...(weakness || []), item]));

    setWeaknessTagsLocal(mergedLocal);
    setWeakness(mergedGlobal);

    persistResult({
      weaknessTags: mergedLocal,
    });

    setSelfWeakNote("");
  };

  // ===== "내 메모" (데이터는 남겨두지만 현재 UI에서는 사용 안 함) =====
  const handleNoteChange = (txt) => {
    setNote(txt);
    persistResult({ note: txt });
  };

  // ===== 북마크 저장 =====
  const handleSaveBookmark = useCallback(() => {
    if (!originalEnglish) {
      Alert.alert("안내", "먼저 문장을 불러온 뒤 북마크할 수 있어요.");
      return;
    }
    const now = Date.now();
    const snapshot = {
      idx: currentIdx,
      english: originalEnglish,
      userTranslation: userTranslation || "",
      score,
      patternPracticeDone,
      weaknessTags: weaknessTagsLocal || [],
      gptAttempts,
      lastUpdatedAt: now,
    };

    setTranslationBookmarks((prev) => ({
      ...(prev || {}),
      [currentIdx]: snapshot,
    }));

    Alert.alert(
      "북마크 저장",
      currentBookmark ? "북마크가 업데이트되었어요." : "이 문장이 북마크에 추가되었어요."
    );
  }, [
    originalEnglish,
    currentIdx,
    userTranslation,
    score,
    patternPracticeDone,
    weaknessTagsLocal,
    gptAttempts,
    setTranslationBookmarks,
    currentBookmark,
  ]);

  const handleJumpToBookmark = useCallback(
    (idx) => {
      setCurrentIdx(idx);
      setSettingsVisible(false);
    },
    [setCurrentIdx]
  );

  // ===== 화면 =====
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 상단 헤더 */}
      <View style={styles.headerRow}>
        {/* ← */}
        <Pressable onPress={goPrev} hitSlop={10} style={styles.navBtn}>
          <Text style={styles.navBtnTxt}>←</Text>
        </Pressable>

        {/* 문장 n / total */}
        <Text style={styles.headerIndexTxt}>
          문장 {currentIdx + 1} / {totalSentences || 0}
        </Text>

        {/* → */}
        <Pressable onPress={goNext} hitSlop={10} style={styles.navBtn}>
          <Text style={styles.navBtnTxt}>→</Text>
        </Pressable>

        {/* 다시 듣기 */}
        <Pressable style={styles.listenBtn} hitSlop={10} onPress={speakAgain}>
          <Text style={styles.listenBtnTxt}>다시 듣기</Text>
        </Pressable>

        {/* 북마크 패널 버튼 (기존 Settings 버튼 재사용) */}
        <View style={styles.settingsHitbox}>
          <SettingsButton onPress={() => setSettingsVisible(true)} />
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.bodyScroll,
          isLandscape && { paddingHorizontal: 20 },
        ]}
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps="handled"
      >
        {/* 학습 요약 상태 */}
        <View style={[styles.cardBlock, { paddingTop: 16 }]}>
          <Text style={styles.scoreTxt}>
            점수 {submitted ? score ?? "-" : "-"} / 100
          </Text>

          <Text style={styles.summaryTxt}>
            ChatGPT 분석 결과가 반영되었습니다.
          </Text>

          <Text style={styles.summaryTxt}>
            패턴 연습(이 문장): {patternPracticeDone ? "완료" : "미완"}
          </Text>

          <Text style={styles.summaryTxt}>
            이 문장 채점 시도: {gptAttempts || 0}회
          </Text>

          <Text style={styles.summaryTxt}>
            마지막 채점:{" "}
            {lastUpdatedAt ? formatBookmarkTime(lastUpdatedAt) : "-"}
          </Text>

          <Text
            style={[styles.summaryTxt, { marginTop: 6, fontWeight: "600" }]}
          >
            전체 학습률: {masteredPercent}% ({masteredCount} /{" "}
            {totalSentences || 0} 문장)
          </Text>
        </View>

        {/* 원문 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>원문</Text>
          <Text style={styles.originalSentence}>
            {originalEnglish || "(문장 없음)"}
          </Text>

          {!!referenceKorean && (
            <Text style={styles.referenceTxt}>
              (참고 번역) {referenceKorean}
            </Text>
          )}
        </View>

        {/* 내 번역 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>내 번역</Text>

          <TextInput
            multiline
            placeholder="여기에 번역을 적어보세요."
            style={styles.translationInput}
            value={userTranslation}
            onChangeText={(txt) => {
              setUserTranslation(txt);
              persistResult({
                userTranslation: txt,
              });
            }}
          />
        </View>

        {/* ChatGPT로 채점받기 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>ChatGPT로 채점받기</Text>

          <Pressable style={styles.chatgptBtn} onPress={handleBuildAndOpen}>
            <Text style={styles.chatgptBtnTxt}>
              프롬프트 자동복사 + ChatGPT 열기
            </Text>
          </Pressable>

          <Text style={styles.helperTxt}>
            버튼을 누르면:
            {"\n"}1) 현재 문장과 내 번역이 포함된 채점 요청 프롬프트가 자동으로
            클립보드에 복사되고
            {"\n"}2) ChatGPT가 열립니다.
            {"\n\n"}
            ChatGPT가 준 완성 답변을 아래 칸에 그대로 붙여넣고 {"<결과 반영>"}을
            누르세요.
          </Text>
        </View>

        {/* ChatGPT 결과 붙여넣기 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>ChatGPT 결과 붙여넣기</Text>

          <TextInput
            multiline
            value={gptRawFeedback}
            onChangeText={setGptRawFeedback}
            style={styles.feedbackInput}
            placeholder={`ChatGPT가 준 전체 답변을 그대로 붙여넣으세요.\n(형식: **점수:** ... **자연스러운 번역 제안:** ... **치명적인 약점:** ... **패턴:** ...)`}
            scrollEnabled
          />

          <Pressable
            style={[styles.primaryBtn, { marginTop: 12 }]}
            onPress={handleApplyGPTFeedback}
          >
            <Text style={styles.primaryBtnTxt}>결과 반영</Text>
          </Pressable>
        </View>

        {/* 자연스러운 번역 제안 */}
        {submitted && suggestion ? (
          <View style={styles.cardBlock}>
            <Text style={styles.blockLabel}>자연스러운 번역 제안</Text>
            <Text style={styles.originalSentence}>{suggestion}</Text>
          </View>
        ) : null}

        {/* 전체 분석 보고서 */}
        {submitted && fullReport ? (
          <View style={styles.cardBlock}>
            <Text style={styles.blockLabel}>전체 분석 보고서</Text>

            <View style={styles.reportBox}>
              <Text style={styles.reportText}>{fullReport}</Text>
            </View>
          </View>
        ) : null}

        {/* 치명적인 약점 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>치명적인 약점</Text>

          {criticalWeaknesses.length > 0 ? (
            <View style={styles.bulletBox}>
              {criticalWeaknesses.map((tip, i) => (
                <Text key={i} style={styles.tipItem}>
                  • {tip}
                </Text>
              ))}
            </View>
          ) : (
            <Text style={styles.noPatternTxt}>
              (자동 감지된 약점 없음)
            </Text>
          )}

          {/* bullet 단위 복습 추가 */}
          <Pressable
            style={[styles.secondaryBtn, { marginTop: 12 }]}
            onPress={() => {
              sendAllWeaknessBulletsToReview(currentIdx);
              Alert.alert(
                "복습에 추가됨",
                "치명적인 약점 각각이 복습 카드로 들어갔어요. 복습 페이지에서 점검해봐요."
              );
            }}
          >
            <Text style={styles.secondaryBtnTxt}>이 문장 복습에 추가</Text>
          </Pressable>

          {/* 개인 약점 메모 */}
          <TextInput
            multiline
            style={styles.noteInput}
            placeholder='ex) "시제 헷갈림", "관사 자꾸 빼먹음", "발음이 너무 빨라"'
            value={selfWeakNote}
            onChangeText={setSelfWeakNote}
          />

          <Pressable style={styles.secondaryBtn} onPress={handleAddWeakNote}>
            <Text style={styles.secondaryBtnTxt}>약점에 추가</Text>
          </Pressable>

          <Text style={styles.weakListTxt}>
            {weaknessTagsLocal && weaknessTagsLocal.length
              ? weaknessTagsLocal.join(", ")
              : "기록된 약점이 아직 없어요."}
          </Text>
        </View>

        {/* 패턴 */}
        <View style={styles.cardBlock}>
          <Text style={styles.blockLabel}>패턴</Text>

          {patternsForPractice.length === 0 ? (
            <Text style={styles.noPatternTxt}>
              이번 문장에서 뽑을 만한 주요 패턴은 없어요.
            </Text>
          ) : (
            patternsForPractice.map((p) => (
              <View key={p.id} style={styles.patternRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.patternTitle}>
                    {p.title || ""}
                  </Text>
                  <Text style={styles.patternDesc}>
                    {p.explanation || ""}
                  </Text>
                  {!!p.example && (
                    <Text style={styles.patternExample}>
                      예: {p.example}
                    </Text>
                  )}
                </View>

                <View style={styles.patternBtnCol}>
                  {/* 연습 */}
                  <Pressable
                    style={styles.patternBtn}
                    onPress={() => {
                      startPractice(p);
                    }}
                  >
                    <Text style={styles.patternBtnTxt}>연습</Text>
                  </Pressable>

                  {/* 복습추가 */}
                  <Pressable
                    style={[
                      styles.patternBtn,
                      {
                        marginTop: 8,
                        backgroundColor: "#4a90e2",
                      },
                    ]}
                    onPress={() => {
                      sendPatternToReview(currentIdx, p);
                      Alert.alert(
                        "복습에 추가됨",
                        "이 패턴이 복습 카드로 들어갔어요. 복습 페이지에서 점검해봐요."
                      );
                    }}
                  >
                    <Text style={styles.patternBtnTxt}>복습추가</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        {/* 내 연습 기록 */}
        {practiceHistory.length > 0 && (
          <View style={styles.cardBlock}>
            <Text style={styles.blockLabel}>내 연습 기록</Text>

            <View style={styles.historyBox}>
              {practiceHistory.map((h, idx) => (
                <View
                  key={idx}
                  style={{
                    marginBottom:
                      idx === practiceHistory.length - 1 ? 0 : 16,
                  }}
                >
                  <Text style={styles.historyPatternTitle}>
                    • {h.patternTitle || "(패턴)"}
                  </Text>

                  <Text style={styles.historyAnswerLabel}>내 문장</Text>
                  <Text style={styles.historyAnswerText}>{h.answer}</Text>

                  <Text style={styles.historyScore}>
                    점수 {h.score} / 100
                  </Text>
                  <Text style={styles.historyFeedback}>
                    {h.feedback}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* 패턴 연습 모달 */}
      <Modal
        visible={practiceOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setPracticeOpen(false)}
      >
        {/* 반투명 배경 */}
        <Pressable
          style={styles.practiceBackdrop}
          onPress={() => setPracticeOpen(false)}
        />

        <View
          style={[
            styles.practiceSheet,
            {
              top: isLandscape ? "10%" : "15%",
              bottom: isLandscape ? "10%" : "15%",
            },
          ]}
        >
          <Text style={styles.practiceTitle}>
            패턴 연습: {practiceTarget?.title || "(패턴)"}
          </Text>

          <Text style={styles.practicePrompt}>
            {practiceTarget?.drillPrompt ||
              "이 패턴을 사용해서 영어 문장을 만들어보세요."}
          </Text>

          <TextInput
            multiline
            style={styles.practiceInput}
            placeholder="여기에 직접 영어로 써보세요."
            value={practiceAnswer}
            onChangeText={setPracticeAnswer}
          />

          {practiceScore === null ? (
            <Pressable style={styles.primaryBtn} onPress={gradePractice}>
              <Text style={styles.primaryBtnTxt}>채점</Text>
            </Pressable>
          ) : (
            <>
              <Text style={styles.practiceResultScore}>
                패턴 점수 {practiceScore} / 100
              </Text>
              <Text style={styles.practiceResultFeedback}>
                {practiceFeedback}
              </Text>

              <Pressable
                style={[styles.secondaryBtn, { marginTop: 12 }]}
                onPress={() => {
                  setPracticeOpen(false);
                }}
              >
                <Text style={styles.secondaryBtnTxt}>닫기</Text>
              </Pressable>
            </>
          )}
        </View>
      </Modal>

      {/* 북마크 전용 패널 */}
      {settingsVisible && (
        <View style={styles.settingsOverlay} pointerEvents="box-none">
          {/* 투명한 백드롭 */}
          <Pressable
            style={styles.overlayBackdrop}
            onPress={() => setSettingsVisible(false)}
          />

          {/* 사이드 슬라이드 패널 */}
          <View
            style={[
              styles.sidePanel,
              {
                width: Math.min(
                  width * (isLandscape ? 0.45 : 0.7),
                  420
                ),
              },
            ]}
          >
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.panelInner}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.panelTitle}>북마크</Text>

              <View style={{ marginTop: 4 }}>
                <Text style={styles.bookmarkStatus}>
                  {currentBookmark
                    ? `이 문장은 북마크됨 (마지막 저장: ${formatBookmarkTime(
                        currentBookmark.lastUpdatedAt
                      )})`
                    : "북마크 없음"}
                </Text>

                <Pressable
                  style={[styles.secondaryBtn, { marginTop: 8 }]}
                  onPress={handleSaveBookmark}
                >
                  <Text style={styles.secondaryBtnTxt}>
                    {currentBookmark ? "북마크 업데이트" : "현재 문장 북마크"}
                  </Text>
                </Pressable>

                {bookmarkList.length > 0 && (
                  <View style={styles.bookmarkListBox}>
                    <Text style={styles.bookmarkListHeader}>
                      저장된 북마크
                    </Text>

                    <ScrollView
                      style={{ marginTop: 8 }}
                      keyboardShouldPersistTaps="handled"
                    >
                      {bookmarkList.map((bm) => (
                        <Pressable
                          key={bm.idx}
                          style={styles.bookmarkRow}
                          onPress={() => handleJumpToBookmark(bm.idx)}
                        >
                          <Text style={styles.bookmarkRowTitle}>
                            문장 {bm.idx + 1} · 점수{" "}
                            {bm.score ?? "-"} / 100 ·{" "}
                            {bm.patternPracticeDone
                              ? "패턴완료"
                              : "패턴미완"}
                          </Text>
                          {!!bm.english && (
                            <Text
                              style={styles.bookmarkRowPreview}
                              numberOfLines={1}
                            >
                              {bm.english}
                            </Text>
                          )}
                          <Text style={styles.bookmarkRowMeta}>
                            {bm.lastUpdatedAt
                              ? formatBookmarkTime(bm.lastUpdatedAt)
                              : "-"}{" "}
                            · 채점 {bm.gptAttempts || 0}회
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>

              <Pressable
                style={[
                  styles.primaryBtn,
                  { marginTop: 16, marginBottom: 24 },
                ]}
                onPress={() => setSettingsVisible(false)}
              >
                <Text style={styles.primaryBtnTxt}>닫기</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

/* ===== 스타일 ===== */
const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    backgroundColor: "#fff",
  },
  navBtn: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  navBtnTxt: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111",
  },
  headerIndexTxt: {
    flex: 1,
    fontSize: 14,
    color: "#111",
    fontWeight: "600",
    textAlign: "center",
  },
  listenBtn: {
    backgroundColor: "#007aff",
    borderRadius: 6,
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  listenBtnTxt: {
    fontSize: 13,
    fontWeight: "600",
    color: "#fff",
  },

  settingsHitbox: {
    marginLeft: 8,
    borderRadius: 8,
  },

  bodyScroll: {
    paddingBottom: 160,
    paddingHorizontal: 16,
    backgroundColor: "#fff",
  },

  cardBlock: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },

  blockLabel: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111",
    marginBottom: 8,
  },

  originalSentence: {
    fontSize: 16,
    lineHeight: 24,
    color: "#111",
    fontWeight: "600",
  },

  referenceTxt: {
    color: "#555",
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
  },

  translationInput: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    minHeight: 80,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    textAlignVertical: "top",
    marginBottom: 12,
  },

  chatgptBtn: {
    backgroundColor: "#4f2bc2",
    borderRadius: 8,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 12,
  },
  chatgptBtnTxt: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  helperTxt: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
  },

  feedbackInput: {
    borderWidth: 1,
    borderColor: "#999",
    borderRadius: 8,
    minHeight: 140,
    maxHeight: 220,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    textAlignVertical: "top",
    backgroundColor: "#fafafa",
  },

  primaryBtn: {
    backgroundColor: "#007aff",
    borderRadius: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  primaryBtnTxt: {
    fontSize: 14,
    fontWeight: "600",
    color: "#fff",
  },

  secondaryBtn: {
    backgroundColor: "#e5e7eb",
    borderRadius: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    marginTop: 12,
  },
  secondaryBtnTxt: {
    fontSize: 14,
    fontWeight: "600",
    color: "#111",
  },

  scoreTxt: {
    fontSize: 18,
    fontWeight: "700",
    color: "#007aff",
    marginBottom: 4,
  },
  summaryTxt: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
  },

  reportBox: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    backgroundColor: "#fafafa",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  reportText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
  },

  bulletBox: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#fafafa",
    marginBottom: 12,
  },
  tipItem: {
    fontSize: 14,
    color: "#111",
    lineHeight: 20,
    marginBottom: 4,
  },
  noPatternTxt: {
    fontSize: 14,
    lineHeight: 20,
    color: "#444",
  },

  noteInput: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    textAlignVertical: "top",
    backgroundColor: "#fff",
    marginTop: 12,
  },

  weakListTxt: {
    fontSize: 14,
    color: "#444",
    marginTop: 8,
    lineHeight: 20,
  },

  patternRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    columnGap: 12,
    marginBottom: 24,
  },
  patternTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    marginBottom: 4,
  },
  patternDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: "#444",
    marginBottom: 4,
  },
  patternExample: {
    fontSize: 13,
    lineHeight: 18,
    color: "#007aff",
    fontWeight: "500",
  },
  patternBtnCol: {
    flexShrink: 0,
  },
  patternBtn: {
    backgroundColor: "#111827",
    borderRadius: 6,
    minHeight: 36,
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  patternBtnTxt: {
    fontSize: 13,
    fontWeight: "600",
    color: "#fff",
  },

  historyBox: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    backgroundColor: "#fafafa",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  historyPatternTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    marginBottom: 4,
  },
  historyAnswerLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#444",
  },
  historyAnswerText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
    marginBottom: 4,
  },
  historyScore: {
    fontSize: 13,
    fontWeight: "600",
    color: "#007aff",
    marginBottom: 2,
  },
  historyFeedback: {
    fontSize: 13,
    lineHeight: 18,
    color: "#111",
  },

  practiceBackdrop: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  practiceSheet: {
    position: "absolute",
    left: 20,
    right: 20,
    top: "15%",
    bottom: "15%",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  practiceTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111",
    marginBottom: 8,
  },
  practicePrompt: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
    marginBottom: 12,
  },
  practiceInput: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    minHeight: 80,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    textAlignVertical: "top",
    marginBottom: 12,
  },
  practiceResultScore: {
    fontSize: 14,
    fontWeight: "700",
    color: "#007aff",
    marginTop: 8,
    marginBottom: 4,
  },
  practiceResultFeedback: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
  },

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
  sidePanel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: "#fff",
    borderLeftWidth: 1,
    borderColor: "#ddd",
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: -2, height: 4 },
  },
  panelInner: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  panelTitle: {
    fontWeight: "700",
    fontSize: 14,
    color: "#111",
    marginBottom: 12,
  },

  // 북마크 패널 스타일
  bookmarkStatus: {
    fontSize: 13,
    color: "#444",
  },
  bookmarkListBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "#fafafa",
    maxHeight: 320,
  },
  bookmarkListHeader: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
  },
  bookmarkRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  bookmarkRowTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#111",
  },
  bookmarkRowPreview: {
    fontSize: 12,
    color: "#333",
    marginTop: 2,
  },
  bookmarkRowMeta: {
    fontSize: 11,
    color: "#666",
    marginTop: 2,
  },
});
