// /App.js
import React from "react";
import { View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { LearningProvider, useLearning } from "./app/context/LearningContext";
import { AuthProvider } from "./app/context/AuthContext"; // ✅ 추가

// 화면들
import ListeningReadingScreen from "./app/screens/ListeningReadingScreen";
import TranslationPatternScreen from "./app/screens/TranslationPatternScreen";
import WordbookScreen from "./app/screens/WordbookScreen";
import ReviewScreen from "./app/screens/ReviewScreen";

// 하단 탭 바
import BottomTabs from "./app/components/BottomTabs";

/**
 * Shell
 * - 하단 탭/현재 페이지 상태 유지
 * - navRequest(전역에서 요청) 처리
 * - 1페이지 → 2페이지 전환 시 자동 읽기 플래그 세팅
 */
function Shell() {
  const { navRequest, setNavRequest, setContinueOnTranslate } = useLearning();

  // 기본 진입 탭은 "듣기&읽기"
  const [activePage, setActivePage] = React.useState("듣기&읽기");

  // 전역에서 "탭 바꿔!"라고 시그널 오면 반영
  React.useEffect(() => {
    if (navRequest) {
      setActivePage(navRequest);
      setNavRequest(null);
    }
  }, [navRequest, setNavRequest]);

  // 하단 탭 눌렀을 때
  const handleSetActivePage = (nextPage) => {
    // 듣기&읽기 → 번역&패턴 이동할 때 자동 재생 켜기
    if (activePage === "듣기&읽기" && nextPage === "번역&패턴") {
      setContinueOnTranslate(true);
    }
    setActivePage(nextPage);
  };

  // 현재 탭에 맞는 화면을 그려줌
  const renderScreen = () => {
    switch (activePage) {
      case "듣기&읽기":
        return <ListeningReadingScreen />;
      case "번역&패턴":
        return <TranslationPatternScreen />;
      case "단어장":
        return <WordbookScreen />;
      case "복습":
        return <ReviewScreen />;
      default:
        return <ListeningReadingScreen />;
    }
  };

  return (
    // top만 SafeArea로 보호해서 notch/상단바 겹침 방지
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 메인 화면 영역 */}
      <View style={{ flex: 1 }}>{renderScreen()}</View>

      {/* 하단 탭 바 (고정) */}
      <BottomTabs activePage={activePage} setActivePage={handleSetActivePage} />
    </SafeAreaView>
  );
}

/**
 * App
 * - SafeAreaProvider: iOS/안드 notch 대응 전체 컨텍스트
 * - AuthProvider: 로그인/회원 정보 (Supabase)
 * - LearningProvider: 전역 학습 상태(context)
 * - Shell: 실제 탭/화면 전환과 로직
 */
export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LearningProvider>
          <Shell />
        </LearningProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
