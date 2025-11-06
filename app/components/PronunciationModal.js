// /app/components/PronunciationModal.js

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  ScrollView,
  Alert,
  useWindowDimensions,
} from "react-native";
import * as Speech from "expo-speech";
import { Audio } from "expo-av";

/**
 * props:
 *  visible: boolean
 *  onClose: () => void
 *  sentence: string            // 연습할 문장
 *  ttsRate?: number            // 모범 발음 속도
 *  ttsPitch?: number           // 모범 발음 톤
 *  onSave?: ({ audioUri, memo, sentence }) => void
 */
export default function PronunciationModal({
  visible,
  onClose,
  sentence,
  ttsRate = 1.0,
  ttsPitch = 1.0,
  onSave,
}) {
  // ===== 화면 크기 / 방향 =====
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  // ===== 상태 =====
  const [isRecording, setIsRecording] = useState(false);
  const [recordingObj, setRecordingObj] = useState(null); // Audio.Recording instance

  const [userSound, setUserSound] = useState(null); // Audio.Sound instance
  const [userAudioUri, setUserAudioUri] = useState(null);
  const [isPlayingUser, setIsPlayingUser] = useState(false);

  const [isPlayingModel, setIsPlayingModel] = useState(false);

  const [memo, setMemo] = useState("");

  const hasRecorded = !!userAudioUri;

  // ===== 모달이 닫힐 때 전체 정리 =====
  useEffect(() => {
    if (!visible) {
      cleanupAll();
    }
  }, [visible]);

  async function cleanupAll() {
    // 녹음 중이면 마무리
    if (isRecording && recordingObj) {
      try {
        await recordingObj.stopAndUnloadAsync();
      } catch {}
    }
    setIsRecording(false);
    setRecordingObj(null);

    // 내 녹음 재생 중이면 정지/해제
    if (userSound) {
      try {
        await userSound.stopAsync();
      } catch {}
      try {
        await userSound.unloadAsync();
      } catch {}
    }
    setUserSound(null);
    setIsPlayingUser(false);

    // 모범 발음(TTS) 정지
    Speech.stop();
    setIsPlayingModel(false);

    // 메모 초기화 (원하면 유지해도 됨)
    setMemo("");
    // 녹음 파일까지 매 세션마다 지우고 싶다면 아래 주석 해제:
    // setUserAudioUri(null);
  }

  // ===== 유틸: 내 녹음 재생 정지 =====
  const stopUserPlayback = async () => {
    if (userSound) {
      try {
        await userSound.stopAsync();
      } catch {}
      try {
        await userSound.unloadAsync();
      } catch {}
    }
    setUserSound(null);
    setIsPlayingUser(false);
  };

  // ===== 유틸: 모범 발음(TTS) 정지 =====
  const stopModelPlayback = async () => {
    Speech.stop();
    setIsPlayingModel(false);
  };

  // ===== 녹음 토글 =====
  const toggleRecord = async () => {
    // 이미 녹음 중이면 -> 정지하고 URI 저장
    if (isRecording && recordingObj) {
      try {
        await recordingObj.stopAndUnloadAsync();
        const uri = recordingObj.getURI();
        setUserAudioUri(uri || null);
        console.log("record saved at:", uri);
      } catch (e) {
        console.warn("stop record err", e);
      } finally {
        setIsRecording(false);
        setRecordingObj(null);
      }
      return;
    }

    // 새로 녹음 시작
    await stopUserPlayback();
    await stopModelPlayback();

    try {
      // 1. 권한
      const perm = await Audio.requestPermissionsAsync();
      console.log("mic perm result:", perm);
      if (!perm.granted) {
        Alert.alert(
          "마이크 권한 필요",
          "마이크 권한이 없어. 설정에서 허용해줘야 녹음할 수 있어."
        );
        return;
      }

      // 2. 오디오 모드
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // 3. 녹음 인스턴스 생성/시작
      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync(
        Audio.RECORDING_OPTIONS_PRESET_HIGH_QUALITY
      );
      await rec.startAsync();
      console.log("recording started");

      setRecordingObj(rec);
      setIsRecording(true);

      // 새 녹음을 시작할 때마다 이전 take를 버리고 싶으면:
      // setUserAudioUri(null);
    } catch (e) {
      console.warn("record start err", e);
      Alert.alert(
        "녹음 오류",
        "녹음을 시작할 수 없었어:\n" + (e?.message || String(e))
      );
      setIsRecording(false);
      setRecordingObj(null);
    }
  };

  // ===== 내 발음 듣기 (사용자 녹음 재생) 토글 =====
  const onUserPlaybackStatusUpdate = (status) => {
    if (!status.isLoaded) return;
    if (status.didJustFinish) {
      setIsPlayingUser(false);
    }
  };

  const togglePlayUser = async () => {
    // 이미 재생 중이면 -> 정지
    if (isPlayingUser) {
      await stopUserPlayback();
      return;
    }

    // 새로 재생
    await stopModelPlayback();
    if (isRecording && recordingObj) {
      // 녹음 중에는 재생 금지
      return;
    }
    if (!userAudioUri) {
      // 아직 녹음된 파일이 없으면 못 들려줌
      return;
    }

    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: userAudioUri },
        { shouldPlay: true },
        onUserPlaybackStatusUpdate
      );
      setUserSound(sound);
      setIsPlayingUser(true);
    } catch (e) {
      console.warn("play user err", e);
      setIsPlayingUser(false);
    }
  };

  // ===== 모범 발음 듣기 (TTS) 토글 =====
  const togglePlayModel = async () => {
    // 이미 TTS 재생 중이면 -> 정지
    if (isPlayingModel) {
      await stopModelPlayback();
      return;
    }

    // 새로 재생
    await stopUserPlayback();
    if (isRecording && recordingObj) {
      return;
    }
    if (!sentence) {
      return;
    }

    setIsPlayingModel(true);
    Speech.speak(sentence, {
      language: "en-US",
      rate: ttsRate,
      pitch: ttsPitch,
      onDone: () => setIsPlayingModel(false),
      onStopped: () => setIsPlayingModel(false),
      onError: () => setIsPlayingModel(false),
    });
  };

  // ===== 저장 가능 여부 =====
  const canSave =
    hasRecorded && !isRecording && !isPlayingUser && !isPlayingModel;

  // ===== 저장 핸들러 =====
  const handleSave = () => {
    if (!canSave) return;
    if (onSave) {
      onSave({
        audioUri: userAudioUri,
        memo,
        sentence,
      });
    }
    onClose();
  };

  // ===== UI =====
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              // 세로/가로에 따라 크기 조정
              maxHeight: isLandscape ? height * 0.8 : height * 0.85,
              width: isLandscape ? Math.min(width * 0.8, 600) : "100%",
            },
          ]}
        >
          {/* 헤더 */}
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>발음 / 억양 연습</Text>
            <Pressable hitSlop={10} onPress={onClose}>
              <Text style={styles.closeX}>✕</Text>
            </Pressable>
          </View>

          {/* 현재 문장 */}
          <Text style={styles.sentenceText}>
            {sentence ? sentence : "(문장 없음)"}
          </Text>

          {/* 메인 컨텐츠 (스크롤 가능) */}
          <ScrollView
            style={[
              styles.contentArea,
              {
                maxHeight: isLandscape ? height * 0.45 : 260,
              },
            ]}
            contentContainerStyle={styles.contentInner}
          >
            {/* 첫 줄: 녹음 / 내 발음 듣기 */}
            <View style={styles.rowBtns}>
              {/* 녹음 */}
              <Pressable
                style={[
                  styles.controlBtn,
                  isRecording ? styles.btnActive : styles.btnIdle,
                ]}
                onPress={toggleRecord}
              >
                <Text style={styles.controlBtnText}>
                  {isRecording ? "정지" : "녹음"}
                </Text>
              </Pressable>

              {/* 내 발음 듣기 */}
              <Pressable
                style={[
                  styles.controlBtn,
                  hasRecorded
                    ? isPlayingUser
                      ? styles.btnActive
                      : styles.btnIdle
                    : styles.btnDisabled,
                ]}
                onPress={togglePlayUser}
                disabled={!hasRecorded}
              >
                <Text style={styles.controlBtnText}>
                  {isPlayingUser ? "정지" : "내 발음 듣기"}
                </Text>
              </Pressable>
            </View>

            {/* 모범 발음 듣기 */}
            <Pressable
              style={[
                styles.controlBtn,
                isPlayingModel ? styles.btnActive : styles.btnIdle,
                { width: "100%" },
              ]}
              onPress={togglePlayModel}
            >
              <Text style={styles.controlBtnText}>
                {isPlayingModel ? "정지" : "모범 발음 듣기"}
              </Text>
            </Pressable>

            {/* 메모 입력 */}
            <TextInput
              style={styles.memoInput}
              placeholder="메모 (선택): 어디가 어려웠는지 적어둘래?"
              multiline
              value={memo}
              onChangeText={setMemo}
            />
          </ScrollView>

          {/* 저장 버튼 */}
          <Pressable
            style={[
              styles.saveBtn,
              canSave ? styles.saveEnabled : styles.saveDisabled,
            ]}
            onPress={handleSave}
            disabled={!canSave}
          >
            <Text style={styles.saveBtnText}>저장</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// ===== styles =====
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  sheet: {
    width: "100%",
    maxHeight: "85%",
    borderRadius: 16,
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111",
  },
  closeX: {
    fontSize: 20,
    lineHeight: 20,
    color: "#444",
    fontWeight: "600",
  },
  sentenceText: {
    fontSize: 15,
    lineHeight: 22,
    color: "#111",
    fontWeight: "600",
    marginBottom: 12,
  },

  contentArea: {
    maxHeight: 260,
    borderRadius: 8,
  },
  contentInner: {
    paddingBottom: 16,
  },

  rowBtns: {
    flexDirection: "row",
    justifyContent: "space-between",
    columnGap: 12,
    marginBottom: 12,
  },

  controlBtn: {
    flex: 1,
    borderRadius: 10,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  btnIdle: {
    backgroundColor: "#111827",
  },
  btnActive: {
    backgroundColor: "#374151",
  },
  btnDisabled: {
    backgroundColor: "#9ca3af",
  },
  controlBtnText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#fff",
  },

  memoInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#fff",
    borderRadius: 8,
    minHeight: 60,
    textAlignVertical: "top",
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    marginTop: 12,
    marginBottom: 16,
  },

  saveBtn: {
    borderRadius: 10,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  saveEnabled: {
    backgroundColor: "#8da8ff",
  },
  saveDisabled: {
    backgroundColor: "#cbd5e1",
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#fff",
  },
});
