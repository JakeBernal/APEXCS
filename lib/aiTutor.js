import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

const MEMORY_CACHE = new Map();
const STORAGE_PREFIX = "@apex_ai_explain_v5_";

/**
 * Maps a CSC question topic/chapter to its authoritative reference standard.
 */
function getTopicSourceReference(chapter = "") {
  const norm = (chapter || "").toLowerCase();
  if (norm.includes("analogy") || norm.includes("logic")) {
    return "CSC Analytical Ability & Deductive Reasoning Standards";
  }
  if (
    norm.includes("number") ||
    norm.includes("numerical") ||
    norm.includes("series") ||
    norm.includes("math")
  ) {
    return "CSC Numerical Reasoning & Quantitative Math Rules";
  }
  if (
    norm.includes("grammar") ||
    norm.includes("verbal") ||
    norm.includes("agreement") ||
    norm.includes("vocab") ||
    norm.includes("reading")
  ) {
    return "Standard English Grammar & CSC Verbal Ability Reference";
  }
  if (norm.includes("clerical") || norm.includes("filing") || norm.includes("alphabet")) {
    return "Civil Service Clerical Operations & Alphabetical Filing Rules";
  }
  if (
    norm.includes("constitution") ||
    norm.includes("general") ||
    norm.includes("republic") ||
    norm.includes("6713")
  ) {
    return "1987 Philippine Constitution, RA 6713 & CSC General Information Scope";
  }
  return "Verified APEX-CS Question Bank & CSC Exam Guidelines";
}

/**
 * Retrieves Gemini API key from environment variable (developer/system config only).
 * Never prompts the user.
 */
function getSystemGeminiApiKey() {
  return process.env.EXPO_PUBLIC_GEMINI_API_KEY || null;
}

function getSystemOpenRouterApiKey() {
  return process.env.EXPO_PUBLIC_OPENROUTER_API_KEY || null;
}

/**
 * Generates an intelligent, context-aware Civil Service pedagogical breakdown
 * when cloud AI is unreachable or unconfigured. Ensures zero downtime and zero
 * user-facing configuration hurdles.
 */
function generateContextualBreakdown({
  questionText,
  choices,
  userChoiceText,
  correctChoiceText,
  chapter,
  existingExplanation,
}) {
  const normChapter = (chapter || "").toLowerCase();

  // 1. Core Summary Takeaway (avoid duplicating existingExplanation word-for-word)
  const summary = `Key Takeaway: "${correctChoiceText}" is the correct answer for this ${
    chapter || "Civil Service"
  } item.`;

  // 2. Step-by-Step Logic
  let whyCorrect = "";
  if (existingExplanation && existingExplanation.trim() !== "") {
    whyCorrect = existingExplanation.trim();
  } else {
    whyCorrect = `"${correctChoiceText}" directly satisfies the rule for ${
      chapter || "this topic"
    }.`;
  }

  // 3. Common Trap / Misconception Analysis
  let userTrap = "";
  if (userChoiceText && userChoiceText !== correctChoiceText && userChoiceText !== "Skipped") {
    userTrap = `"${userChoiceText}" is a common distractor that looks plausible at first glance but misses the key rule.`;
  } else {
    userTrap = `Watch out for distractors with partial truths or extreme qualifiers ("always", "never").`;
  }

  // 4. CSC Pro-Tip / Test Strategy
  let examTip = 'Eliminate choices with absolute words like "always" or "never" unless stated by law.';
  if (normChapter.includes("analogy") || normChapter.includes("logic")) {
    examTip = "Build a short bridge sentence for the first pair, then test each choice with it.";
  } else if (
    normChapter.includes("number") ||
    normChapter.includes("numerical") ||
    normChapter.includes("series") ||
    normChapter.includes("math")
  ) {
    examTip = "Check differences between consecutive numbers first; if irregular, test alternating positions.";
  } else if (
    normChapter.includes("grammar") ||
    normChapter.includes("verbal") ||
    normChapter.includes("agreement")
  ) {
    examTip = 'Ignore filler phrases ("as well as", "together with") to match the main subject and verb.';
  } else if (
    normChapter.includes("clerical") ||
    normChapter.includes("filing") ||
    normChapter.includes("alphabet")
  ) {
    examTip = "CSC filing order: Surname first, Given name second, Middle name or initial last.";
  } else if (
    normChapter.includes("constitution") ||
    normChapter.includes("general") ||
    normChapter.includes("republic")
  ) {
    examTip = "Focus on RA 6713 ethics rules and constitutional accountability provisions.";
  }

  return {
    summary,
    whyCorrect,
    userTrap,
    examTip,
    source: getTopicSourceReference(chapter),
    sourceEngine: "APEX-CS Built-in CSC Reference Engine",
  };
}

/**
 * Parses Gemini response text into structured JSON.
 */
function parseGeminiJson(rawText, chapter = "", engineName = "Google Gemini AI") {
  if (!rawText) return null;

  try {
    let clean = rawText.trim();
    if (clean.startsWith("```")) {
      clean = clean.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/i, "");
    }
    const jsonMatch = clean.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      clean = jsonMatch[0];
    }
    const parsed = JSON.parse(clean);
    return {
      summary: parsed.summary || "",
      whyCorrect: parsed.whyCorrect || "",
      userTrap: parsed.userTrap || "",
      examTip: parsed.examTip || "",
      source: parsed.source || getTopicSourceReference(chapter),
      sourceEngine: engineName,
    };
  } catch {
    return {
      summary: "AI Tutor Breakdown",
      whyCorrect: rawText.trim(),
      userTrap: "",
      examTip: "Read each option carefully and eliminate obvious outliers.",
      source: getTopicSourceReference(chapter),
      sourceEngine: engineName,
    };
  }
}

/**
 * Calls Google Gemini REST API directly using 1.5-flash.
 */
async function callGeminiDirectly({
  apiKey,
  questionText,
  choices,
  userChoiceText,
  correctChoiceText,
  chapter,
  existingExplanation,
}) {
  const choicesFormatted = choices
    .map((c, i) => {
      const text = typeof c === "string" ? c : c?.choice_text || "";
      return `${String.fromCharCode(65 + i)}) ${text}`;
    })
    .join("\n");

  const prompt = `You are a friendly, encouraging, and expert Philippine Civil Service Examination (CSC) tutor.
Analyze the following exam question and explain it so the examinee thoroughly understands the concept for their upcoming Civil Service Exam.

Topic/Chapter: ${chapter || "General"}
Question: ${questionText}

Choices:
${choicesFormatted}

Correct Answer: ${correctChoiceText || "Not specified"}
User Selected: ${userChoiceText || "Skipped / Reviewing concept"}
${existingExplanation ? `Existing Notes: ${existingExplanation}` : ""}

Return a strictly valid JSON object with EXACTLY these five keys (no text outside JSON). Keep every field concise and scannable (1-2 short sentences, max 30 words each):
{
  "summary": "1 concise sentence stating the core takeaway.",
  "whyCorrect": "Brief, direct logic showing why the correct answer is right.",
  "userTrap": "1-2 short sentences on why the wrong choice or main distractor is a trap.",
  "examTip": "1 short, memorable rule, formula, or CSC shortcut.",
  "source": "Authoritative Philippine law, article, grammar/math rule, or CSC standard (no fake URLs)."
}`;

  const isVertexExpressKey = String(apiKey || "").startsWith("AQ.");
  const endpoints = isVertexExpressKey
    ? [
        `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      ]
    : [
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      ];

  let lastError = null;

  for (const url of endpoints) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 800,
          responseMimeType: "application/json",
        },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return parseGeminiJson(rawText, chapter);
    }

    const errorData = await res.json().catch(() => ({}));
    lastError = new Error(errorData?.error?.message || `API error ${res.status}`);
  }

  throw lastError || new Error("Gemini request failed");
}

/**
 * Calls OpenRouter API using free-tier models.
 */
async function callOpenRouterDirectly({
  apiKey,
  questionText,
  choices,
  userChoiceText,
  correctChoiceText,
  chapter,
  existingExplanation,
}) {
  const choicesFormatted = choices
    .map((c, i) => {
      const text = typeof c === "string" ? c : c?.choice_text || "";
      return `${String.fromCharCode(65 + i)}) ${text}`;
    })
    .join("\n");

  const prompt = `You are a friendly, expert Philippine Civil Service Examination (CSC) tutor.
Analyze the following exam question and explain it so the examinee thoroughly understands the concept.

Topic/Chapter: ${chapter || "General"}
Question: ${questionText}

Choices:
${choicesFormatted}

Correct Answer: ${correctChoiceText || "Not specified"}
User Selected: ${userChoiceText || "Skipped / Reviewing concept"}
${existingExplanation ? `Existing Notes: ${existingExplanation}` : ""}

Return ONLY a valid JSON object with EXACTLY these five keys (no markdown or extra text). Keep every field concise and scannable (1-2 short sentences, max 30 words each):
{
  "summary": "1 concise sentence stating the core takeaway.",
  "whyCorrect": "Brief, direct logic showing why the correct answer is right.",
  "userTrap": "1-2 short sentences on why the wrong choice or main distractor is a trap.",
  "examTip": "1 short, memorable rule, formula, or CSC shortcut.",
  "source": "Authoritative Philippine law, article, grammar/math rule, or CSC standard (no fake URLs)."
}`;

  const freeModels = [
    "openrouter/free",
    "meta-llama/llama-3.3-70b-instruct:free",
    "google/gemini-2.0-flash-exp:free",
    "mistralai/mistral-small-3.1-24b-instruct:free",
  ];

  let lastError = null;
  for (const model of freeModels) {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://apexcs.app",
        "X-Title": "APEX-CS Reviewer",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 700,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const rawText = data?.choices?.[0]?.message?.content;
      const usedModel = data?.model || model;
      if (rawText) {
        return parseGeminiJson(rawText, chapter, `OpenRouter AI • ${usedModel}`);
      }
    }

    const errData = await res.json().catch(() => ({}));
    lastError = new Error(errData?.error?.message || `OpenRouter error ${res.status}`);
  }

  throw lastError || new Error("OpenRouter request failed");
}

/**
 * Fetches an AI explanation for an exam question.
 *
 * Fully automated:
 * 1. Checks Memory and AsyncStorage Cache (0ms, 0 tokens)
 * 2. Attempts Supabase Edge Function (`explain-question`)
 * 3. Falls back to direct Gemini API call if backend key exists
 * 4. Falls back to built-in pedagogical engine (zero user configuration)
 */
export async function getAiExplanation({
  questionId,
  questionText,
  choices = [],
  selectedChoiceId,
  selectedChoiceIndex,
  correctChoiceId,
  correctChoiceIndex,
  chapter = "",
  existingExplanation = "",
  userChoiceText: explicitUserChoiceText,
  correctChoiceText: explicitCorrectChoiceText,
}) {
  // Resolve user choice text
  let userChoiceText = explicitUserChoiceText || "";
  if (!userChoiceText && typeof selectedChoiceIndex === "number" && choices[selectedChoiceIndex]) {
    const ch = choices[selectedChoiceIndex];
    userChoiceText = typeof ch === "string" ? ch : ch?.choice_text || "";
  } else if (!userChoiceText && selectedChoiceId && Array.isArray(choices)) {
    const ch = choices.find((c) => c.id === selectedChoiceId);
    userChoiceText = ch?.choice_text || "";
  }

  // Resolve correct choice text
  let correctChoiceText = explicitCorrectChoiceText || "";
  if (!correctChoiceText && typeof correctChoiceIndex === "number" && choices[correctChoiceIndex]) {
    const ch = choices[correctChoiceIndex];
    correctChoiceText = typeof ch === "string" ? ch : ch?.choice_text || "";
  } else if (!correctChoiceText && correctChoiceId && Array.isArray(choices)) {
    const ch = choices.find((c) => c.id === correctChoiceId);
    correctChoiceText = ch?.choice_text || "";
  }

  const cacheKey = `${STORAGE_PREFIX}${questionId || questionText?.slice(0, 30) || "q"}_${
    userChoiceText?.slice(0, 20) || "none"
  }`;

  // 1. Check memory cache
  if (MEMORY_CACHE.has(cacheKey)) {
    return MEMORY_CACHE.get(cacheKey);
  }

  // 2. Check AsyncStorage
  try {
    const cached = await AsyncStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      MEMORY_CACHE.set(cacheKey, parsed);
      return parsed;
    }
  } catch {}

  let result = null;

  // 3. Try Supabase Edge Function
  try {
    const { data, error } = await supabase.functions.invoke("explain-question", {
      body: {
        questionId,
        questionText,
        choices,
        userChoiceText,
        correctChoiceText,
        chapter,
        existingExplanation,
      },
    });

    if (!error && data && data.whyCorrect) {
      result = {
        ...data,
        source: data.source || getTopicSourceReference(chapter),
        sourceEngine: data.sourceEngine || "Google Gemini AI",
      };
    }
  } catch {
    // Edge function not deployed or unreachable
  }

  // 4. Try Direct OpenRouter or Gemini Call (if system key configured)
  if (!result) {
    const openRouterKey = getSystemOpenRouterApiKey();
    if (openRouterKey) {
      try {
        result = await callOpenRouterDirectly({
          apiKey: openRouterKey,
          questionText,
          choices,
          userChoiceText,
          correctChoiceText,
          chapter,
          existingExplanation,
        });
      } catch {
        // Fall through to Gemini / offline engine
      }
    }
  }

  if (!result) {
    const systemApiKey = getSystemGeminiApiKey();
    if (systemApiKey) {
      try {
        result = await callGeminiDirectly({
          apiKey: systemApiKey,
          questionText,
          choices,
          userChoiceText,
          correctChoiceText,
          chapter,
          existingExplanation,
        });
      } catch {
        // Fall through to offline educational engine
      }
    }
  }

  // 5. Intelligent Fallback (Zero user setup required)
  if (!result) {
    result = generateContextualBreakdown({
      questionText,
      choices,
      userChoiceText,
      correctChoiceText,
      chapter,
      existingExplanation,
    });
  }

  // Cache result
  MEMORY_CACHE.set(cacheKey, result);
  try {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(result));
  } catch {}

  return result;
}
