const THEME_KEY = "subtrack:theme"; // must match the inline script in index.html
const THEMES = ["dark", "light"];
const DEFAULT_THEME = "dark";

function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.includes(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME; // storage blocked: fall back silently
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

// The switch is named "Light mode" (in index.html), so "checked" means light.
// The name stays the same and only the state changes. CSS moves the thumb.
function updateButton(button, theme) {
  const other = theme === "dark" ? "light" : "dark";
  button.setAttribute("aria-checked", String(theme === "light"));
  button.title = `Switch to ${other} theme`;
}

export function initThemeToggle(button) {
  let theme = getSavedTheme();
  applyTheme(theme);
  updateButton(button, theme);

  button.addEventListener("click", () => {
    theme = theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    updateButton(button, theme);

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The theme still switches for this visit, it just will not be remembered.
    }
  });
}