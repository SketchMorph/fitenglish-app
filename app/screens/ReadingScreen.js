// /app/screens/ReadingScreen.js
import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import * as Speech from "expo-speech";
import { SafeAreaView } from "react-native-safe-area-context";
import PronunciationModal from "../components/PronunciationModal";
import { useLearning } from "../context/LearningContext";

export default function ReadingScreen() {
  const {
    sentences,
    currentIdx,
    setCurrentIdx,
    ttsRate,
    ttsPitch,
    bookmarks,
    setBookmarks,
  } = useLearning();

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [pronounceOpen, setPronounceOpen] = useState(false);

  const currentSentence = sentences[currentIdx] || "";

  // === 화면 크기 & 방향 ===
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  // sentences 기반 “북마크 목록” (index + text)
  const bookmarkEntries = useMemo(() => {
    if (!sentences.length || !bookmarks?.length) return [];
    const result = [];
    sentences.forEach((text, idx) => {
      if (bookmarks.includes(text)) {
        result.push({ index: idx, text });
      }
    });
    return result;
  }, [sentences, bookmarks]);

  const hasSentences = sentences.length > 0;

  function speakCurrent(thenAuto = false) {
    if (!currentSentence) return;
    Speech.stop();
    setAutoPlay(thenAuto);
    setIsSpeaking(true);

    Speech.speak(currentSentence, {
      language: "en-US",
      rate: ttsRate ?? 0.98,
      pitch: ttsPitch ?? 1.0,
      onDone: () => {
        setIsSpeaking(false);
        if (thenAuto) goNextAuto();
      },
      onStopped: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }

  function stopSpeaking() {
    try {
      Speech.stop();
    } catch {}
    setIsSpeaking(false);
    setAutoPlay(false);
  }

  function goPrev() {
    stopSpeaking();
    setCurrentIdx((i) => Math.max(0, i - 1));
  }

  function goNext() {
    stopSpeaking();
    setCurrentIdx((i) => Math.min(sentences.length - 1, i + 1));
  }

  function goNextAuto() {
    setTimeout(() => {
      setCurrentIdx((prev) => {
        const next = prev + 1;
        if (next < sentences.length) {
          setTimeout(() => speakCurrent(true), 80);
          return next;
        } else {
          setAutoPlay(false);
          return prev;
        }
      });
    }, 80);
  }

  function openPronounce() {
    stopSpeaking();
    setPronounceOpen(true);
  }

  function addBookmark() {
    if (!currentSentence) return;
    const already = bookmarks.includes(currentSentence);
    if (already) {
      // 토글로 쓰고 싶으면 여기서 제거
      setBookmarks(bookmarks.filter((s) => s !== currentSentence));
    } else {
      setBookmarks([...bookmarks, currentSentence]);
    }
  }

  function sentenceStyle(idx) {
    return idx === currentIdx
      ? [styles.sentence, styles.highlight]
      : styles.sentence;
  }

  // Sticky Header
  const Header = (
    <View style={styles.headerWrap}>
      <View style={styles.controls}>
        <Pressable
          style={styles.ctrlBtn}
          onPress={() => speakCurrent(true)}
          disabled={!hasSentences}
        >
          <Text style={styles.ctrlText}>본문전체읽기</Text>
        </Pressable>

        <Pressable
          style={styles.ctrlBtn}
          onPress={() =>
            isSpeaking ? stopSpeaking() : speakCurrent(false)
          }
          disabled={!hasSentences}
        >
          <Text style={styles.ctrlText}>
            {isSpeaking ? "일시정지" : "읽기"}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.ctrlBtn, styles.stopBtn]}
          onPress={stopSpeaking}
        >
          <Text style={styles.ctrlText}>정지</Text>
        </Pressable>

        <Pressable
          style={styles.ctrlBtn}
          onPress={goPrev}
          disabled={!hasSentences}
        >
          <Text style={styles.ctrlText}>이전</Text>
        </Pressable>
        <Pressable
          style={styles.ctrlBtn}
          onPress={goNext}
          disabled={!hasSentences}
        >
          <Text style={styles.ctrlText}>다음</Text>
        </Pressable>

        <Pressable
          style={styles.ctrlBtn}
          onPress={addBookmark}
          disabled={!hasSentences}
        >
          <Text style={styles.ctrlText}>
            {currentSentence && bookmarks.includes(currentSentence)
              ? "북마크 해제"
              : "북마크"}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  const renderSentenceList = () => {
    if (!hasSentences) {
      return (
        <ScrollView
          contentContainerStyle={[
            styles.scrollInner,
            { justifyContent: "center", alignItems: "center" },
          ]}
          stickyHeaderIndices={[0]}
        >
          {Header}
          <View style={{ padding: 24 }}>
            <Text style={{ color: "#555", textAlign: "center" }}>
              아직 문장이 없습니다.{"\n"}
              Listening/Reading 화면에서 TXT를 먼저 불러와 주세요.
            </Text>
          </View>
        </ScrollView>
      );
    }

    return (
      <ScrollView
        contentContainerStyle={styles.scrollInner}
        stickyHeaderIndices={[0]}
      >
        {Header}

        {sentences.map((s, idx) => (
          <View key={idx} style={styles.sentenceWrap}>
            <Text
              style={sentenceStyle(idx)}
              onPress={() => setCurrentIdx(idx)}
            >
              {s}
            </Text>
            {idx === currentIdx && (
              <View style={styles.inlineBar}>
                <Pressable
                  style={styles.inlineBtn}
                  onPress={openPronounce}
                >
                  <Text style={styles.inlineTxt}>발음/억양</Text>
                </Pressable>
              </View>
            )}
          </View>
        ))}

        {/* 세로 모드일 때만 북마크를 아래에 보여줌 */}
        {!isLandscape && bookmarkEntries.length > 0 && (
          <View style={styles.bookmarkBox}>
            <Text style={styles.bmTitle}>북마크</Text>
            {bookmarkEntries.map((b) => (
              <Pressable
                key={b.index}
                onPress={() => setCurrentIdx(b.index)}
              >
                <Text style={styles.bmItem}>
                  • ({b.index + 1}) {b.text}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    );
  };

  const renderBookmarkSide = () =>
    bookmarkEntries.length > 0 ? (
      <View style={styles.bookmarkSide}>
        <Text style={styles.bmTitleSide}>북마크</Text>
        <ScrollView>
          {bookmarkEntries.map((b) => (
            <Pressable
              key={b.index}
              onPress={() => setCurrentIdx(b.index)}
              style={styles.bmSideItemWrap}
            >
              <Text style={styles.bmSideIndex}>({b.index + 1})</Text>
              <Text style={styles.bmSideText}>{b.text}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    ) : (
      <View style={styles.bookmarkSideEmpty}>
        <Text style={styles.bmEmptyText}>북마크한 문장이 없습니다.</Text>
      </View>
    );

  return (
    <SafeAreaView style={styles.safe}>
      <View
        style={[
          styles.container,
          isLandscape && styles.containerRow,
        ]}
      >
        {/* 왼쪽: 본문 / 컨트롤 */}
        <View style={styles.leftPane}>{renderSentenceList()}</View>

        {/* 가로 모드일 때 오른쪽: 북마크 패널 */}
        {isLandscape && (
          <View style={styles.rightPane}>{renderBookmarkSide()}</View>
        )}

        {/* 발음/억양 모달 */}
        <PronunciationModal
          visible={pronounceOpen}
          onClose={() => setPronounceOpen(false)}
          sentence={currentSentence}
          ttsRate={ttsRate ?? 1.0}
          ttsPitch={ttsPitch ?? 1.0}
          onSave={null}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  container: { flex: 1 },
  containerRow: {
    flexDirection: "row",
  },
  leftPane: {
    flex: 2,
  },
  rightPane: {
    flex: 1,
    borderLeftWidth: 1,
    borderLeftColor: "#e5e7eb",
    backgroundColor: "#f9fafb",
  },
  scrollInner: { paddingBottom: 16 },

  headerWrap: {
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  controls: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  ctrlBtn: {
    backgroundColor: "#111827",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  stopBtn: { backgroundColor: "#b91c1c" },
  ctrlText: { color: "white", fontWeight: "700", fontSize: 13 },

  sentenceWrap: { marginTop: 12, paddingHorizontal: 16 },
  sentence: { fontSize: 16, lineHeight: 24, color: "#111827" },
  highlight: {
    backgroundColor: "#e6f0ff",
    borderRadius: 10,
    padding: 10,
  },
  inlineBar: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    alignItems: "center",
  },
  inlineBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#2563eb",
  },
  inlineTxt: { color: "white", fontWeight: "700", fontSize: 13 },

  /* 세로 모드 북마크 박스 */
  bookmarkBox: {
    marginTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  bmTitle: {
    fontWeight: "800",
    marginBottom: 6,
    fontSize: 14,
    color: "#111827",
  },
  bmItem: { paddingVertical: 4, color: "#111827", fontSize: 13 },

  /* 가로 모드 북마크 사이드 패널 */
  bookmarkSide: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  bookmarkSideEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bmTitleSide: {
    fontWeight: "800",
    fontSize: 14,
    marginBottom: 8,
    color: "#111827",
  },
  bmSideItemWrap: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
  },
  bmSideIndex: {
    fontSize: 12,
    fontWeight: "700",
    color: "#4b5563",
    minWidth: 40,
  },
  bmSideText: {
    fontSize: 13,
    color: "#111827",
    flex: 1,
  },
  bmEmptyText: {
    fontSize: 13,
    color: "#6b7280",
  },
});
