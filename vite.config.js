import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig({ base: "./",
  // 古い端末でも動くように、以前の版（Vite 5）の初期値と同じ対象にしておく
  build: { target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"] },
  plugins: [react(), viteSingleFile()] });
