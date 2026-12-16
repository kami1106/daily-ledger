# 日常账本

> 简单的本地记账与预算看板。深蓝、克制、离线可用。

**在线使用：** <https://kami1106.github.io/daily-ledger/>

不用注册，也不用安装。第一次打开会看到一套带「演示数据」提示的样例账本，点「清空演示并开始记账」就会得到一张空白账本。所有数据只保存在你自己的浏览器里。

![日常账本桌面端总览](docs/screenshots/overview-desktop.png)

| 预算 | 移动端 |
| --- | --- |
| ![预算页面](docs/screenshots/budget-desktop.png) | ![移动端总览](docs/screenshots/overview-mobile.png) |

## 这一版更简单了

- **没有侧边栏**：顶部一条导航（总览 / 明细 / 预算 / 数据），页面更宽、更安静。
- **总览只留必要信息**：本月支出、三项概况、预算进度、一张走势图、四条预算使用情况。去掉了环形图、最近流水、弹窗式小标签、满屏英文编号和装饰遥测条。
- **明细更直接**：只保留「全部 / 支出 / 收入」和搜索，去掉了分类下拉、排序下拉、重置按钮及每条的彩色图标背景。
- **预算更清楚**：顶部一块预算总额 + 使用进度，下方两列共八个分类；点任意一行就能调整，不再堆叠警告条、卡片和说明框。
- **数据页像一张简洁的设置清单**：本地存储说明、三个备份操作、两项重置操作。隐私按钮已省去。
- **配色更克制**：深蓝黑打底、灰蓝文字、少量冷青强调；只有预警用琥珀、超支用浅红，分类不再各用一种亮色。
- **更留白**：大号数字、细分隔线、少量切角与一条淡淡的斜线，保留战术终端的克制气质，不再堆装饰。
- **名字改为「日常账本」**，图标也换成了简单的账本折角线稿。

所有界面图形和图标仍是本项目原创，不含《明日方舟》或其他游戏的官方 Logo、角色、图片或字体。

## 功能

- **记账**：支出 / 收入、金额、8 个支出分类或 6 个收入分类、日期、支付方式、80 字备注。金额按「分」存整数，不会出现小数计算误差。
- **维护记录**：明细里悬停或聚焦即可编辑、删除；删除后可以在通知中撤销。手机端编辑和删除按钮始终显示。
- **筛选**：按支出 / 收入过滤，按备注、分类或支付方式搜索。
- **预算**：8 个支出分类分别设额度；达到 80% 提醒，超过 100% 标记超支。调整预算不会改动历史流水。
- **月度视图**：顶部切换上月 / 下月，回到本月；总览、明细、预算共享月份。
- **数据**：完整 JSON 备份导出 / 恢复、全量 CSV 导出。CSV 带 UTF-8 BOM，可直接用 Excel 打开。
- **离线可用**：PWA manifest + Service Worker 缓存应用外壳，断网也能打开账本。
- **响应式**：桌面顶部导航；手机底部四项导航，390px 宽度下无横向溢出。

## 本地运行

纯静态，无构建步骤，无运行依赖。需要 Node.js 20+（或任何静态服务器）：

```powershell
node tools/serve.mjs            # http://127.0.0.1:4173/
node tools/serve.mjs 8080       # 指定端口
```

也可以用 `npx serve .` 或 `python -m http.server 4173`。请通过 `http://localhost` / `127.0.0.1` 或 HTTPS 访问；直接双击 `index.html` 时浏览器通常会限制 ES Module 和 Service Worker。

### 测试

```powershell
npm test                         # 或在受限环境中：node tests/core.test.mjs
```

核心数据逻辑覆盖 12 项 Node 单元测试（金额、日期、预算、导入校验、CSV、演示数据等）。这版还在无头 Edge 中完成了桌面 1440px、移动端 390px 的布局检查，以及新增、编辑、删除撤销、筛选、预算调整、备份导出 / 导入、清空、离线读取等端到端验证。

## 数据与隐私

- 账簿保存在当前浏览器的 `localStorage`，键为 `deepblue-ledger:v1`（为兼容旧版保留键名）。
- **没有账号、后端或统计脚本，流水不会上传。** 页面资源是静态文件，所有汇总、图表都在本机完成。
- 账簿与当前浏览器、站点地址绑定。清除站点数据、切换设备、无痕窗口或换域名都会读不到原数据；请定期在「数据」页导出 JSON 备份。
- 导入备份会完整替换当前账本，并先二次确认。旧版「深蓝账簿」导出的 JSON 备份仍然可以导入。
- 目前只支持人民币（¥）与一份本地账本；没有云同步或票据图片。预算额度按月沿用，不按月单独保存。

## 部署

整个项目目录就是静态产物，可直接部署到任意静态托管：

- **GitHub Pages**：把本目录推到公开仓库的 `main` 根目录（`.nojekyll` 一起提交），在 **Settings → Pages** 选择 **Deploy from a branch → main → / (root)**。
  - 仓库：<https://github.com/kami1106/daily-ledger>
  - 网址：<https://kami1106.github.io/daily-ledger/>
- **Cloudflare Pages / Vercel / Netlify**：构建命令留空，输出目录填本项目根目录即可。

所有地址都是相对路径，`manifest.webmanifest` 与 `sw.js` 的缓存范围跟随站点目录，所以既能部署在域名根路径，也能部署在类似 GitHub Pages 的子路径。Service Worker 需要 HTTPS（localhost 除外）。

`sw.js` 的 `CACHE_NAME` 是缓存版本。页面和代码 / 样式是网络优先、离线回退缓存；新部署在联网刷新时即可更新。

## 目录

```text
daily-ledger/
├── index.html                 # 页面骨架、SVG 线性图标、弹窗
├── styles.css                 # 深蓝简约视觉与响应式
├── app.js                     # 页面渲染、交互、本地持久化
├── core.js                    # 纯数据模型、统计、校验、导入导出
├── sw.js                      # Service Worker 应用外壳缓存
├── manifest.webmanifest       # PWA 清单
├── assets/
│   ├── fonts/                 # 离线字体与 OFL 许可证
│   └── icons/                 # 原创文档图标与 favicon
├── tests/core.test.mjs        # Node 单元测试
├── tools/serve.mjs            # 零依赖本地服务器
├── docs/screenshots/          # 预览截图
├── LICENSE                    # MIT
└── THIRD_PARTY_NOTICES.md     # 字体与素材声明
```

## 无障碍

- 对话框使用原生 `<dialog>`，带 `aria-labelledby` / `aria-describedby`。
- 按钮和图标按钮都有可访问名称；键盘 `Esc` 关闭对话框。
- 走势图的交互区域可聚焦，方向键逐日查看累计支出，`Home` / `End` 跳至首尾；鼠标和触摸可悬停查看。
- 遵循 `prefers-reduced-motion`。

## 许可

代码以 [MIT License](./LICENSE) 发布。字体使用 SIL Open Font License 1.1，见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
