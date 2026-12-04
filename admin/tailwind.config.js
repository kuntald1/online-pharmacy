// The stock-only build (new server) gets a warm cream / sage / coral palette.
// Everything else keeps the original teal palette.
const STOCK = process.env.VITE_STOCK_ONLY === "true";

const palette = STOCK
  ? {
      teal: { DEFAULT: "#2F6B52", dark: "#25563F", light: "#E3ECDF" },
      blue: { DEFAULT: "#E2704F", dark: "#C95B3B", light: "#FBE4D8" },
      ink: { DEFAULT: "#2B2622", soft: "#5E554D" },
      bg: "#F7EEE2",
      border: "#E6D9C6",
      amber: { DEFAULT: "#D9962F", light: "#FBEBD0" },
      red: { DEFAULT: "#D6483F", light: "#FBE4DF" },
      sidebar: "#C9D6C5",
    }
  : {
      teal: { DEFAULT: "#02A694", dark: "#028A7B", light: "#E4F5F2" },
      blue: { DEFAULT: "#1FAFE8", dark: "#1690C2", light: "#E7F6FD" },
      ink: { DEFAULT: "#14201F", soft: "#5B6B69" },
      bg: "#F5F8F7",
      border: "#E1E8E7",
      amber: { DEFAULT: "#E8A33D", light: "#FCF1DE" },
      red: { DEFAULT: "#D6483F", light: "#FBE9E7" },
      sidebar: "#FFFFFF",
    };

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: palette,
      fontFamily: {
        display: ["'Space Grotesk'", "sans-serif"],
        sans: ["'Inter'", "sans-serif"],
        mono: ["'IBM Plex Mono'", "monospace"],
      },
      borderRadius: {
        card: "14px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(20, 32, 31, 0.04), 0 1px 12px rgba(20, 32, 31, 0.05)",
      },
    },
  },
  plugins: [],
};
