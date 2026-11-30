import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  BackHandler,
} from "react-native";
import { buildQuestionSet } from "../lib/examData";
import { saveAttempt } from "../lib/attempts";
import ExamQuestionScreen from "./ExamQuestionScreen";
import ExamResultScreen from "./ExamResultScreen";
import QuitExamModal from "./QuitExamModal";
import SubmitExamModal from "./SubmitExamModal";
import { stopSpeaking } from "../lib/speechHelper";

// 2026 CSE Standard Exam Durations (in seconds)
// Professional: 3 hours = 10,800s
// Sub-Professional: 2 hours = 7,200s
// Category Practice (Max 50 items): 1 hour = 3,600s
// Sub-Category / Chapter Practice (Max 30 items): 40 minutes = 2,400s
const TIMED_DURATION = {
  professional: 3 * 60 * 60,
  sub: 2 * 60 * 60,
  category: 60 * 60,
  chapter: 40 * 60,
};

const CHOICE_DEPENDENT_PATTERNS = [
  /\bwhich of the following\b/i,
  /\bwhich sentence\b/i,
  /\bwhich statement\b/i,
  /\bwhich word is (misspelled|correctly spelled|spelled correctly|spelled incorrectly)\b/i,
  /\ball of the following except\b/i,
  /\bidentify the sentence\b/i,
  /\bchoose the sentence\b/i,
  /\bselect the sentence\b/i,
  /\bwhich one of the\b/i,
  /\bchoose the correctly spelled\b/i,
];

function rewriteFlashcardPrompt(text = "") {
  let updated = String(text || "").trim();
  updated = updated.replace(/^choose the synonym\s+(for|of)\b/i, "Give a synonym $1");
  updated = updated.replace(/^choose the antonym\s+(for|of)\b/i, "Give an antonym $1");
  updated = updated.replace(/^choose the meaning\s+of\b/i, "What is the meaning of");
  updated = updated.replace(/^choose the (correct|best)\s+word\s+to\s+complete\b/i, "Complete");
  return updated;
}

function prepareFlashcardQuestions(rawQuestions = [], targetLimit = null) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) return [];

  const recallable = rawQuestions.filter(
    (q) => !CHOICE_DEPENDENT_PATTERNS.some((rx) => rx.test(q?.question || ""))
  );

  const pool = recallable.length > 0 ? recallable : rawQuestions;
  const rewritten = pool.map((q) => ({
    ...q,
    question: rewriteFlashcardPrompt(q.question),
  }));

  return targetLimit && rewritten.length > targetLimit
    ? rewritten.slice(0, targetLimit)
    : rewritten;
}

export default function ExamSession({
  subject,
  chapter = null,
  level,
  mode,
  questionLimit = null,
  onExit,
}) {
  // subject: { title, ... } | string | null
  // chapter: { title, ... } | string | null
  const subjectTitle =
    subject && typeof subject === "object" ? subject.title : subject || null;
  const chapterTitle =
    chapter && typeof chapter === "object" ? chapter.title : chapter || null;

  const [questions, setQuestions] = useState([]);
  const [loadingQuestions, setLoadingQuestions] = useState(true);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const isFlashcards = mode === "flashcard" || mode === "flashcards";

    buildQuestionSet(subjectTitle, level, chapterTitle, {
      limit: isFlashcards
        ? Math.max((questionLimit || 20) * 3, 60)
        : questionLimit,
    })
      .then((data) => {
        if (cancelled) return;
        const finalQuestions = isFlashcards
          ? prepareFlashcardQuestions(data, questionLimit)
          : data;
        setQuestions(finalQuestions);
        setLoadingQuestions(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load questions:", err);
        setLoadError(
          "Couldn't load questions. Please check your connection and try again."
        );
        setLoadingQuestions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subjectTitle, chapterTitle, level, questionLimit, mode]);

  const [screen, setScreen] = useState("question"); // "question" | "result"
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { [questionId]: choiceIndex }

  // Determine timer duration based on scope & selected question count:
  // - Sub-category (chapter): 10 items (15m), 15 items (20m), 25 items (35m), default 40m
  // - Category (major subject): 20 items (25m), 30 items (40m), 40 items (50m), default 1h
  // - Full mock exam: 3 hours (Professional) or 2 hours (Sub-Professional)
  const getScaledDuration = () => {
    if (chapterTitle) {
      if (questionLimit === 10) return 15 * 60;
      if (questionLimit === 15) return 20 * 60;
      if (questionLimit === 25) return 35 * 60;
      if (questionLimit) return Math.max(10, Math.round(questionLimit * 1.4)) * 60;
      return TIMED_DURATION.chapter;
    }
    if (subjectTitle) {
      if (questionLimit === 20) return 25 * 60;
      if (questionLimit === 30) return 40 * 60;
      if (questionLimit === 40) return 50 * 60;
      if (questionLimit) return Math.max(15, Math.round(questionLimit * 1.3)) * 60;
      return TIMED_DURATION.category;
    }
    return TIMED_DURATION[level] ?? TIMED_DURATION.professional;
  };

  const initialDuration = getScaledDuration();

  const [timeLeft, setTimeLeft] = useState(initialDuration);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showQuitModal, setShowQuitModal] = useState(false);
  const [timeUp, setTimeUp] = useState(false);

  // Composed labels for header
  const subjectLabel =
    chapterTitle && subjectTitle
      ? `${subjectTitle} › ${chapterTitle}`
      : subjectTitle || "Full Examination";

  const levelLabel =
    level === "professional" ? "Professional" : "Sub-Professional";

  const resetSession = () => {
    stopSpeaking();
    setScreen("question");
    setCurrentIndex(0);
    setAnswers({});
    setTimeLeft(initialDuration);
    setTimeUp(false);
    setShowQuitModal(false);
    setShowSubmitModal(false);
  };

  const finalizeExam = (answersOverride = answers) => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;

    const bySubject = {};

    questions.forEach((q) => {
      const sTitle = q.subjectTitle || "General Information";
      const cTitle = q.chapter || "General";

      if (!bySubject[sTitle]) {
        bySubject[sTitle] = {
          title: sTitle,
          correct: 0,
          wrong: 0,
          total: 0,
          chaptersMap: {},
        };
      }

      if (!bySubject[sTitle].chaptersMap[cTitle]) {
        bySubject[sTitle].chaptersMap[cTitle] = {
          title: cTitle,
          correct: 0,
          wrong: 0,
          total: 0,
        };
      }

      bySubject[sTitle].total += 1;
      bySubject[sTitle].chaptersMap[cTitle].total += 1;

      const given = answersOverride[q.id];

      // No answer
      if (given === undefined) {
        skipped += 1;
        return;
      }

      // FLASHCARDS
      if (mode === "flashcards" || mode === "flashcard") {
        if (given === "correct") {
          correct += 1;
          bySubject[sTitle].correct += 1;
          bySubject[sTitle].chaptersMap[cTitle].correct += 1;
        } else if (given === "wrong") {
          wrong += 1;
          bySubject[sTitle].wrong += 1;
          bySubject[sTitle].chaptersMap[cTitle].wrong += 1;
        }
        return;
      }

      // MULTIPLE CHOICE / EXAM
      if (given === q.correctIndex) {
        correct += 1;
        bySubject[sTitle].correct += 1;
        bySubject[sTitle].chaptersMap[cTitle].correct += 1;
      } else {
        wrong += 1;
        bySubject[sTitle].wrong += 1;
        bySubject[sTitle].chaptersMap[cTitle].wrong += 1;
      }
    });

    const subjectBreakdown = Object.values(bySubject).map((s) => ({
      title: s.title,
      correct: s.correct,
      wrong: s.wrong,
      total: s.total,
      chapters: Object.values(s.chaptersMap),
    }));

    setShowSubmitModal(false);
    setScreen("result");

    return {
      mode,
      correct,
      wrong,
      skipped,
      total: questions.length,
      timeLeft,
      hasTimer: mode === "timed",
      subjectBreakdown,
      examTitle: subjectLabel,
      levelLabel,
    };
  };

  const [results, setResults] = useState(null);

  const handleSubmit = async () => {
    stopSpeaking();
    const r = finalizeExam();
    setResults(r);

    // Flashcards aren't graded, so nothing to save
    if (mode === "flashcards" || mode === "flashcard") return;

    const durationSeconds =
      mode === "timed" ? initialDuration - timeLeft : null;

    try {
      await saveAttempt({
        subjectTitle,
        chapterTitle,
        level,
        mode,
        results: r,
        answers,
        questions,
        durationSeconds,
      });
    } catch (err) {
      console.error("Could not save exam attempt:", err);
    }
  };

  const handleTimeUp = () => {
    stopSpeaking();
    setTimeUp(true);
  };

  const handleSeeResultsAfterTimeUp = () => {
    handleSubmit();
  };

  const handleBackFromQuestion = () => {
    setShowQuitModal(true);
  };

  useEffect(() => {
    if (screen !== "question") return;
    const onHardwareBack = () => {
      setShowQuitModal(true);
      return true;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onHardwareBack);
    return () => sub.remove();
  }, [screen]);

  const handleQuitConfirm = () => {
    stopSpeaking();
    setShowQuitModal(false);
    onExit();
  };

  if (loadingQuestions) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#386BF6" />
        <Text style={styles.loadingText}>
          {chapterTitle
            ? `Loading ${chapterTitle} questions...`
            : subjectTitle
            ? `Loading ${subjectTitle} questions...`
            : `Loading ${levelLabel} examination...`}
        </Text>
      </View>
    );
  }

  if (loadError || questions.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorTitle}>
          {loadError ? "Connection Error" : "No Questions Available"}
        </Text>
        <Text style={styles.errorSubtitle}>
          {loadError ||
            `No questions found for ${chapterTitle || subjectTitle || levelLabel}. Check back soon as more questions are added.`}
        </Text>
        <TouchableOpacity style={styles.exitBtn} onPress={onExit}>
          <Text style={styles.exitBtnText}>Return to Reviewer</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const normalizedMode =
    mode === "flashcard" || mode === "flashcards" ? "flashcards" : mode;

  return (
    <View style={{ flex: 1 }}>
      {screen === "question" && (
        <ExamQuestionScreen
          mode={normalizedMode}
          subjectLabel={subjectLabel}
          levelLabel={levelLabel}
          questions={questions}
          currentIndex={currentIndex}
          setCurrentIndex={setCurrentIndex}
          answers={answers}
          setAnswers={setAnswers}
          timeLeft={timeLeft}
          setTimeLeft={setTimeLeft}
          onBack={handleBackFromQuestion}
          onRequestSubmit={() => setShowSubmitModal(true)}
          onTimeUp={handleTimeUp}
        />
      )}

      {screen === "result" && results && (
        <ExamResultScreen
          results={results}
          examTitle={subjectLabel}
          levelLabel={levelLabel}
          onRetake={resetSession}
          onHome={() => {
            stopSpeaking();
            onExit();
          }}
        />
      )}

      <QuitExamModal
        visible={showQuitModal}
        mode={normalizedMode}
        onContinue={() => setShowQuitModal(false)}
        onCancel={() => setShowQuitModal(false)}
        onQuit={handleQuitConfirm}
      />

      <SubmitExamModal
        visible={showSubmitModal}
        totalQuestions={questions.length}
        answeredCount={Object.keys(answers).length}
        onCancel={() => setShowSubmitModal(false)}
        onSubmit={handleSubmit}
      />

      {timeUp && (
        <View style={styles.timeUpOverlay}>
          <View style={styles.timeUpCard}>
            <Text style={styles.timeUpTitle}>Time is Up!</Text>
            <Text style={styles.timeUpSubtitle}>
              Your exam time has expired. Let&apos;s see how you did.
            </Text>
            <TouchableOpacity
              style={styles.timeUpBtn}
              onPress={handleSeeResultsAfterTimeUp}
            >
              <Text style={styles.timeUpBtnText}>See Results</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    backgroundColor: "#F7F9FC",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: {
    marginTop: 16,
    color: "#7D8FB3",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#14143A",
    marginBottom: 8,
    textAlign: "center",
  },
  errorSubtitle: {
    fontSize: 14,
    color: "#7D8FB3",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  exitBtn: {
    backgroundColor: "#386BF6",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  exitBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
  timeUpOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  timeUpCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    padding: 28,
    alignItems: "center",
    width: "100%",
    maxWidth: 340,
    elevation: 8,
  },
  timeUpTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#14143A",
    marginBottom: 8,
  },
  timeUpSubtitle: {
    fontSize: 14,
    color: "#7D8FB3",
    textAlign: "center",
    marginBottom: 24,
  },
  timeUpBtn: {
    backgroundColor: "#386BF6",
    width: "100%",
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: "center",
  },
  timeUpBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
});