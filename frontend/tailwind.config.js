/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1E1B2E",
        plum: { DEFAULT: "#3B2A5C", hover: "#4A3672", soft: "#EEEAF5" },
        marquee: { DEFAULT: "#F2B33D", soft: "#FDF1D8", deep: "#8A5A00" },
        paper: "#F7F7FA",
        line: "#DCDAE5",
        muted: "#6B6880",
        ok: { DEFAULT: "#17875A", soft: "#E3F4EC" },
        bad: { DEFAULT: "#C2413A", soft: "#FBE9E7" },
        warn: { DEFAULT: "#B7791F", soft: "#FDF3E1" },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      keyframes: {
        "result-in": {
          "0%": { opacity: "0", transform: "scale(0.97)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
      animation: {
        "result-in": "result-in 180ms ease-out",
      },
    },
  },
  plugins: [],
};
