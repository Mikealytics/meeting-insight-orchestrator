import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#00BCEB",
          hover: "#009DC4",
        },
        nav: {
          activeBg: "#E8F6FB",
          activeText: "#0B5CAB",
        },
        app: {
          bg: "#F7F8FA",
          surface: "#FFFFFF",
          sidebar: "#F9FAFB",
        },
        border: {
          DEFAULT: "#E5E7EB",
        },
        text: {
          primary: "#1F2937",
          secondary: "#6B7280",
          muted: "#9CA3AF",
        },
        status: {
          success: "#059669",
          warning: "#D97706",
          error: "#DC2626",
        },
        button: {
          secondaryBorder: "#D1D5DB",
          secondaryText: "#374151",
          dangerBorder: "#FCA5A5",
          dangerText: "#B91C1C",
        },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      fontSize: {
        "app-title": ["22px", { lineHeight: "1.3", fontWeight: "600" }],
        "section-title": ["16px", { lineHeight: "1.4", fontWeight: "600" }],
        "table-header": ["13px", { lineHeight: "1.4", fontWeight: "600" }],
        body: ["14px", { lineHeight: "1.5", fontWeight: "400" }],
        small: ["12px", { lineHeight: "1.4", fontWeight: "400" }],
      },
      spacing: {
        4.5: "18px",
      },
      borderRadius: {
        card: "8px",
        input: "6px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.04)",
      },
    },
  },
  plugins: [],
};
export default config;
