// /app/screens/ReviewScreen.js
import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Pressable,
  ScrollView,
  Alert,
  Modal,
  Image,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLearning } from "../context/LearningContext";

export default function ReviewScreen() {
  const {
    reviewQueue,
    markReviewResult,
    removeFromReview,

    reviewBackups,
    saveReviewBackup,
    restoreReviewBackup,
    deleteReviewBackup,
    replaceReviewBackups,
  } = useLearning();

  // 현재 보고 있는 복습 아이템 인덱스
  const [idx, setIdx] = useState(0);

  // 정답/해설 보기 토글
  const [showAnswer, setShowAnswer] = useState(false);

  // 한 라운드(이번 복습 세션)의 총 항목 수를 기억
  const sessionTotalRef = useRef(null);

  // 지금까지 "O"로 맞춘(완료 처리된) 항목 수
  const [completedCount, setCompletedCount] = useState(0);

  // 축하 모달
  const [celebrateOpen, setCelebrateOpen] = useState(false);

  // 설정 패널
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 현재 아이템
  const current = reviewQueue[idx] || null;

  // ===== 세션 초기화 / 완료 감지 =====
  useEffect(() => {
    // 세션 처음 들어왔을 때만 총 개수 기록
    if (sessionTotalRef.current === null) {
      sessionTotalRef.current = reviewQueue.length;
    }
    // 완전 완료 시 축하 모달
    if (
      reviewQueue.length === 0 &&
      sessionTotalRef.current > 0 &&
      completedCount >= sessionTotalRef.current
    ) {
      setCelebrateOpen(true);
    }
  }, [reviewQueue, completedCount]);

  // ===== 진행도 텍스트 =====
  const progressText = useMemo(() => {
    const total = reviewQueue.length;
    if (!total) return "0 / 0";
    return `${idx + 1} / ${total}`;
  }, [idx, reviewQueue.length]);

  // ===== 학습률 계산 =====
  const masteryPercent = useMemo(() => {
    const baseTotal = sessionTotalRef.current || 0;
    if (baseTotal === 0) return 0;
    const ratio = completedCount / baseTotal;
    return Math.round(ratio * 100);
  }, [completedCount]);

  // ===== 복습 통계 / 요약 문구 =====
  const statsBundle = useMemo(() => {
    let attemptsSum = 0;
    let correctSum = 0;
    let lastSymbol = "-";
    let lastAttemptsSeen = -1;

    reviewQueue.forEach((item) => {
      const st = item.stats || {};
      const attempts = st.attempts || 0;
      const correct = st.correct || 0;

      attemptsSum += attempts;
      correctSum += correct;

      if (attempts > lastAttemptsSeen) {
        lastAttemptsSeen = attempts;
        if (st.lastResult === "pass") lastSymbol = "⭕";
        else if (st.lastResult === "fail") lastSymbol = "✕";
        else lastSymbol = "-";
      }
    });

    const acc =
      attemptsSum > 0
        ? Math.round((correctSum / attemptsSum) * 100)
        : 0;

    let comment;
    if (attemptsSum === 0) {
      comment =
        "아직 기본기가 덜 익었어요. 틀린 항목 위주로 다시 큰소리로 읽고 패턴까지 직접 문장 만들어보세요.";
    } else if (acc >= 80) {
      comment =
        "좋아요! 전반적으로 안정적이에요. 몇 개만 더 다듬으면 충분합니다.";
    } else if (acc >= 50) {
      comment =
        "절반 이상은 잡혔어요. 아직 흔들리는 표현을 집중해서 반복하면 좋아요.";
    } else {
      comment =
        "아직 기본기가 덜 익었어요. 틀린 항목 위주로 다시 큰소리로 읽고 패턴까지 직접 문장 만들어보세요.";
    }

    return {
      totalAttempts: attemptsSum,
      totalCorrect: correctSum,
      accuracyPercent: acc,
      lastResultSymbol: lastSymbol,
      totalSummaryComment: comment,
      itemCount: reviewQueue.length,
    };
  }, [reviewQueue]);

  const {
    totalAttempts,
    totalCorrect,
    accuracyPercent,
    lastResultSymbol,
    totalSummaryComment,
    itemCount,
  } = statsBundle;

  // ===== 다음 항목 =====
  const goNextItem = () => {
    if (!reviewQueue.length) return;
    const next = (idx + 1) % reviewQueue.length;
    setIdx(next);
    setShowAnswer(false);
  };

  // ✕ = fail (틀림)
  const handleFail = () => {
    if (!current) return;
    markReviewResult(current.id, false);
    goNextItem();
  };

  // ⭕ = pass (맞음 / 카드 제거)
  const handlePass = () => {
    if (!current) return;

    markReviewResult(current.id, true);
    setCompletedCount((prev) => prev + 1);

    const removingId = current.id;
    removeFromReview(removingId);

    setIdx((old) => {
      if (old >= reviewQueue.length - 1) return 0;
      return old;
    });

    setShowAnswer(false);
  };

  // 현재 카드 수동 제거 (이제 설정 패널 안에서 사용)
  const handleRemoveCurrent = () => {
    if (!current) {
      Alert.alert("삭제할 카드가 없어요.");
      return;
    }
    Alert.alert(
      "현재 카드를 제거할까요?",
      "이 항목을 복습 목록에서 빼도 될까요?",
      [
        { text: "취소", style: "cancel" },
        {
          text: "제거",
          style: "destructive",
          onPress: () => {
            removeFromReview(current.id);
            setIdx(0);
            setShowAnswer(false);
          },
        },
      ]
    );
  };

  // ==== 공유(텍스트 리포트) ====
  const handleClipboardExportReport = async () => {
    const baseTotal = sessionTotalRef.current || 0;
    const mastery = baseTotal
      ? Math.round((completedCount / baseTotal) * 100)
      : 0;

    if (baseTotal === 0 && !reviewQueue.length) {
      Alert.alert("내보낼 내용이 없어요.", "복습 항목이 없습니다.");
      return;
    }

    const lines = [];
    lines.push("=== 나의 학습 기록 ===");
    lines.push(
      `학습률: ${mastery}% (${completedCount} / ${baseTotal} 완료)`
    );
    lines.push(
      `최근 경향: ${
        lastResultSymbol === "⭕"
          ? "안정적"
          : lastResultSymbol === "✕"
          ? "아직 흔들림"
          : "-"
      }`
    );
    lines.push(`요약: ${totalSummaryComment}`);
    lines.push("");
    lines.push("=== 아직 남은 체크 항목들 ===");

    reviewQueue.forEach((item, i) => {
      const st = item.stats || {};
      lines.push(
        `[${i + 1}] 유형: ${renderTypeTag(item.type)} / 이유: ${
          item.notes || ""
        }`
      );
      lines.push(`기억해볼 것: ${item.prompt}`);
      if (item.answer) {
        lines.push(`해설/교정된 의미: ${item.answer}`);
      }
      lines.push(
        `시도 ${st.attempts ?? 0}회 / 정답 ${
          st.correct ?? 0
        }회 / 최근 ${
          st.lastResult === "pass"
            ? "⭕"
            : st.lastResult === "fail"
            ? "✕"
            : "-"
        }`
      );
      lines.push("--------------------");
    });

    const reportText = lines.join("\n");
    await Clipboard.setStringAsync(reportText);

    Alert.alert(
      "공유 준비 완료",
      "학습 기록을 메모에 남기거나 공유해보세요. 발전해가는 모습 정말 멋져요!"
    );
  };

  // ==== 백업 저장 ==== 
  const handleSnapshotSave = () => {
    const baseTotal = sessionTotalRef.current || reviewQueue.length;

    if (!baseTotal) {
      Alert.alert(
        "백업할 복습 항목이 없어요.",
        "현재 복습 라운드가 비어 있습니다."
      );
      return;
    }

    saveReviewBackup({
      totalAttempts,
      totalCorrect,
      accuracyPercent,
      itemCount,
      masteryPercent,
      completedCount,
      sessionTotal: sessionTotalRef.current || 0,
    });

    Alert.alert(
      "백업 완료",
      "지금까지의 복습 상태를 안전하게 기록해뒀어요."
    );
  };

  // ==== 백업 복원 ==== 
  const handleSnapshotRestore = (backupId) => {
    Alert.alert(
      "복원할까요?",
      `${backupId} 시점의 복습 목록으로 되돌립니다.`,
      [
        { text: "취소", style: "cancel" },
        {
          text: "복원",
          style: "destructive",
          onPress: () => {
            restoreReviewBackup(backupId);

            sessionTotalRef.current = null;
            setCompletedCount(0);
            setIdx(0);
            setShowAnswer(false);
            setCelebrateOpen(false);
          },
        },
      ]
    );
  };

  // ==== 백업 삭제 ==== 
  const handleSnapshotDelete = (backupId) => {
    Alert.alert(
      "삭제할까요?",
      "이 백업 기록을 완전히 지웁니다. 이 작업은 되돌릴 수 없어요.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "삭제",
          style: "destructive",
          onPress: () => {
            deleteReviewBackup(backupId);
          },
        },
      ]
    );
  };

  // ==== 백업 JSON 내보내기 (설정 패널용) ====
  const handleBackupJsonExport = async () => {
    if (!reviewBackups.length) {
      Alert.alert(
        "내보낼 백업이 없어요.",
        "먼저 상단의 '백업' 버튼으로 백업을 만들어주세요."
      );
      return;
    }

    const payload = {
      version: "review-backups-v1",
      exportedAt: new Date().toISOString(),
      backups: reviewBackups,
    };

    await Clipboard.setStringAsync(JSON.stringify(payload, null, 2));
    Alert.alert(
      "복사 완료",
      "백업 JSON이 클립보드에 복사됐어요.\n다른 기기나 로그인 상태에서 붙여넣기 해보세요."
    );
  };

  // ==== 백업 JSON 불러오기 (설정 패널용) ====
  const handleBackupJsonImport = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text || !text.trim()) {
        Alert.alert(
          "클립보드가 비어 있어요.",
          "먼저 JSON을 복사해둔 다음 다시 시도해주세요."
        );
        return;
      }

      let parsed = JSON.parse(text);
      const backups = Array.isArray(parsed) ? parsed : parsed.backups;

      if (!Array.isArray(backups)) {
        Alert.alert(
          "형식 오류",
          "JSON 안에서 backups 배열을 찾지 못했어요."
        );
        return;
      }

      replaceReviewBackups(backups);
      Alert.alert("불러오기 완료", "백업 목록이 갱신됐어요.");
    } catch (e) {
      console.warn("backup import error:", e);
      Alert.alert(
        "불러오기 실패",
        "JSON 형식이 올바른지 한 번 더 확인해 주세요."
      );
    }
  };

  // type 라벨
  function renderTypeTag(t) {
    if (t === "word") return "단어";
    if (t === "sentence") return "문장";
    if (t === "pattern") return "패턴";
    if (t === "sentenceWeakness") return "약점";
    return "기타";
  }

  // ===== UI =====
  return (
    <SafeAreaView style={styles.safe}>
      {/* 축하 모달 (라운드 100% 완료 시) */}
      <Modal
        visible={celebrateOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCelebrateOpen(false)}
      >
        <View style={styles.celebrateBackdrop}>
          <View style={styles.celebrateBox}>
            <Image
              source={require("../../assets/review_complete.png")}
              style={{ width: 200, height: 200, marginBottom: 16 }}
              resizeMode="contain"
            />
            <Text style={styles.celebrateTitle}>100% 완료!</Text>
            <Text style={styles.celebrateMsg}>
              이번 라운드의 약점들이 모두 정복됐어요. 너무 잘하고 있어요 👏
            </Text>

            <Pressable
              style={styles.celebrateCloseBtn}
              onPress={() => setCelebrateOpen(false)}
            >
              <Text style={styles.celebrateCloseTxt}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 설정 패널 모달 */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.settingsBackdrop}>
          <Pressable
            style={styles.settingsBackdropTouchable}
            onPress={() => setSettingsOpen(false)}
          />
          <View style={styles.settingsSheet}>
            <Text style={styles.settingsTitle}>복습 설정</Text>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: 24 }}
              showsVerticalScrollIndicator={false}
            >
              {/* 현재 카드 관리 */}
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>현재 카드</Text>
                <Text style={styles.settingsDesc}>
                  지금 보고 있는 복습 카드를 목록에서 제거합니다.
                </Text>
                <Pressable
                  style={[styles.settingsBtnDanger]}
                  onPress={handleRemoveCurrent}
                >
                  <Text style={styles.settingsBtnDangerTxt}>
                    현재 카드 제거
                  </Text>
                </Pressable>
              </View>

              {/* 백업 목록 */}
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>백업 목록</Text>
                {reviewBackups.length === 0 ? (
                  <Text style={styles.backupEmpty}>
                    아직 백업이 없습니다. 상단의 ‘백업’ 버튼을 눌러
                    지금 상태를 저장해보세요.
                  </Text>
                ) : (
                  reviewBackups.map((b, i) => (
                    <View
                      key={`${b.id}-${b.createdAt ?? i}`}
                      style={styles.backupRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.backupId}>{b.id}</Text>
                        <Text style={styles.backupMeta}>
                          항목 {b.summary?.itemCount ??
                            b.summary?.sessionTotal ??
                            0}
                          개 • 학습률{" "}
                          {b.summary?.masteryPercent ??
                            b.summary?.accuracyPercent ??
                            0}
                          % • 시도 {b.summary?.totalAttempts ?? 0}회
                        </Text>
                      </View>
                      <View style={styles.backupBtnCol}>
                        <Pressable
                          style={[styles.smallBtn, styles.restoreBtn]}
                          onPress={() => handleSnapshotRestore(b.id)}
                        >
                          <Text style={styles.smallBtnTxt}>복원</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.smallBtn, styles.deleteBtn]}
                          onPress={() => handleSnapshotDelete(b.id)}
                        >
                          <Text style={styles.smallBtnTxt}>삭제</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))
                )}
              </View>

              {/* 내보내기 / 불러오기 */}
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>
                  백업 내보내기 / 불러오기
                </Text>
                <Text style={styles.settingsDesc}>
                  JSON 형식으로 백업을 복사해 두면, 로그인 상태나 다른
                  기기에서 붙여넣기로 복원할 수 있어요.
                </Text>

                <Pressable
                  style={[styles.settingsWideBtn, { marginTop: 8 }]}
                  onPress={handleBackupJsonExport}
                >
                  <Text style={styles.settingsWideBtnTxt}>
                    JSON 내보내기 (클립보드로 복사)
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.settingsWideBtn, { marginTop: 8 }]}
                  onPress={handleBackupJsonImport}
                >
                  <Text style={styles.settingsWideBtnTxt}>
                    JSON 불러오기 (클립보드에서 읽기)
                  </Text>
                </Pressable>
              </View>
            </ScrollView>

            <Pressable
              style={styles.settingsCloseBtn}
              onPress={() => setSettingsOpen(false)}
            >
              <Text style={styles.settingsCloseTxt}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 상단 헤더 */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>복습</Text>
          <Text style={styles.subTitle}>
            {progressText} • 총 {reviewQueue.length}개
          </Text>
        </View>

        <Pressable
          style={styles.settingsHeaderBtn}
          onPress={() => setSettingsOpen(true)}
        >
          <Text style={styles.settingsHeaderBtnTxt}>설정</Text>
        </Pressable>
      </View>

      {/* 상단 고정 요약 바 */}
      <View style={styles.stickySummaryBar}>
        <View style={styles.summaryLeftCol}>
          <Text style={styles.sumLineTop}>
            학습률 {masteryPercent}% • 완료 {completedCount} /{" "}
            {sessionTotalRef.current || 0}
          </Text>

          <Text style={styles.sumLineSub}>{totalSummaryComment}</Text>
        </View>

        <View style={styles.summaryRightCol}>
          <Pressable
            style={[styles.smallHeaderBtn, styles.smallHeaderBtnPrimary]}
            onPress={handleSnapshotSave}
          >
            <Text style={styles.smallHeaderBtnTxt}>백업</Text>
          </Pressable>

          <Pressable
            style={[
              styles.smallHeaderBtn,
              styles.smallHeaderBtnDark,
              { marginTop: 6 },
            ]}
            onPress={handleClipboardExportReport}
          >
            <Text style={styles.smallHeaderBtnTxt}>공유</Text>
          </Pressable>
        </View>
      </View>

      {/* 메인 스크롤 (지금은 백업 목록 X, 카드만) */}
      <ScrollView
        style={styles.scrollSection}
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 현재 복습 카드 / 빈 상태 */}
        {!current ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyMain}>복습할 항목이 없어요 🎉</Text>
            <Text style={styles.emptyDesc}>
              방금까지 체크한 약점들이 모두 정복됐어요.
              {"\n"}필요하면 "번역&패턴" 화면에서 다시 약점을 복습에
              추가하고 새로운 라운드를 시작할 수 있어요.
            </Text>
          </View>
        ) : (
          <View style={styles.card}>
            {/* 태그 영역 */}
            <View style={styles.tagRow}>
              <Text style={styles.typeTag}>
                {renderTypeTag(current.type)}
              </Text>

              {!!current.notes && (
                <Text style={styles.notesTag} numberOfLines={1}>
                  {current.notes}
                </Text>
              )}
            </View>

            {/* 기억해볼 것 */}
            <Text style={styles.sectionLabel}>기억해볼 것</Text>
            <View style={styles.qaBox}>
              <ScrollView
                style={{ maxHeight: 180 }}
                contentContainerStyle={{ paddingBottom: 4 }}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.promptTxt}>{current.prompt}</Text>
              </ScrollView>
            </View>

            {/* 정답 / 해설 보기 */}
            {showAnswer && (
              <>
                <Text
                  style={[
                    styles.sectionLabel,
                    { marginTop: 16 },
                  ]}
                >
                  정답 / 해설
                </Text>

                <View style={styles.qaBox}>
                  <ScrollView
                    style={{ maxHeight: 300 }}
                    contentContainerStyle={{ paddingBottom: 4 }}
                    showsVerticalScrollIndicator={false}
                  >
                    {!!current.meta?.originalEnglish && (
                      <>
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "700",
                            color: "#666",
                            marginBottom: 4,
                          }}
                        >
                          원문
                        </Text>
                        <Text
                          style={{
                            fontSize: 15,
                            lineHeight: 20,
                            color: "#111",
                            marginBottom: 12,
                            fontWeight: "600",
                          }}
                        >
                          {current.meta.originalEnglish}
                        </Text>
                      </>
                    )}

                    {current.meta?.weaknessBulletsFull &&
                      current.meta.weaknessBulletsFull.length > 0 && (
                        <>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "700",
                              color: "#666",
                              marginBottom: 4,
                            }}
                          >
                            내가 틀린 핵심들
                          </Text>
                          {current.meta.weaknessBulletsFull.map(
                            (line, i) => (
                              <Text
                                key={i}
                                style={{
                                  fontSize: 15,
                                  lineHeight: 20,
                                  color: "#111",
                                  marginBottom: 8,
                                }}
                              >
                                {line}
                              </Text>
                            )
                          )}
                        </>
                      )}

                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: "#666",
                        marginBottom: 4,
                      }}
                    >
                      교정된 의미
                    </Text>
                    <Text style={styles.answerTxt}>
                      {current.answer || "(해설 없음)"}
                    </Text>

                    <Text style={styles.statLine}>
                      시도: {current.stats?.attempts ?? 0}회   ·   정답:{" "}
                      {current.stats?.correct ?? 0}회   ·   최근:{" "}
                      {current.stats?.lastResult === "pass"
                        ? "⭕"
                        : current.stats?.lastResult === "fail"
                        ? "✕"
                        : "-"}
                    </Text>
                  </ScrollView>
                </View>
              </>
            )}

            {/* 버튼 줄 */}
            <View style={styles.btnRow}>
              {/* ✕ 틀림 */}
              <Pressable
                style={[styles.sideBtn, styles.sideBtnFail]}
                onPress={handleFail}
              >
                <Text style={styles.sideBtnTxt}>✕</Text>
              </Pressable>

              {/* 보기 / 가리기 */}
              <Pressable
                style={styles.midBtn}
                onPress={() => setShowAnswer((v) => !v)}
              >
                <Text style={styles.midBtnTxt}>
                  {showAnswer ? "가리기" : "보기"}
                </Text>
              </Pressable>

              {/* ○ 맞음 */}
              <Pressable
                style={[styles.sideBtn, styles.sideBtnPass]}
                onPress={handlePass}
              >
                <Text style={styles.sideBtnTxt}>○</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ===== 스타일 ===== */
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
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  title: {
    fontWeight: "700",
    fontSize: 20,
    color: "#111",
  },
  subTitle: {
    marginTop: 4,
    fontSize: 13,
    color: "#666",
  },

  settingsHeaderBtn: {
    backgroundColor: "#111",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  settingsHeaderBtnTxt: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },

  /* 상단 고정 요약 바 */
  stickySummaryBar: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#eee",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fafafa",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  summaryLeftCol: {
    flex: 1,
    paddingRight: 12,
  },
  sumLineTop: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    marginBottom: 4,
  },
  sumLineSub: {
    fontSize: 12,
    lineHeight: 16,
    color: "#111",
  },
  summaryRightCol: {
    flexShrink: 0,
    flexDirection: "column",
  },
  smallHeaderBtn: {
    minWidth: 56,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  smallHeaderBtnPrimary: {
    backgroundColor: "#007aff",
  },
  smallHeaderBtnDark: {
    backgroundColor: "#4a5568",
  },
  smallHeaderBtnTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },

  /* 스크롤 섹션 */
  scrollSection: {
    flex: 1,
  },

  /* 빈 상태 */
  emptyWrap: {
    marginHorizontal: 16,
    marginTop: 24,
    marginBottom: 24,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 24,
    backgroundColor: "#fafafa",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#eee",
  },
  emptyMain: {
    color: "#111",
    fontSize: 16,
    fontWeight: "700",
  },
  emptyDesc: {
    marginTop: 8,
    color: "#666",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },

  /* 현재 복습 카드 */
  card: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 32,
    backgroundColor: "#fafafa",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#eee",
    padding: 16,
  },

  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    marginBottom: 12,
  },
  typeTag: {
    backgroundColor: "#111",
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  notesTag: {
    backgroundColor: "#e5e7eb",
    color: "#111",
    fontSize: 12,
    fontWeight: "500",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: "70%",
  },

  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
    marginBottom: 6,
  },

  qaBox: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  promptTxt: {
    fontSize: 16,
    lineHeight: 22,
    color: "#111",
    fontWeight: "600",
    flexShrink: 1,
  },

  answerTxt: {
    fontSize: 15,
    lineHeight: 20,
    color: "#111",
  },

  statLine: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 16,
    color: "#007aff",
    fontWeight: "600",
  },

  btnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
  },

  sideBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    marginHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#555",
  },
  sideBtnFail: {
    backgroundColor: "#555",
  },
  sideBtnPass: {
    backgroundColor: "#555",
  },
  sideBtnTxt: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },

  midBtn: {
    minWidth: 64,
    borderRadius: 28,
    backgroundColor: "#4a90e2",
    marginHorizontal: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  midBtnTxt: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },

  /* 축하 모달 */
  celebrateBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  celebrateBox: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: "center",
  },
  celebrateTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111",
    marginBottom: 8,
  },
  celebrateMsg: {
    fontSize: 14,
    lineHeight: 20,
    color: "#111",
    textAlign: "center",
    marginBottom: 16,
  },
  celebrateCloseBtn: {
    backgroundColor: "#007aff",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  celebrateCloseTxt: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },

  /* 설정 패널 모달 */
  settingsBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  settingsBackdropTouchable: {
    flex: 1,
  },
  settingsSheet: {
    width: "80%",
    maxWidth: 360,
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderTopLeftRadius: 16,
    borderBottomLeftRadius: 16,
  },
  settingsTitle: {
    fontWeight: "700",
    fontSize: 16,
    color: "#111",
    marginBottom: 12,
  },
  settingsSection: {
    marginBottom: 20,
  },
  settingsSectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    marginBottom: 6,
  },
  settingsDesc: {
    fontSize: 12,
    color: "#555",
    lineHeight: 18,
  },
  settingsBtnDanger: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#ff3b30",
    alignSelf: "flex-start",
  },
  settingsBtnDangerTxt: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
  settingsWideBtn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#111827",
  },
  settingsWideBtnTxt: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
  settingsCloseBtn: {
    marginTop: 4,
    alignSelf: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  settingsCloseTxt: {
    fontSize: 14,
    fontWeight: "600",
    color: "#007aff",
  },

  /* 백업 리스트 (설정 패널 안에서 사용) */
  backupEmpty: {
    fontSize: 13,
    color: "#666",
  },
  backupRow: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    backgroundColor: "#fafafa",
    flexDirection: "row",
    alignItems: "flex-start",
    columnGap: 12,
  },
  backupId: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    marginBottom: 4,
  },
  backupMeta: {
    fontSize: 12,
    color: "#444",
    lineHeight: 16,
  },
  backupBtnCol: {
    flexShrink: 0,
    alignItems: "flex-end",
    rowGap: 8,
  },
  smallBtn: {
    minWidth: 60,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
  },
  restoreBtn: {
    backgroundColor: "#2563eb",
  },
  deleteBtn: {
    backgroundColor: "#ff3b30",
  },
  smallBtnTxt: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },
});
