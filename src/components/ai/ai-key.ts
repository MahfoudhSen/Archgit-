/** The visitor's own AI key and model choice, kept only in this browser. */

const KEY_STORAGE = "archgit:ai-key";
const OLD_KEY_STORAGE = "archgit:openai-key";
const CHOICE_STORAGE = "archgit:ai-model";

export const CLAUDE_KEY = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
export const OPENAI_KEY = /^sk-[A-Za-z0-9_-]{20,300}$/;
export const CLAUDE_KEYS_URL = "https://console.anthropic.com/settings/keys";
export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
export const BAD_KEY = "That doesn't look like a Claude key (sk-ant-...) or an OpenAI key (sk-...).";

export type Choice = "fast" | "accurate";

export const isUsableKey = (key: string) => CLAUDE_KEY.test(key.trim()) || OPENAI_KEY.test(key.trim());

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSavedKey(): string {
  try {
    const s = storage();
    return s?.getItem(KEY_STORAGE) ?? s?.getItem(OLD_KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function writeSavedKey(value: string | null) {
  try {
    const s = storage();
    s?.removeItem(OLD_KEY_STORAGE);
    if (value) s?.setItem(KEY_STORAGE, value);
    else s?.removeItem(KEY_STORAGE);
  } catch {
    // Private windows can block storage; the key still works for now.
  }
}

export function readSavedChoice(): Choice {
  try {
    return storage()?.getItem(CHOICE_STORAGE) === "accurate" ? "accurate" : "fast";
  } catch {
    return "fast";
  }
}

export function writeSavedChoice(choice: Choice) {
  try {
    storage()?.setItem(CHOICE_STORAGE, choice);
  } catch {
    // Not important enough to report.
  }
}
