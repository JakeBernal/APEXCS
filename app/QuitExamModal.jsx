import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export default function QuitExamModal({
  visible,
  onContinue,
  onCancel,
  onQuit,
  mode = "timed",
}) {
  const handleContinue = onContinue || onCancel;
  if (!visible) return null;

  const isFlashcards = mode === "flashcards" || mode === "flashcard";
  const isReview = mode === "review";

  const titleText = isFlashcards
    ? "Quit Flashcards?"
    : isReview
    ? "Quit Review Mode?"
    : "Quit Exam?";

  const subtitleText = isFlashcards
    ? "Are you sure you want to exit? Your current flashcard progress will be discarded."
    : isReview
    ? "Are you sure you want to exit? Your current review progress will be discarded."
    : "Are you sure you want to exit? Your answers will be discarded and this session will not affect your exam readiness or statistics.";

  const continueLabel = isFlashcards
    ? "Continue Flashcards"
    : isReview
    ? "Continue Review"
    : "Continue Exam";

  const quitLabel = isFlashcards
    ? "Quit Flashcards"
    : isReview
    ? "Quit Review"
    : "Quit Exam";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleContinue}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Image
            source={require("../assets/Quitting exam.png")}
            style={styles.illustration}
            resizeMode="contain"
          />

          <Text style={styles.title}>{titleText}</Text>
          <Text style={styles.subtitle}>{subtitleText}</Text>

          <View style={styles.btnColumn}>
            <TouchableOpacity
              style={styles.continueBtn}
              onPress={handleContinue}
              activeOpacity={0.8}
            >
              <Text style={styles.continueText}>{continueLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quitBtn}
              onPress={onQuit}
              activeOpacity={0.8}
            >
              <Ionicons name="exit-outline" size={18} color="#DC2626" />
              <Text style={styles.quitText}>{quitLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(20, 20, 58, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 26,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  illustration: {
    width: 180,
    height: 180,
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: "#14143A",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: "#7D8FB3",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 22,
    paddingHorizontal: 6,
  },
  btnColumn: {
    width: "100%",
    gap: 10,
  },
  continueBtn: {
    width: "100%",
    height: 48,
    borderRadius: 14,
    backgroundColor: "#386BF6",
    justifyContent: "center",
    alignItems: "center",
  },
  continueText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },
  quitBtn: {
    width: "100%",
    height: 48,
    borderRadius: 14,
    backgroundColor: "#FEF2F2",
    borderWidth: 1.5,
    borderColor: "#FECACA",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  quitText: {
    color: "#DC2626",
    fontWeight: "700",
    fontSize: 14,
  },
});
