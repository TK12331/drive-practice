# 项目上下文

- Drive Practice 是基于 PARK / SHIFT 的浏览器驾驶训练二开；当前目录即 Git 根目录。
- 技术栈：TypeScript、Three.js、Vite，Node.js >= 22.12.0。
- 安装 `npm ci`；启动 `npm run dev -- --port 5173`；验证 `npm test`。
- `src/main.ts` 管理游戏与场景，`src/data.ts` 定义车型及关卡，`src/steering-*` 管理方向盘输入与显示，`src/i18n.ts` 管理中/英界面文案（默认中文）。
- 英文入口为根 README，中文入口为 README.zh-CN.md；贡献流程见 CONTRIBUTING.md。`参考项目/` 是被忽略的独立参考仓库，不纳入主仓提交。
- 当前实现、输入约定、已确认选择、开发边界和来源声明统一维护于 `docs/development.md`；开发前先读它，不将需求材料中的目标当作已实现。
- `docs/` 对外维护开发说明和 README 所需图片；早期需求、调研及过程截图放在被忽略的 `docs/local-archive/`，不纳入公开仓库。更新现有条目，不增加逐日记录、重复指南或一次性报告。
- 保留上游历史、LICENSE、NOTICE 和归属声明；源码变更保留 SPDX 与修改声明，运行 `npm run sync:notices` 同步浏览器副本。发布前检查实际远端，目标仓为 `TK12331/drive-practice`，上游为 `andreashxc/park-shift-game`。
- `npm test` 覆盖算法、构建和仓库声明检查；Pages 默认不自动部署，路径由目标仓名或 BASE_PATH 决定。
