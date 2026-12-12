/**
 * Light, dark or follow the device. The choice is kept on this device (localStorage), and this
 * script runs before the page paints so there's no flash of the wrong theme.
 */
export const THEME_KEY = "sos-theme";
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var m=matchMedia("(prefers-color-scheme: dark)");var a=function(){var d=t==="dark"||(t!=="light"&&m.matches);document.documentElement.classList.toggle("dark",d);};a();m.addEventListener("change",function(){t=localStorage.getItem("${THEME_KEY}");a();});}catch(e){}})();`;

/** Apply a choice now and remember it. */
export function applyTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Private mode: still switch for this visit.
  }
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function storedTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}
