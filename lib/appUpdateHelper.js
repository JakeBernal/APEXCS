import Constants from "expo-constants";
import { supabase } from "./supabase";

/**
 * Returns the installed app version string (e.g. "1.0.0").
 */
export function getInstalledAppVersion() {
  return (
    Constants.expoConfig?.version ||
    Constants.manifest2?.extra?.expoClient?.version ||
    "1.0.0"
  );
}

/**
 * Compares two semver strings (e.g. "1.0.2" vs "1.0.0").
 * Returns > 0 if a > b, 0 if equal, < 0 if a < b.
 */
export function compareVersions(a = "0.0.0", b = "0.0.0") {
  const pa = String(a).replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);

  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

/**
 * Checks Supabase `app_config` for a newer APK release.
 * Fails silently when offline or if `app_config` is not yet configured.
 */
export async function checkForAppUpdate() {
  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout")), 4000)
    );
    const queryPromise = supabase
      .from("app_config")
      .select("latest_version, download_url, release_notes, force_update")
      .limit(1)
      .maybeSingle();

    const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
    if (error || !data?.latest_version || !data?.download_url) {
      return { hasUpdate: false };
    }

    const currentVersion = getInstalledAppVersion();
    const isNewer = compareVersions(data.latest_version, currentVersion) > 0;

    if (!isNewer) {
      return { hasUpdate: false, currentVersion };
    }

    return {
      hasUpdate: true,
      currentVersion,
      latestVersion: data.latest_version,
      downloadUrl: data.download_url,
      releaseNotes:
        data.release_notes ||
        "A newer version of APEX-CS is available with bug fixes and improvements.",
      forceUpdate: Boolean(data.force_update),
    };
  } catch {
    return { hasUpdate: false };
  }
}
