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
        civic: {
          50: "#f0f5fa",
          100: "#dce7f3",
          500: "#1e56a0",
          600: "#163f78",
          700: "#102e57",
          900: "#091b34",
        },
      },
    },
  },
  plugins: [],
};

export default config;
