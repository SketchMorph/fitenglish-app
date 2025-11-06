// /app/components/BottomTabs.js
import React from "react";
import { View, Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// 각 탭별 아이콘 매핑
const icons = {
  "듣기&읽기": "book",
  "번역&패턴": "construct",
  "단어장": "list",
  "복습": "refresh",
};

export default function BottomTabs({ activePage, setActivePage }) {
  const insets = useSafeAreaInsets();
  // 홈 인디케이터 영역을 피하도록 paddingBottom 확보
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-around",
        alignItems: "center",
        borderTopWidth: 1,
        borderColor: "#ddd",
        paddingVertical: 6,
        paddingBottom: bottomPad,
        backgroundColor: "#fafafa",
        elevation: 8, // Android shadow
        shadowColor: "#000", // iOS shadow
        shadowOpacity: 0.06,
        shadowRadius: 8,
      }}
    >
      {Object.keys(icons).map((pageKey) => {
        const isActive = activePage === pageKey;
        return (
          <Pressable
            key={pageKey}
            onPress={() => setActivePage(pageKey)}
            style={{
              alignItems: "center",
              flex: 1,
              paddingVertical: 2,
            }}
          >
            <Ionicons
              name={icons[pageKey]}
              size={22}
              color={isActive ? "#007aff" : "#666"}
            />
            <Text
              style={{
                fontSize: 11,
                color: isActive ? "#007aff" : "#666",
                marginTop: 2,
                fontWeight: isActive ? "600" : "400",
              }}
            >
              {pageKey}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
