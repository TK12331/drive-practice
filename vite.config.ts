// Modified for Drive Practice by TK12331; derived from PARK / SHIFT. SPDX-License-Identifier: Apache-2.0. See NOTICE.
import { defineConfig } from "vite";
import { deploymentBase } from "./scripts/deploy-base.mjs";

export default defineConfig({
  base: deploymentBase(),
  build: {
    target: "es2022",
    sourcemap: false,
  },
  server: {
    host: "127.0.0.1",
  },
});
