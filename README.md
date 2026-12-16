# 深蓝账簿 · DEEPBLUE LEDGER

> 本地优先的个人记账与预算看板。深蓝工业战术终端美学，所有数据只保存在你的浏览器里。

**在线使用：** <https://kami1106.github.io/deepblue-ledger/>

无需注册、无需安装，打开网址即可开始。第一次打开会载入一套带明显 `DEMO FEED` 标记的演示账簿，方便直接看到完整看板；点「清空演示并开始记账」后会得到一张干净的空白账簿。

![深蓝账簿桌面端总览](docs/screenshots/overview-desktop.png)

| 预算控制 | 移动端 |
| --- | --- |
| ![预算控制页面](docs/screenshots/budget-desktop.png) | ![移动端总览](docs/screenshots/overview-mobile.png) |

## 能做什么

- **记一笔**：支出 / 收入、金额、14 个收支分类、日期、支付方式、80 字备注；金额以「分」为整数存储，避免浮点误差。
- **流水档案**：按月份查看、关键词搜索、按收支类型和分类筛选、按日期或金额排序；支持编辑、删除，以及删除后的撤销。
- **预算看板**：8 个支出分类额度 + 月度总额度；实时计算使用率、剩余额度、日均支出、时间进度；达到 80% 进入预警，超过 100% 标记为超支，并在总览与预算页给出提示。
- **月度分析**：累计支出轨迹（含预算基准线与逐日悬停 / 键盘查看）、分类占比环图、最近流水、重点预算分类。
- **月份切换**：顶部一键切换上月 / 下月，回到本月；所有页面共享当前周期。
- **隐藏金额**：顶部「眼睛」按钮用模糊遮住所有金额，适合公共场合；偏好保存在本地。
- **数据保险库**：完整 JSON 备份导出 / 导入恢复、CSV 明细导出（带 UTF-8 BOM，可直接用 Excel 打开）、载入演示、清空演示、清空全部数据。
- **离线可用**：PWA manifest + Service Worker 缓存应用外壳；安装后即使断网也能打开并继续记账。
- **响应式**：桌面侧边栏导航，窄屏自动切换为紧凑顶栏 + 底部导航；已在 390px 宽度验证无横向溢出。

## 界面与设计

- 深蓝黑底 `#060c18`，冷青主强调色 `#4fe6ff`，预警用琥珀 `#ffd46a`，超支用玫红 `#ff6b82`。
- 切角面板、坐标刻度、战术数据条、斜切按钮、双栏遥测图、等宽编号以及 `// DECK_01 · OVERVIEW` 这类终端式标签。
- 数字采用 Chakra Petch，终端小字采用 IBM Plex Mono，中文回退到系统黑体；字体文件随站点离线分发。
- 所有品牌图形、线性图标、应用图标和面板装饰均为本项目原创，不包含《明日方舟》或其他游戏的官方 Logo、角色立绘、图片或字体。设计灵感来自工业科幻游戏的 HUD 语言，而非复刻游戏素材。

## 本地运行

不需要安装任何 npm 依赖。需要 Node.js 20+（或任意静态文件服务器）：

```powershell
cd deepblue-ledger
node tools/serve.mjs            # 默认 http://127.0.0.1:4173/
# 或指定端口
node tools/serve.mjs 8080
```

也可以使用 `npx serve .`、`python -m http.server 4173` 等任意静态服务器。**请通过 `http://localhost` / `127.0.0.1` 或 HTTPS 访问**；直接双击 `index.html` 时，浏览器通常会阻止 ES Module 和 Service Worker。

### 测试

```powershell
node tests/core.test.mjs
# 或在普通终端中：npm test
```

核心数据逻辑（金额、日期、预算汇总、导入校验、CSV 注入防护、演示数据等）覆盖 12 项 Node 单元测试。开发时另用无头 Edge 跑过 102 项端到端交互检查，覆盖新增 / 编辑 / 删除撤销、筛选排序、预算编辑、月份切换、隐私模式、JSON / CSV 下载、导入校验、清空与恢复、离线应用外壳以及 390px 移动端布局。

## 数据与隐私

- 账簿存储在浏览器 `localStorage` 的 `deepblue-ledger:v1` 键中；隐私开关等界面偏好位于 `deepblue-ledger:ui:v1`。
- **没有后端、没有账号、没有统计脚本，也不会把流水发送到任何服务器。** 静态页面加载后，所有汇总和图表都在本机浏览器中完成。
- 账簿数据绑定当前浏览器与站点地址（Origin）。**清除站点数据、换设备、使用无痕窗口或更换域名都会读不到原数据。**
- 请使用「数据」页定期导出 JSON 完整备份；在本应用导入备份会完整替换当前账簿，并先二次确认。
- 预算额度是一份按月循环使用的计划额度，不区分每月单独配置：调整后各个月份会统一按新额度重新计算使用率，历史流水本身不会被改动。
- 当前仅支持人民币（¥）与单个本地账簿；不提供多设备同步、票据图片或云备份。

## 部署到云端

这是一个纯静态站点，没有构建步骤，也没有服务端函数。整个 `deepblue-ledger/` 目录就是可部署产物。

### GitHub Pages（当前在线版本）

1. 将本目录内容推送到公开仓库 `main` 分支的根目录（`.nojekyll` 必须一并推送）。
2. 仓库 **Settings → Pages → Build and deployment** 选择 **Deploy from a branch**，分支选 `main`，目录选 `/ (root)`。
3. 稍等片刻即可通过 `https://<你的用户名>.github.io/<仓库名>/` 访问。

当前部署仓库：<https://github.com/kami1106/deepblue-ledger>  
当前公开网址：<https://kami1106.github.io/deepblue-ledger/>

### Cloudflare Pages / Vercel / Netlify

- **构建命令**：留空（或 `npm run build` 的空实现也不需要）
- **输出目录 / Root Directory**：`deepblue-ledger`（或部署时直接把该目录作为上传目录）
- **Framework preset**：None / Other

所有资源使用相对路径，`manifest.webmanifest`、`sw.js` 的缓存范围都是站点内的相对目录，因此既能部署在域名根路径，也能部署在 GitHub Pages 的 `/deepblue-ledger/` 子路径下。Service Worker 需要 HTTPS（localhost 除外）。

### 更新部署后的缓存

`sw.js` 中的 `CACHE_NAME` 即资源缓存版本。页面导航与代码 / 样式采用网络优先、离线回退缓存的策略；字体与图标采用缓存优先。发布不兼容的静态资源更新时请同步修改 `CACHE_NAME` 并提交。

## 目录结构

```text
deepblue-ledger/
├── index.html                 # 页面骨架、SVG 图标库、模态框
├── styles.css                 # 深蓝战术终端视觉系统与响应式布局
├── app.js                     # 页面渲染、事件、本地持久化、图表交互
├── core.js                    # 纯数据模型、统计、校验、导入导出（无 DOM）
├── sw.js                      # Service Worker 应用外壳缓存
├── manifest.webmanifest       # PWA 清单
├── assets/
│   ├── fonts/                 # 离线字体 + OFL 许可证
│   └── icons/                 # 原创应用图标、favicon
├── tests/core.test.mjs        # Node 单元测试
├── tools/serve.mjs            # 零依赖本地静态服务器
├── docs/screenshots/          # README 预览截图
├── LICENSE                    # MIT（代码）
└── THIRD_PARTY_NOTICES.md     # 字体与素材来源声明
```

## 键盘与无障碍

- `Esc` 关闭任意对话框；`Enter` 提交表单 / 确认对话框。
- 趋势图 `.trend-hit` 可聚焦，左右方向键逐日查看累计支出，`Home` / `End` 跳到首尾；触屏和鼠标可悬停 / 移动查看。
- 对话框使用原生 `<dialog>`，具备 `aria-labelledby`、`aria-describedby`；按钮、输入均有可访问名称，错误提示通过 `role="alert"` 播报。
- 遵循 `prefers-reduced-motion`，减少动画。

## 许可

代码以 [MIT License](./LICENSE) 发布。随附字体为 SIL Open Font License 1.1，详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
