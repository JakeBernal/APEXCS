import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SOUND_ASSET = require("../assets/sounds/correct.wav");
const TAP_SOUND_ASSET = require("uisfx/sounds/soft/select.mp3");
const WRONG_SOUND_ASSET = require("uisfx/sounds/soft/error.mp3");
const SOUND_ENABLED_KEY = "@apex_sound_effects_enabled";

let audioPlayerInstance = null;
let isPreloading = false;
let tapPlayerInstance = null;
let isPreloadingTap = false;
let wrongPlayerInstance = null;
let isPreloadingWrong = false;
let soundEnabled = true;

async function hydrateSoundPreference() {
  try {
    const raw = await AsyncStorage.getItem(SOUND_ENABLED_KEY);
    if (raw !== null) {
      soundEnabled = raw === "true";
    }
  } catch {}
}

hydrateSoundPreference();

/**
 * Returns whether UI & exam sound effects are currently enabled.
 */
export async function getSoundEnabled() {
  await hydrateSoundPreference();
  return soundEnabled;
}

/**
 * Enables or disables UI & exam sound effects and persists the preference.
 */
export async function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  try {
    await AsyncStorage.setItem(SOUND_ENABLED_KEY, String(soundEnabled));
  } catch {}
  return soundEnabled;
}

let audioModeConfigured = false;

async function ensureAudioMode() {
  if (audioModeConfigured) return;
  audioModeConfigured = true;
  try {
    const expoAudio = require("expo-audio");
    if (typeof expoAudio?.setAudioModeAsync === "function") {
      await expoAudio.setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: "mixWithOthers",
      });
    }
  } catch {}
}

function createPreloadedPlayer(asset) {
  const expoAudio = require("expo-audio");
  if (!expoAudio) return null;

  ensureAudioMode().catch(() => {});

  if (typeof expoAudio.preload === "function") {
    try {
      expoAudio.preload(asset);
    } catch {}
  }

  if (typeof expoAudio.createAudioPlayer === "function") {
    return expoAudio.createAudioPlayer(asset);
  }
  return null;
}

/**
 * Preloads the celebration SFX ahead of time so it plays instantly with zero delay.
 */
export async function preloadCorrectSound() {
  if (audioPlayerInstance || isPreloading) return;
  isPreloading = true;

  try {
    audioPlayerInstance = createPreloadedPlayer(SOUND_ASSET);
  } catch {
    // Graceful no-op if native module is not linked
  } finally {
    isPreloading = false;
  }
}

/**
 * Preloads the subtle UI tap SFX ahead of time for instant feedback.
 */
export async function preloadTapSound() {
  if (tapPlayerInstance || isPreloadingTap) return;
  isPreloadingTap = true;

  try {
    tapPlayerInstance = createPreloadedPlayer(TAP_SOUND_ASSET);
    if (tapPlayerInstance && "volume" in tapPlayerInstance) {
      tapPlayerInstance.volume = 0.85;
    }
  } catch {
    // Graceful no-op if native module is not linked
  } finally {
    isPreloadingTap = false;
  }
}

/**
 * Preloads the subtle wrong-answer SFX ahead of time.
 */
export async function preloadWrongSound() {
  if (wrongPlayerInstance || isPreloadingWrong) return;
  isPreloadingWrong = true;

  try {
    wrongPlayerInstance = createPreloadedPlayer(WRONG_SOUND_ASSET);
    if (wrongPlayerInstance && "volume" in wrongPlayerInstance) {
      wrongPlayerInstance.volume = 0.50;
    }
  } catch {
    // Graceful no-op if native module is not linked
  } finally {
    isPreloadingWrong = false;
  }
}

// Preload immediately in background
preloadCorrectSound().catch(() => {});
preloadTapSound().catch(() => {});
preloadWrongSound().catch(() => {});

function playWebAudio(asset, volume = 1.0) {
  if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.Audio === "function") {
    try {
      const audio = new window.Audio(asset);
      audio.volume = volume;
      audio.play().catch(() => {});
      return true;
    } catch {}
  }
  return false;
}

function playPlayerInstance(player) {
  if (player && typeof player.play === "function") {
    try {
      if (typeof player.seekTo === "function") {
        Promise.resolve(player.seekTo(0))
          .then(() => {
            player.play();
          })
          .catch(() => {
            try {
              player.play();
            } catch {}
          });
      } else {
        player.play();
      }
      return true;
    } catch {}
  }
  return false;
}

/**
 * Plays a soft UI tap SFX with optional light haptic feedback.
 */
export function playTapSound({ withHaptic = true } = {}) {
  if (withHaptic) {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch {}
  }

  if (!soundEnabled) return;
  if (playWebAudio(TAP_SOUND_ASSET, 0.50)) return;
  if (playPlayerInstance(tapPlayerInstance)) return;

  preloadTapSound()
    .then(() => {
      playPlayerInstance(tapPlayerInstance);
    })
    .catch(() => {});
}

/**
 * Plays a subtle wrong-answer SFX with warning haptic feedback.
 */
export function playWrongSound({ withHaptic = true } = {}) {
  if (withHaptic) {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } catch {}
  }

  if (!soundEnabled) return;
  if (playWebAudio(WRONG_SOUND_ASSET, 0.70)) return;
  if (playPlayerInstance(wrongPlayerInstance)) return;

  preloadWrongSound()
    .then(() => {
      playPlayerInstance(wrongPlayerInstance);
    })
    .catch(() => {});
}

/**
 * Plays the correct answer celebration SFX with zero perceptible latency.
 * Synchronously triggers the preloaded audio buffer and non-blocking haptic feedback.
 */
export function playCorrectSound() {
  // 1. Instant tactile feedback (non-blocking, zero await)
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {}

  if (!soundEnabled) return;

  // 2. Web browser HTML5 Audio (instant)
  if (playWebAudio(SOUND_ASSET, 1.0)) return;

  // 3. Preloaded native player playback (instant trigger)
  if (playPlayerInstance(audioPlayerInstance)) return;

  // 4. Fallback if not yet initialized
  preloadCorrectSound()
    .then(() => {
      playPlayerInstance(audioPlayerInstance);
    })
    .catch(() => {});
}

/**
 * Clean up sound resources when screen unmounts.
 */
export function unloadCorrectSound() {
  try {
    if (audioPlayerInstance && typeof audioPlayerInstance.pause === "function") {
      audioPlayerInstance.pause();
    }
    if (tapPlayerInstance && typeof tapPlayerInstance.pause === "function") {
      tapPlayerInstance.pause();
    }
    if (wrongPlayerInstance && typeof wrongPlayerInstance.pause === "function") {
      wrongPlayerInstance.pause();
    }
  } catch {}
}
