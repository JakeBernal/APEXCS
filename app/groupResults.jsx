import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { getRoomLeaderboard } from "../lib/groupExamManager";
import { PASS_THRESHOLD } from "../lib/curriculum";
import { playTapSound } from "../lib/soundHelper";

const COLORS = {
  primary: "#386BF6",
  primaryDark: "#1D4ED8",
  primaryBg: "#EFF6FF",
  bg: "#F7F9FC",
  card: "#FFFFFF",
  text: "#14143A",
  muted: "#7D8FB3",
  border: "#EEF1F5",
  success: "#10B981",
  successBg: "#ECFDF5",
  danger: "#EF4444",
  dangerBg: "#FEF2F2",
  gold: "#F59E0B",
  goldBg: "#FEF3C7",
};

export default function GroupResultScreen({
  roomCode = "APX-408",
  isMonitorOnly = false,
  startedAt = null,
  timeLimitMinutes = 45,
  activeCount = null,
  userScore = 84,
  userCorrect = 42,
  userWrong = null,
  userSkipped = null,
  userTotal = 50,
  userDuration = 1520,
  subjectBreakdown = [],
  onTakeExam = null,
  onReviewAnswers,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [showImprovementModal, setShowImprovementModal] = useState(false);
  const [monitorSecondsLeft, setMonitorSecondsLeft] = useState(() => {
    const total = (timeLimitMinutes || 45) * 60;
    if (!startedAt) return total;
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    return Math.max(0, total - elapsed);
  });

  useEffect(() => {
    if (!isMonitorOnly || !startedAt) return;
    const total = (timeLimitMinutes || 45) * 60;
    const tick = () => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setMonitorSecondsLeft(Math.max(0, total - elapsed));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [isMonitorOnly, startedAt, timeLimitMinutes]);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await getRoomLeaderboard(roomCode);
      setData(res);
    } catch (err) {
      console.warn("Failed to load group leaderboard:", err);
    } finally {
      setLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    let cancelled = false;
    const cleanCode = (roomCode || "").trim().toUpperCase();

    const fetchLatest = () => {
      getRoomLeaderboard(cleanCode)
        .then((res) => {
          if (!cancelled) setData(res);
        })
        .catch((err) => {
          console.warn("Failed to load group leaderboard:", err);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };

    fetchLatest();

    // Listen for live score submissions from other takers in the same room
    const channel = supabase
      .channel(`room_${cleanCode}`)
      .on("broadcast", { event: "score_submitted" }, async ({ payload }) => {
        if (!payload || cancelled) return;
        try {
          const raw = await AsyncStorage.getItem("@apex_group_leaderboards_v1");
          const boards = raw ? JSON.parse(raw) : {};
          const list = boards[cleanCode] || [];
          const exists = list.some(
            (p) =>
              p.display_name === payload.display_name &&
              p.score === payload.score &&
              p.duration_seconds === payload.duration_seconds
          );
          if (!exists) {
            list.push(payload);
            boards[cleanCode] = list;
            await AsyncStorage.setItem("@apex_group_leaderboards_v1", JSON.stringify(boards));
          }
        } catch {}
        fetchLatest();
      })
      .subscribe();

    // Also poll every 5 seconds while viewing leaderboard so late finishers appear automatically
    const pollTimer = setInterval(fetchLatest, 5000);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      supabase.removeChannel(channel);
    };
  }, [roomCode]);

  const formatDuration = (seconds) => {
    const m = Math.floor((seconds || 0) / 60);
    const s = (seconds || 0) % 60;
    return `${m}m ${s < 10 ? "0" : ""}${s}s`;
  };

  const isUserPassed = userScore >= PASS_THRESHOLD;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
      {/* Header Bar */}
      <View style={styles.header}>
        <View style={{ flex: 1, marginRight: 12 }}>
          <View style={styles.badgeRow}>
            <View style={styles.trackBadge}>
              <View style={styles.trackDot} />
              <Text style={styles.trackBadgeText}>ROOM {roomCode} RESULTS</Text>
            </View>
          </View>
          <Text style={styles.title}>Batch Leaderboard</Text>
          <Text style={styles.subtitle}>
            Standardized examination results across all batch examinees
          </Text>
        </View>

        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close Leaderboard"
        >
          <Ionicons name="close" size={24} color={COLORS.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* User Summary Card (Hidden when Host is Monitoring Only) */}
        {isMonitorOnly ? (
          <LinearGradient
            colors={[COLORS.primary, COLORS.primaryDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.userCard}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: "rgba(255,255,255,0.2)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="eye-outline" size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.userCardLabel}>HOST LIVE MONITOR</Text>
                <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "800", marginTop: 2 }}>
                  Room {roomCode} In Progress
                </Text>
                <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 }}>
                  Rankings update automatically as takers submit.
                </Text>
              </View>
            </View>

            <View style={styles.userCardDivider} />

            <View style={styles.userStatsRow}>
              <View>
                <Text style={styles.userStatVal}>{formatDuration(monitorSecondsLeft)}</Text>
                <Text style={styles.userStatLbl}>TIME LEFT</Text>
              </View>
              {typeof activeCount === "number" && (
                <View>
                  <Text style={styles.userStatVal}>{activeCount}</Text>
                  <Text style={styles.userStatLbl}>ACTIVE IN ROOM</Text>
                </View>
              )}
              {onTakeExam && (
                <TouchableOpacity
                  onPress={onTakeExam}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: "#FFFFFF",
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    minHeight: 44,
                    borderRadius: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Ionicons name="play" size={14} color={COLORS.primaryDark} />
                  <Text style={{ fontSize: 13, fontWeight: "800", color: COLORS.primaryDark }}>
                    Take Exam
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </LinearGradient>
        ) : (
          <LinearGradient
            colors={isUserPassed ? [COLORS.primary, COLORS.primaryDark] : ["#475569", "#1E293B"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.userCard}
          >
            <View style={styles.userCardTop}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.userCardLabel}>YOUR FINAL RATING</Text>
                <Text style={styles.userCardScore}>{userScore}%</Text>
              </View>
              {isUserPassed ? (
                <View style={[styles.statusBadge, styles.statusBadgePass]}>
                  <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                  <Text style={[styles.statusBadgeText, styles.statusTextPass]}>
                    CSC PASSED (80%+)
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.statusBadge, styles.statusBadgeFail]}
                  onPress={() => {
                    playTapSound();
                    setShowImprovementModal(true);
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="View topics that need improvement"
                >
                  <Ionicons name="alert-circle" size={14} color={COLORS.danger} />
                  <Text style={[styles.statusBadgeText, styles.statusTextFail]}>
                    NEEDS IMPROVEMENT
                  </Text>
                  <Ionicons name="chevron-forward" size={13} color={COLORS.danger} />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.userCardDivider} />

            <View style={styles.userStatsRow}>
              <View>
                <Text style={styles.userStatVal}>{userCorrect}/{userTotal}</Text>
                <Text style={styles.userStatLbl}>CORRECT</Text>
              </View>
              <View>
                <Text style={styles.userStatVal}>{formatDuration(userDuration)}</Text>
                <Text style={styles.userStatLbl}>TIME TAKEN</Text>
              </View>
              <View>
                <Text style={styles.userStatVal}>80%</Text>
                <Text style={styles.userStatLbl}>CUT-OFF</Text>
              </View>
            </View>
          </LinearGradient>
        )}

        {/* Batch Class Analytics Summary */}
        {data && (
          <View style={styles.metricsGrid}>
            <View style={styles.metricCard}>
              <Text style={styles.metricVal}>{data.totalTakers}</Text>
              <Text style={styles.metricLbl}>TAKERS</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={[styles.metricVal, { color: COLORS.success }]}>{data.passRate}%</Text>
              <Text style={styles.metricLbl}>CLASS PASS RATE</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricVal}>{data.avgScore}%</Text>
              <Text style={styles.metricLbl}>CLASS AVERAGE</Text>
            </View>
          </View>
        )}

        {/* Leaderboard Table */}
        <View style={styles.leaderboardSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Reviewee Rankings</Text>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setLoading(true);
                loadLeaderboard();
              }}
              style={styles.refreshBtn}
              hitSlop={10}
            >
              <Ionicons name="refresh" size={16} color={COLORS.primary} />
              <Text style={styles.refreshBtnText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.loadingText}>Compiling batch results...</Text>
            </View>
          ) : (
            <View style={styles.rankListCard}>
              {data?.participants?.map((participant, index) => {
                const isTop3 = index < 3;
                const podiumColors = ["#F59E0B", "#94A3B8", "#B45309"];
                const rankColor = isTop3 ? podiumColors[index] : COLORS.muted;
                const passed = (participant.score ?? 0) >= PASS_THRESHOLD;

                return (
                  <View key={participant.id || index}>
                    <View style={styles.rankRow}>
                      {/* Rank Position */}
                      <View style={[styles.rankBadge, isTop3 && { backgroundColor: `${rankColor}15` }]}>
                        <Text style={[styles.rankText, { color: rankColor }]}>
                          #{index + 1}
                        </Text>
                      </View>

                      {/* Taker User Icon */}
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 17,
                          backgroundColor: isTop3 ? `${rankColor}20` : "#EFF6FF",
                          alignItems: "center",
                          justifyContent: "center",
                          marginRight: 10,
                        }}
                      >
                        <Ionicons
                          name="person"
                          size={16}
                          color={isTop3 ? rankColor : COLORS.primary}
                        />
                      </View>

                      {/* Name & Duration */}
                      <View style={styles.rankNameCol}>
                        <Text style={styles.rankName} numberOfLines={1}>
                          {participant.display_name}
                        </Text>
                        <Text style={styles.rankMeta}>
                          {formatDuration(participant.duration_seconds)}
                        </Text>
                      </View>

                      {/* Score & CSC Badge */}
                      <View style={styles.rankScoreCol}>
                        <Text style={styles.rankScoreText}>{participant.score}%</Text>
                        <Text style={[styles.rankPassIndicator, { color: passed ? COLORS.success : COLORS.danger }]}>
                          {passed ? "Pass" : "Fail"}
                        </Text>
                      </View>
                    </View>
                    {index < (data?.participants?.length || 0) - 1 && (
                      <View style={styles.rowDivider} />
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Review Answers Action */}
        {!isMonitorOnly && onReviewAnswers && (
          <TouchableOpacity
            style={styles.reviewBtn}
            onPress={onReviewAnswers}
            activeOpacity={0.88}
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={18} color={COLORS.primary} />
            <Text style={styles.reviewBtnText}>Review My Answers & Explanations</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Personal Focus Areas Modal */}
      <Modal
        visible={showImprovementModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowImprovementModal(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 20,
              padding: 20,
              maxHeight: "78%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ fontSize: 18, fontWeight: "700", color: COLORS.text }}>
                  Performance Stats & Focus Areas
                </Text>
                <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 2 }}>
                  Your score: {userScore}% vs. Class Avg: {data?.avgScore ?? userScore}%
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowImprovementModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Close performance stats"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 22,
                  backgroundColor: COLORS.bg,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons name="close" size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {/* Quick Stat Pills */}
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              <View style={{ flex: 1, backgroundColor: COLORS.successBg, borderRadius: 10, paddingVertical: 8, alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.success }}>{userCorrect}</Text>
                <Text style={{ fontSize: 10, fontWeight: "700", color: COLORS.muted }}>CORRECT</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: COLORS.dangerBg, borderRadius: 10, paddingVertical: 8, alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.danger }}>
                  {userWrong ?? Math.max(0, userTotal - userCorrect - (userSkipped || 0))}
                </Text>
                <Text style={{ fontSize: 10, fontWeight: "700", color: COLORS.muted }}>WRONG</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: COLORS.bg, borderRadius: 10, paddingVertical: 8, alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>{userSkipped ?? 0}</Text>
                <Text style={{ fontSize: 10, fontWeight: "700", color: COLORS.muted }}>SKIPPED</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: "#EFF6FF", borderRadius: 10, paddingVertical: 8, alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.primary }}>
                  {userTotal > 0 ? `${Math.round(userDuration / userTotal)}s` : "0s"}
                </Text>
                <Text style={{ fontSize: 10, fontWeight: "700", color: COLORS.muted }}>AVG PACE</Text>
              </View>
            </View>

            {/* Gap to Passing Banner */}
            <View
              style={{
                backgroundColor: "#FFFBEB",
                borderWidth: 1,
                borderColor: "#FDE68A",
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#92400E" }}>
                Need +{Math.max(0, Math.ceil((userTotal * PASS_THRESHOLD) / 100) - userCorrect)} more correct answer(s) to reach the {PASS_THRESHOLD}% CSC passing cut-off.
              </Text>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ marginBottom: 14 }}>
              {Array.isArray(subjectBreakdown) && subjectBreakdown.length > 0 ? (
                [...subjectBreakdown]
                  .map((item) => {
                    const total = Number(item?.total || 0);
                    const correct = Number(item?.correct || 0);
                    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
                    return { ...item, total, correct, pct };
                  })
                  .sort((a, b) => a.pct - b.pct)
                  .map((subj, idx) => {
                    const isBelowPass = subj.pct < PASS_THRESHOLD;
                    return (
                      <View
                        key={`${subj.title || "subject"}-${idx}`}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          backgroundColor: isBelowPass ? COLORS.dangerBg : COLORS.successBg,
                          marginBottom: 10,
                          borderWidth: 1,
                          borderColor: isBelowPass ? "#FECACA" : "#A7F3D0",
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "700",
                              color: COLORS.text,
                              flex: 1,
                              paddingRight: 8,
                            }}
                          >
                            {subj.title || "Subject"}
                          </Text>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "700",
                              color: isBelowPass ? COLORS.danger : COLORS.success,
                            }}
                          >
                            {subj.pct}% ({subj.correct}/{subj.total})
                          </Text>
                        </View>
                        {/* Accuracy Progress Bar */}
                        <View
                          style={{
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: "rgba(15, 23, 42, 0.08)",
                            marginTop: 8,
                            overflow: "hidden",
                          }}
                        >
                          <View
                            style={{
                              width: `${Math.max(4, Math.min(100, subj.pct))}%`,
                              height: "100%",
                              borderRadius: 3,
                              backgroundColor: isBelowPass ? COLORS.danger : COLORS.success,
                            }}
                          />
                        </View>
                        {Array.isArray(subj.chapters) && subj.chapters.length > 0 && (
                          <View style={{ marginTop: 6, gap: 3 }}>
                            {[...subj.chapters]
                              .map((ch) => {
                                const chTotal = Number(ch?.total || 0);
                                const chCorrect = Number(ch?.correct || 0);
                                const chPct =
                                  chTotal > 0 ? Math.round((chCorrect / chTotal) * 100) : 0;
                                return { ...ch, chTotal, chCorrect, chPct };
                              })
                              .filter((ch) => ch.chTotal > 0 && ch.chPct < PASS_THRESHOLD)
                              .sort((a, b) => a.chPct - b.chPct)
                              .map((ch, cIdx) => (
                                <Text
                                  key={`${ch.title}-${cIdx}`}
                                  style={{ fontSize: 12, color: "#475569" }}
                                >
                                  • {ch.title}: {ch.chPct}% ({ch.chCorrect}/{ch.chTotal})
                                </Text>
                              ))}
                          </View>
                        )}
                      </View>
                    );
                  })
              ) : (
                <View
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: COLORS.dangerBg,
                    borderWidth: 1,
                    borderColor: "#FECACA",
                  }}
                >
                  <Text style={{ fontSize: 13, color: COLORS.text, lineHeight: 19 }}>
                    You answered {userCorrect} out of {userTotal} items correctly ({userScore}%).
                    Review your wrong answers below to see which topics need more practice.
                  </Text>
                </View>
              )}
            </ScrollView>

            {!isMonitorOnly && onReviewAnswers && (
              <TouchableOpacity
                style={[styles.reviewBtn, { marginTop: 0, minHeight: 46 }]}
                onPress={() => {
                  setShowImprovementModal(false);
                  onReviewAnswers();
                }}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Ionicons name="document-text-outline" size={18} color={COLORS.primary} />
                <Text style={styles.reviewBtnText}>Review My Answers & Explanations</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  trackBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primaryBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 5,
  },
  trackDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.primary,
  },
  trackBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.text,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },

  /* User Score Card */
  userCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: "#1D4ED8",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  userCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  userCardLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.8)",
    letterSpacing: 0.8,
  },
  userCardScore: {
    fontSize: 34,
    fontWeight: "900",
    color: "#FFFFFF",
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    flexShrink: 0,
  },
  statusBadgePass: {
    backgroundColor: "#ECFDF5",
  },
  statusBadgeFail: {
    backgroundColor: "#FEF2F2",
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  statusTextPass: {
    color: COLORS.success,
  },
  statusTextFail: {
    color: COLORS.danger,
  },
  userCardDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    marginVertical: 14,
  },
  userStatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  userStatVal: {
    fontSize: 15,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  userStatLbl: {
    fontSize: 9,
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.75)",
    marginTop: 1,
  },

  /* Metrics Grid */
  metricsGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  metricCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricVal: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
  },
  metricLbl: {
    fontSize: 9,
    fontWeight: "700",
    color: COLORS.muted,
    marginTop: 2,
    textAlign: "center",
  },

  /* Leaderboard Section */
  leaderboardSection: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.primary,
  },
  loadingBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 30,
  },
  loadingText: {
    fontSize: 12,
    color: COLORS.muted,
  },
  rankListCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  rankText: {
    fontSize: 12,
    fontWeight: "800",
  },
  rankNameCol: {
    flex: 1,
  },
  rankName: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
  },
  rankMeta: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 1,
  },
  rankScoreCol: {
    alignItems: "flex-end",
  },
  rankScoreText: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.text,
  },
  rankPassIndicator: {
    fontSize: 10,
    fontWeight: "700",
    marginTop: 1,
  },
  rowDivider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  reviewBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 14,
    minHeight: 48,
  },
  reviewBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.primary,
  },
});
