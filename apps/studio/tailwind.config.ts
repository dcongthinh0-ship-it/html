import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Avenir Next", "PingFang SC", "Hiragino Sans GB", "system-ui", "sans-serif"]
      },
      colors: {
        studio: {
          bg: "#f5f6f7",
          ink: "#1f2328",
          muted: "#68717d",
          line: "#dde2e7",
          blue: "#3aa3ff",
          dark: "#101214"
        }
      }
    }
  },
  plugins: []
};

export default config;
