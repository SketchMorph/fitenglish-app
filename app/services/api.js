// app/services/api.js
import Constants from "expo-constants";

/** 서버 호스트 (Render) */
const HOST =
  Constants.expoConfig?.extra?.EXPO_PUBLIC_API_HOST ||
  process.env.EXPO_PUBLIC_API_HOST ||
  "";

// -----------------------------
// 1) 발음/억양 채점 (서버 경유)
// -----------------------------
export async function scorePronunciation({ uri, filename, mime, target }) {
  assertHost();
  const form = new FormData();
  form.append("audio", {
    uri,
    name: filename || "recording.m4a",
    type: mime || "audio/m4a",
  });
  form.append("target", target);

  const res = await fetch(`${HOST}/speech/score`, { method: "POST", body: form });
  await assertOk(res, "Server /speech/score failed");
  return await res.json(); // { transcript, accuracy, tips }
}

// -----------------------------
// 2) 음성 → 텍스트 (서버 경유)
// -----------------------------
export async function transcribeAudio({ uri, filename, mime }) {
  assertHost();
  const form = new FormData();
  form.append("file", {
    uri,
    name: filename || "recording.m4a",
    type: mime || "audio/m4a",
  });

  const res = await fetch(`${HOST}/transcribe`, { method: "POST", body: form });
  await assertOk(res, "Server /transcribe failed");
  const data = await res.json();
  return data.text || "";
}

// -----------------------------
// 3) 로컬 간이 채점 (오프라인 대체)
// -----------------------------
export function simpleTextScore(reference, hypothesis) {
  const ref = normalize(reference);
  const hyp = normalize(hypothesis);
  const dist = levenshtein(ref, hyp);
  const maxLen = Math.max(ref.length, hyp.length) || 1;
  const accuracy = Math.max(0, Math.round((1 - dist / maxLen) * 100));
  return { accuracy, tips: buildTips(ref, hyp) };
}

// ---------- 내부 유틸 ----------
function assertHost() {
  if (!HOST) {
    throw new Error("API_HOST가 설정되어 있지 않습니다. (.env의 EXPO_PUBLIC_API_HOST 확인)");
  }
}
async function assertOk(res, prefix = "Request failed") {
  if (!res.ok) {
    let tail = "";
    try { tail = await res.text(); } catch {}
    throw new Error(`${prefix}: ${res.status} ${tail}`);
  }
}
function normalize(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
}
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}
function buildTips(ref, hyp) {
  const tips = [];
  if (hyp.length < ref.length * 0.7) tips.push("문장을 끝까지 또박또박 읽어보세요.");
  if (/\b(a|an|the)\b/.test(ref) && !/\b(a|an|the)\b/.test(hyp)) tips.push("관사(a/an/the) 발음을 분명히 해보세요.");
  if (/\b(to|for|of|in|on|at)\b/.test(ref) && !/\b(to|for|of|in|on|at)\b/.test(hyp)) tips.push("전치사(to/for/of 등)를 빠뜨리지 않도록 해보세요.");
  if (tips.length === 0) tips.push("자연스러운 강세와 끊어 읽기를 연습해보세요.");
  return tips.slice(0, 3);
}
