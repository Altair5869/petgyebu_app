import { defineConfig } from "@apps-in-toss/web-framework/config";

export default defineConfig({
  // 앱인토스 콘솔에 앱을 등록한 뒤 콘솔에 등록한 실제 appName으로 교체한다.
  appName: "petgyebu",
  permissions: [],
  webBundleDir: "dist",
});
