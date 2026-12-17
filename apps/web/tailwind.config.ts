import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#111318",
        graphite: {
          DEFAULT: "#20242C",
          elevated: "#262B35",
          subtle: "#181B22",
        },
        lime: {
          electric: "#B7F34A",
          light: "#D9FF8F",
        },
        offwhite: "#F5F5F0",
        border: "#2C313C",
        muted: "#949BA8",
        danger: "#E05A5A",
        warning: "#E5A93C",
      },
      fontFamily: {
        brand: ["Space Grotesk", "Inter", "system-ui", "sans-serif"],
        wordmark: ["Outfit", "Inter", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem",
      },
    },
  },
  plugins: [],
};

export default config;
