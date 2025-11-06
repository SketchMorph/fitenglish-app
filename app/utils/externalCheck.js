// app/utils/externalCheck.js
// - ChatGPT 프롬프트 자동 복사
// - 브라우저(또는 앱)로 ChatGPT 열기
//
// Android 실제 기기에서 Linking.openURL("https://chatgpt.com") 같이
// 열리면 그냥 브라우저로 이동하게 될 거야.
// iOS도 마찬가지.
// expo-clipboard는 expo install expo-clipboard 로 설치되어 있어야 함.

import * as Clipboard from "expo-clipboard";
import { Linking, Platform, Alert } from "react-native";

// 1) 공통: 문자열을 클립보드에 복사
export async function copyPromptToClipboard(str) {
  try {
    await Clipboard.setStringAsync(str);
  } catch (err) {
    console.warn("Clipboard copy failed:", err);
  }
}

// 2) ChatGPT 열기
//    - 기본은 https://chatgpt.com
//    - (원한다면 여기서 특정 URL 프리셋으로 바꿀 수 있음)
export async function openChatGPT() {
  const url = "https://chatgpt.com";
  try {
    const can = await Linking.canOpenURL(url);
    if (can) {
      await Linking.openURL(url);
    } else {
      Alert.alert(
        "열기 실패",
        "ChatGPT 페이지를 열 수 없습니다. 브라우저에서 직접 열어주세요."
      );
    }
  } catch (err) {
    console.warn("openChatGPT error:", err);
    Alert.alert(
      "열기 실패",
      "ChatGPT 페이지를 여는 중 문제가 발생했습니다."
    );
  }
}

// (선택) iOS/Android 별도 처리하고 싶을 경우 사용 가능.
export function describePlatform() {
  return Platform.OS;
}
