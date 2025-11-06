// /app/components/SettingsButton.js
import React from "react";
import { Pressable, Text, StyleSheet, useWindowDimensions } from "react-native";

export default function SettingsButton({ onPress }) {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [
        styles.btn,
        isLandscape && styles.btnLandscape,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.txt}>설정</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    backgroundColor: "#111",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  // 가로 모드에서는 약간 더 작고, 그림자 줄임 (UI 더 평평하게)
  btnLandscape: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    minHeight: 28,
    elevation: 1,
  },
  pressed: {
    opacity: 0.65,
    transform: [{ scale: 0.95 }],
  },
  txt: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
});
