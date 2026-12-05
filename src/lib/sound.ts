export type SoundChoice = "1" | "2";

const ENABLED_KEY = "ordinadeck_sound_enabled";
const CHOICE_KEY = "ordinadeck_sound_choice";

export const SOUND_OPTIONS: { id: SoundChoice; label: string; src: string }[] = [
  { id: "1", label: "Tone 1 (Chime)", src: "/sounds/notification-1.mp3" },
  { id: "2", label: "Tone 2 (Pop)", src: "/sounds/notification-2.mp3" },
];

export function isSoundEnabled(): boolean {
  try {
    const v = localStorage.getItem(ENABLED_KEY);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

export function getSoundChoice(): SoundChoice {
  try {
    const v = localStorage.getItem(CHOICE_KEY);
    return v === "2" ? "2" : "1";
  } catch {
    return "1";
  }
}

export function setSoundChoice(choice: SoundChoice): void {
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    // ignore storage errors
  }
}

export function playNotificationSound(overrideChoice?: SoundChoice, force = false): void {
  if (!force && !isSoundEnabled()) return;
  if (typeof Audio === "undefined") return;
  const choice = overrideChoice ?? getSoundChoice();
  const opt = SOUND_OPTIONS.find((s) => s.id === choice) ?? SOUND_OPTIONS[0];
  try {
    const audio = new Audio(opt.src);
    audio.volume = 0.85;
    void audio.play().catch(() => {
      // Browser may block audio before first user interaction
    });
  } catch {
    // ignore audio errors
  }
}
