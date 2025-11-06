// /app/screens/WordbookScreen.js
import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  Modal,
  Alert,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLearning } from "../context/LearningContext";

// 간단한 셔플 util
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function WordbookScreen() {
  const {
    wordbook,
    setWordbook,
    addToReview, // 복습 페이지로 보내는 함수
    quizHistory,
    setQuizHistory,
  } = useLearning();

  // ============ 단어 편집 관련 ============
  const [editingWord, setEditingWord] = useState(null);
  const [tempKo, setTempKo] = useState("");

  const startEditKo = (item) => {
    setEditingWord(item.word);
    setTempKo(item.userMeaningKo ?? "");
  };
  const saveKo = () => {
    if (!editingWord) return;
    const updated = wordbook.map((it) =>
      it.word === editingWord ? { ...it, userMeaningKo: tempKo } : it
    );
    setWordbook(updated);
    setEditingWord(null);
    setTempKo("");
  };
  const cancelKo = () => {
    setEditingWord(null);
    setTempKo("");
  };

  const removeItem = (target) => {
    setWordbook(wordbook.filter((x) => x.word !== target.word));
  };

  // ============ 전체 복사 (GPT 피드백용) ============
  const exportText = useMemo(() => {
    const header = `너는 영어 단어 뜻을 한국어로 자연스럽게 잘 설명했는지 평가하는 코치야.
아래는 [영어 단어 : 내가 쓴 한국어 설명] 목록이야.
각 항목마다
1) 자연스러운지 (자연/어색)
2) 틀리거나 빠진 핵심 의미 있으면 한 줄로만 짧게 교정 제안
3) 너무 사전식이거나 너무 두루뭉술하면 그 이유
를 bullet(*)로 알려줘.

답변은 각 단어별로만 해. 서론/결론 금지.\n\n`;
    const body = wordbook
      .map((item) => {
        const koPart =
          item.userMeaningKo && item.userMeaningKo.trim() !== ""
            ? item.userMeaningKo.trim()
            : "(아직 없음)";
        return `${item.word} : ${koPart}`;
      })
      .join("\n");
    return header + body;
  }, [wordbook]);

  const copyAll = async () => {
    if (!wordbook.length) {
      Alert.alert("복사할 단어가 없습니다.");
      return;
    }
    await Clipboard.setStringAsync(exportText);
    Alert.alert("복사 완료", "GPT에 붙여넣고 그대로 보내면 채점 받을 수 있어요.");
  };

  // ============ 퀴즈(학습세션) 관련 ============
  const hasItems = wordbook.length > 0;

  // 모달 오픈 여부
  const [quizVisible, setQuizVisible] = useState(false);

  // 출제 순서(섞인 index들)
  const [quizOrder, setQuizOrder] = useState([]); // [2,0,1,...]
  // 현재 문제 position (0 ~ quizOrder.length-1)
  const [quizPos, setQuizPos] = useState(0);

  // 이번 세션 정답공개 여부
  const [quizReveal, setQuizReveal] = useState(false);

  // 각 문제별 정오 기록
  // [{word: "apple", correct: true}, ...]
  const [sessionResults, setSessionResults] = useState([]);

  // 세션이 끝났는지 여부
  const [quizFinished, setQuizFinished] = useState(false);

  // 현재 출제 단어
  const quizItem = useMemo(() => {
    if (!quizOrder.length) return null;
    const wbIndex = quizOrder[quizPos];
    return wordbook[wbIndex];
  }, [quizOrder, quizPos, wordbook]);

  // 최근 학습 기록 (quizHistory 마지막 요소)
  const lastRecord = useMemo(() => {
    if (!quizHistory || !quizHistory.length) return null;
    return quizHistory[quizHistory.length - 1];
  }, [quizHistory]);

  // 새 퀴즈 세션 시작
  const startQuizSession = useCallback(() => {
    if (!hasItems) {
      Alert.alert("단어가 없습니다.");
      return;
    }
    const order = shuffleArray(wordbook.map((_, idx) => idx));
    setQuizOrder(order);
    setQuizPos(0);
    setQuizReveal(false);
    setSessionResults([]);
    setQuizFinished(false);
    setQuizVisible(true);
  }, [wordbook, hasItems]);

  // 모달 닫기
  const closeQuiz = () => {
    setQuizVisible(false);
  };

  // 정답 보기 토글
  const toggleReveal = () => {
    if (quizFinished) return; // 끝난 화면에선 의미 없음
    setQuizReveal((prev) => !prev);
  };

  // 현재 단어를 틀림 처리 -> 복습으로 보내기
  const markFailAndNext = () => {
    if (!quizItem) return;
    // 기록 추가
    const newRes = [
      ...sessionResults,
      { word: quizItem.word, correct: false },
    ];
    setSessionResults(newRes);

    // 복습으로 푸시
    if (addToReview) {
      addToReview({
        id: `word:${quizItem.word}`, // 고유키
        type: "word",
        prompt: quizItem.word,
        answer:
          (quizItem.userMeaningKo && quizItem.userMeaningKo.trim() !== ""
            ? quizItem.userMeaningKo.trim()
            : quizItem.meaning || ""),
        notes: "단어 암기 불안정",
      });
    }

    goNextOrFinish(newRes);
  };

  // 현재 단어를 맞음 처리
  const markPassAndNext = () => {
    if (!quizItem) return;
    const newRes = [
      ...sessionResults,
      { word: quizItem.word, correct: true },
    ];
    setSessionResults(newRes);
    goNextOrFinish(newRes);
  };

  // 다음 문제로 가거나 세션 종료
  const goNextOrFinish = (updatedResults) => {
    const isLast = quizPos >= quizOrder.length - 1;
    if (isLast) {
      // 세션 마감
      finishSession(updatedResults);
    } else {
      setQuizPos(quizPos + 1);
      setQuizReveal(false);
    }
  };

  // 세션 종료 처리
  const finishSession = (finalResults) => {
    // 성과 계산
    const total = finalResults.length;
    const correct = finalResults.filter((r) => r.correct).length;
    const percent = total > 0 ? Math.round((correct / total) * 100) : 0;

    // quizHistory push
    const now = new Date();
    const sessionRecord = {
      date: now.toISOString(), // 저장은 ISO로
      correct,
      total,
      percent,
    };

    if (setQuizHistory) {
      setQuizHistory([...(quizHistory || []), sessionRecord]);
    }

    // 화면 전환
    setQuizFinished(true);
    setQuizReveal(false);
  };

  // 모달 안에서 "재도전"
  const restartQuizInModal = () => {
    if (!hasItems) return;
    const order = shuffleArray(wordbook.map((_, idx) => idx));
    setQuizOrder(order);
    setQuizPos(0);
    setQuizReveal(false);
    setSessionResults([]);
    setQuizFinished(false);
  };

  // ===== 단어 카드 렌더러 =====
  const renderWordItem = ({ item }) => {
    const isEditing = editingWord === item.word;
    return (
      <View style={styles.card}>
        {/* 상단 헤더 */}
        <View style={styles.cardHeader}>
          <Text style={styles.word}>{item.word}</Text>

          <Pressable onPress={() => removeItem(item)} style={styles.delBtn}>
            <Text style={styles.delBtnTxt}>삭제</Text>
          </Pressable>
        </View>

        {/* 자동 의미(영문) */}
        {!!item.meaning && (
          <Text style={styles.meaningEn}>{item.meaning}</Text>
        )}

        {/* 내가 쓴 한국어 의미 */}
        {isEditing ? (
          <View style={styles.editBlock}>
            <Text style={styles.label}>내 번역(한국어)</Text>

            <TextInput
              style={styles.koInput}
              multiline
              placeholder="내 말로 설명해봐. 예: '피할 수 없는, 반드시 일어나는'"
              value={tempKo}
              onChangeText={setTempKo}
            />

            <View style={styles.editBtnRow}>
              <Pressable
                onPress={cancelKo}
                style={[styles.smallBtn, styles.cancelBtn]}
              >
                <Text style={styles.smallBtnTxt}>취소</Text>
              </Pressable>

              <Pressable
                onPress={saveKo}
                style={[styles.smallBtn, styles.saveBtn]}
              >
                <Text style={styles.smallBtnTxt}>저장</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.viewBlock}>
            <Text style={styles.label}>내 번역(한국어)</Text>

            <Text
              style={[
                styles.koText,
                !item.userMeaningKo && { color: "#999" },
              ]}
            >
              {item.userMeaningKo && item.userMeaningKo.trim() !== ""
                ? item.userMeaningKo
                : "아직 없음. 작성해볼래?"}
            </Text>

            <Pressable style={styles.editBtn} onPress={() => startEditKo(item)}>
              <Text style={styles.editBtnTxt}>
                {item.userMeaningKo ? "수정하기" : "작성하기"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  // ===== 상단 "이전 학습" 뷰 =====
  const renderLastRecordBox = () => {
    if (!lastRecord) return null;
    return (
      <View style={styles.lastRecordBox}>
        <Text style={styles.lastRecordTitle}>이전 학습</Text>
        <Text style={styles.lastRecordStat}>
          {lastRecord.correct}/{lastRecord.total} ({lastRecord.percent}%)
        </Text>

        <Text style={styles.lastRecordMsg}>오늘은 모두 맞아보자! 🔥</Text>

        <Pressable style={styles.retryBtn} onPress={startQuizSession}>
          <Text style={styles.retryBtnTxt}>재도전</Text>
        </Pressable>
      </View>
    );
  };

  // ====== 모달 내용 뷰 ======
  // 퀴즈 진행 중 화면
  const QuizBodyActive = () => {
    if (!quizItem) return null;
    return (
      <>
        {/* 상단: 단어 + 닫기 */}
        <View style={styles.quizTopRow}>
          <Text style={styles.quizWord}>{quizItem.word}</Text>

          <Pressable onPress={closeQuiz} style={styles.quizCloseX}>
            <Text style={styles.quizCloseXText}>×</Text>
          </Pressable>
        </View>

        {/* 진행률 */}
        <Text style={styles.progressTxt}>
          {quizPos + 1} / {quizOrder.length}
        </Text>

        {/* 정답 공개 영역 */}
        {quizReveal ? (
          <ScrollView
            style={styles.quizAnswerBox}
            contentContainerStyle={{ paddingBottom: 12 }}
          >
            <Text style={styles.quizAnswerLabel}>내 번역(한국어)</Text>
            <Text style={styles.quizAnswerTxt}>
              {quizItem.userMeaningKo && quizItem.userMeaningKo.trim() !== ""
                ? quizItem.userMeaningKo
                : "(아직 없음)"}
            </Text>

            <Text style={[styles.quizAnswerLabel, { marginTop: 12 }]}>
              원래 의미(영문/자동)
            </Text>
            <Text style={styles.quizAnswerTxt}>
              {quizItem.meaning || "(없음)"}
            </Text>
          </ScrollView>
        ) : (
          <View style={{ height: 120 }} />
        )}

        {/* 컨트롤: X / 보기 / O */}
        <View style={styles.quizBtnRowTri}>
          {/* 틀림 -> 복습에 추가되고 다음 */}
          <Pressable style={styles.iconBtn} onPress={markFailAndNext}>
            <Image
              source={require("../../assets/x_btn.png")}
              style={styles.iconImg}
              resizeMode="contain"
            />
          </Pressable>

          {/* 가운데 버튼: 정답 보기/숨기기 */}
          <Pressable style={styles.centerCircle} onPress={toggleReveal}>
            <Text style={styles.centerCircleTxt}>
              {quizReveal ? "숨기기" : "보기"}
            </Text>
          </Pressable>

          {/* 맞음 -> 그냥 다음 */}
          <Pressable style={styles.iconBtn} onPress={markPassAndNext}>
            <Image
              source={require("../../assets/o_btn.png")}
              style={styles.iconImg}
              resizeMode="contain"
            />
          </Pressable>
        </View>
      </>
    );
  };

  // 세션 종료 화면
  const QuizBodyFinished = () => {
    const total = sessionResults.length;
    const correct = sessionResults.filter((r) => r.correct).length;
    const percent = total ? Math.round((correct / total) * 100) : 0;

    return (
      <>
        <View style={styles.quizTopRow}>
          <Text style={styles.quizWord}>퀴즈 결과</Text>

          <Pressable onPress={closeQuiz} style={styles.quizCloseX}>
            <Text style={styles.quizCloseXText}>×</Text>
          </Pressable>
        </View>

        <Text style={[styles.progressTxt, { marginTop: 8 }]}>
          {correct}/{total} 맞음 ({percent}%)
        </Text>

        <Text style={styles.finishMsg}>
          틀린 단어들은 자동으로 복습에 들어갔어요.
        </Text>

        <Pressable
          style={[styles.bigActionBtn, { marginTop: 20 }]}
          onPress={restartQuizInModal}
        >
          <Text style={styles.bigActionBtnTxt}>다시 도전</Text>
        </Pressable>

        <Pressable
          style={[styles.bigActionBtn, styles.bigActionBtnSecondary]}
          onPress={closeQuiz}
        >
          <Text style={[styles.bigActionBtnTxt, { color: "#111" }]}>
            닫기
          </Text>
        </Pressable>
      </>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        {/* 상단 헤더 */}
        <View style={styles.headerRow}>
          <Text style={styles.title}>단어장</Text>

          <View style={styles.headerBtns}>
            <Pressable style={styles.utilBtn} onPress={copyAll}>
              <Text style={styles.utilBtnTxt}>전체복사</Text>
            </Pressable>

            <Pressable style={styles.utilBtn} onPress={startQuizSession}>
              <Text style={styles.utilBtnTxt}>퀴즈시작</Text>
            </Pressable>

          </View>
        </View>

        {/* 이전 학습 요약 박스 */}
        {renderLastRecordBox()}

        {/* 본문 리스트 */}
        {!wordbook.length ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>
              아직 저장된 단어가 없습니다.
            </Text>
            <Text style={styles.emptySub}>
              1페이지(본문 읽기)에서 단어를 길게 눌러 저장해보세요.
            </Text>
          </View>
        ) : (
          <FlatList
            style={{ flex: 1 }}
            data={wordbook}
            keyExtractor={(item) => item.word}
            renderItem={renderWordItem}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            contentContainerStyle={{
              paddingBottom: 200,
              paddingHorizontal: 16,
            }}
          />
        )}

        {/* ===== 퀴즈 모달 ===== */}
        <Modal
          animationType="fade"
          transparent={true}
          visible={quizVisible}
          onRequestClose={closeQuiz}
        >
          <View style={styles.quizOverlay}>
            <View style={styles.quizCard}>
              {quizFinished ? <QuizBodyFinished /> : <QuizBodyActive />}
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/* =========================
   스타일
   ========================= */
const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#fff",
    paddingTop: 12,
  },

  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
    paddingHorizontal: 16,
  },
  title: {
    fontWeight: "700",
    fontSize: 20,
    color: "#111",
  },
  headerBtns: {
    flexDirection: "row",
    gap: 8,
  },
  utilBtn: {
    backgroundColor: "#111",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  utilBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },

  lastRecordBox: {
    backgroundColor: "#111827",
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  lastRecordTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#9ca3af",
  },
  lastRecordStat: {
    fontSize: 16,
    fontWeight: "700",
    color: "#fff",
    marginTop: 4,
  },
  lastRecordMsg: {
    color: "#9ca3af",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  retryBtn: {
    alignSelf: "flex-start",
    marginTop: 10,
    backgroundColor: "#4a90e2",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  retryBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },

  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyText: {
    color: "#333",
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
  },
  emptySub: {
    color: "#888",
    fontSize: 13,
    marginTop: 6,
    textAlign: "center",
    lineHeight: 18,
  },

  card: {
    backgroundColor: "#fafafa",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#eee",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  word: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111",
    maxWidth: "70%",
  },
  delBtn: {
    backgroundColor: "#ff3b30",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    alignSelf: "flex-start",
  },
  delBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },

  meaningEn: {
    marginTop: 8,
    color: "#333",
    fontSize: 14,
    lineHeight: 20,
  },

  label: {
    marginTop: 12,
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
  },

  viewBlock: {
    marginTop: 4,
  },
  koText: {
    marginTop: 4,
    color: "#111",
    fontSize: 15,
    lineHeight: 20,
  },
  editBtn: {
    alignSelf: "flex-start",
    marginTop: 8,
    backgroundColor: "#4a90e2",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  editBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },

  editBlock: {
    marginTop: 4,
  },
  koInput: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 60,
    fontSize: 14,
    color: "#111",
    backgroundColor: "#fff",
    textAlignVertical: "top",
  },

  editBtnRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  smallBtn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 60,
    alignItems: "center",
  },
  cancelBtn: {
    backgroundColor: "#999",
  },
  saveBtn: {
    backgroundColor: "#111",
  },
  smallBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },

  /* ===== 퀴즈 모달 전체 ===== */
  quizOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  quizCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#ddd",
  },

  quizTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  quizWord: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111",
    flexShrink: 1,
    paddingRight: 8,
  },
  quizCloseX: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  quizCloseXText: {
    fontSize: 24,
    lineHeight: 24,
    color: "#444",
    fontWeight: "600",
  },

  progressTxt: {
    marginTop: 8,
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },

  quizAnswerBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    maxHeight: 240,
  },
  quizAnswerLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
  },
  quizAnswerTxt: {
    marginTop: 4,
    fontSize: 15,
    lineHeight: 20,
    color: "#111",
  },

  quizBtnRowTri: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 24,
    gap: 20,
  },

  // 좌/우: X / O 아이콘버튼
  iconBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.06)",
    justifyContent: "center",
    alignItems: "center",

    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 2,
  },
  iconImg: {
    width: 32,
    height: 32,
  },

  // 가운데 파란버튼 (정답보기/숨기기)
  centerCircle: {
    minWidth: 70,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#4a90e2",
    opacity: 0.9,
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",

    shadowColor: "#4a90e2",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  centerCircleTxt: {
    fontSize: 13,
    fontWeight: "600",
    color: "#fff",
  },

  // 세션 종료 화면
  finishMsg: {
    marginTop: 16,
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
  },
  bigActionBtn: {
    backgroundColor: "#4a90e2",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  bigActionBtnSecondary: {
    backgroundColor: "#e5e7eb",
    marginTop: 10,
  },
  bigActionBtnTxt: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
});
