import { defineConfig } from "@apps-in-toss/web-framework/config";

export default defineConfig({
  // 앱인토스 콘솔에 등록한 appName(2026-12-02 등록, 바꿀 수 없음).
  appName: "petgyebu",
  permissions: [
    { name: "photos", access: "read" },
    { name: "camera", access: "access" },
  ],
  webBundleDir: "dist",
});
