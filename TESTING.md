# Dicom Studio · 怎样复验一章与整季

[回到目录](README.md) · [交互和架构](DESIGN.md) · [第 20 章](chapters/20.md)

## 第一次运行

用 Node.js 24 和 npm，在这个目录打开终端。先执行 `npm ci`。机器已有桌面 Chrome 时脚本会尝试使用它，否则安装 Playwright Chromium。三维用例需要可用的 WebGL 2。测试浏览器通过 SwiftShader 做软件渲染，全程只使用合成文件。

```sh
npx playwright install chromium
npm run verify -- 08
npm run verify
```

| 入口 | 运行内容 |
| --- | --- |
| `npm test` | 当前版本已有的 Node 测试。没有图形环境时可先运行 |
| `npm run verify -- 08` | 对当前检出版本执行类型检查、构建及 08 的配套检查。章号用两位 |
| `npm run verify` | 当前版本按编号执行全部用例，每章独立的浏览器上下文。第 20 章版本有 20 组浏览器场景 |
| `npm run build` 再 `npm run browser -- 20` | 单独检查已构建产物。用于复查基准图 |
| `npm run history -- 8 10` | 独立检出主线第 08 至 10 章，分别安装依赖并累计复验 |
| `npm run history` | 按顺序检出主线的 20 个提交，完整执行 1 + 2 + … + 20 = 210 组浏览器场景，还会运行每个版本当时的 Node 用例 |

`history` 需要完整的 Git 历史。从第 20 章执行，脚本沿当前检出版本的第一父链，从根提交开始按章号复验。原始标签仍指向旧课程，脚本不会读取它们。源码 ZIP 和浅克隆无法提供完整父链。

```sh
git log --first-parent --reverse --oneline
npm ci
npm run history -- 8 8
```

[复验脚本](scripts/history.mjs) 校验章号、主题、直接父提交及报告的覆盖范围。默认在系统临时目录创建副本，成功与失败日志写到 `artifacts/history` 后清理自己的副本。要保留所有副本，可用 `REPLAY_ROOT=/path/to/new-directory npm run history -- 8 8` 指定一个新的目录。保留整季会产生多份 node_modules，请预留磁盘空间。只查看源码也可以单独执行 `git worktree add --detach ../chapter-08 931ed5137598`。

## 用合成体模核对计算

在主线下执行下面的命令，可以先核对数值，再打开工作台验证画面。

```sh
node --test tests/07.test.mjs tests/13.test.mjs tests/17.test.mjs tests/20.test.mjs
```

- [调窗](chapters/07.md)固定输入 40 HU。将 WW/WC 从 400/40 调到 400/140，8 位参考灰度应从 128 降到 64。
- [投影](chapters/13.md)沿固定列和层取 33 个采样点，核对最大值、最小值和中心值。渲染器会插值，屏幕像素无法替代原始采样。
- [截面](chapters/17.md)分别统计通过球心的三个平面，再按三维掩膜统计体积。[阈值实验](chapters/20.md)单独检查恰好等于阈值的体素。

## 如何看结果

- 构建、用例或基准缺失都会返回非零退出码。第 20 章的 `artifacts/results.json` 记录本次浏览器状态和逐章耗时。只运行某一章时报告也只包含这一章。历史报告会另存每一章的提交号、浏览器版本、用例和控制台日志。
- 文件读取和解码使用合成 Part 10 数据，序列内的实例号故意打乱。浏览器操作真实按钮和画布。每张成功截图放在 `artifacts/NN.png`，失败截图为 `NN-failed.png`。这些画面是调试证据，是否通过以本轮命令退出码和 JSON 为准。
- 在 macOS 或 Linux 中用 `TRACE=1 npm run verify -- 19` 打开轨迹记录。浏览器场景失败时用 `npx playwright show-trace artifacts/19-trace.zip` 复查。仅对合成数据开启轨迹。不要发布包含真实文件的轨迹或截图。
- 第 18 章开始，前 17 个用例用 `?layout=2d` 复现旧版入口。第 18 章检验默认四窗和窄屏切换，第 19 章用 `?diagnostics` 验证关闭后引擎、视口、文件、工具组、体、翻片监听和缓存字节均归零。第 20 章还会在 390 × 844 窗口重新加载，检查移动端入口。

## 基准要先审后用

[轴位基准](tests/baselines/axial.png) 与 [VR 基准](tests/baselines/vr.png) 来自 1440 × 900、DPR 1 的桌面四窗。标记球中心 IJK = (51, 84, 92)，显示值 1400。拍摄时隐藏文字和覆盖层，固定初始相机、调窗及传递函数。对照剖切前、关闭剖切后的画面。对浏览器版本、操作系统、设备像素比或显卡实现的改变，先核对环境再判断结果。

1. 先比尺寸。轴位每个 RGB 通道差值最大允许 18。VR 着色器使用随机抖动纹理，按 4 × 4 小块对比 RGB 通道均值，最大允许 12。任一通道超出计为差异，任一画布差异面积超过 1% 即失败。
2. [故障注入测试](tests/20.test.mjs) 要求相同图零差异、全黑与镜像超阈值、错误尺寸被拒绝。另有把物理顺序故意改为实例号顺序的反例。三维小块比较补充数值、交互和坐标断言，微小结构的正确性不能单靠这条阈值保证。
3. 查看 `artifacts/` 下对应的 `-expected.png`、`-actual.png` 与 `-diff.png`。差异图用红色显示超出阈值的区域。缺失基准时不会自动写入。若设计确实改变，用 `npm run build` 和 `npm run browser -- 20` 生成候选画面，逐一核对球心、方向和形状后，人工将确认过的文件复制到 `tests/baselines/`，再跑整套验收。

## 开源测试实践

[OHIF 的浏览器测试](https://docs.ohif.org/development/playwright-testing/)提供了按工具和视口组织动作的思路。[Cornerstone3D 的截图测试](https://www.cornerstonejs.org/docs/contribute/playwright-tests/)强调审核第一份期望画面。本课程将公共操作放进 [浏览器入口](tests/browser/run.mjs)，用 Node 断言配合 Playwright 和 pngjs，避免把整张页面文字和浮层当成影像。

## GitHub Actions 与在线验收

[工作流](.github/workflows/verify.yml) 在推送 `main` 时调用[章节校验](scripts/chapters.mjs)和[任务生成脚本](scripts/ci-matrix.mjs)。首个任务先校验 20 个主线提交的顺序与父子关系。后续任务各自检出指定 SHA，再安装该章的依赖、Playwright 浏览器与中文字体。每章执行 `npm run verify`，核对测试报告的章号、顺序和数量。单章失败不会取消其他任务。主线后续还有维护提交时，会另测当前提交。

进入 [Course 运行记录](https://github.com/wangliang101/cursor-dicom-viewer/actions/workflows/verify.yml)，按章号和短 SHA 定位任务。下载对应产物，打开 `commit.txt`、`verify.log` 和 `results.json`。PR 默认只验收当前版本。手动运行时保留 `history` 选项可复验全部章节，取消勾选只运行当前版本。用两套锁文件在本地复验时，可设置 `BROWSER_CHANNEL=chrome` 使用已安装的 Chrome。

第 09 章在缩放和调整窗口大小后，直接从三张画布测量标记球的亮像素中心。第 20 章在四窗和三窗各复验一次，并检查方向标记。`artifacts/marker.json` 保存方向和误差，`quad-marker.png` 与 `mpr-marker.png` 供人工复核。任一切面球心误差大于 1 个 CSS 像素都会失败。诊断计数浮层在截取画布时隐藏，资源释放仍由第 19 章单独断言。

GitHub Pages 从 `gh-pages` 分支根目录发布。用已验收主线提交的 `dist/` 产物和 `.nojekyll` 更新该分支，保留已有发布历史。`main` 的 CI 与 Pages 发布是两个独立流程。发布后应在[项目子路径](https://wangliang101.github.io/cursor-dicom-viewer/)复查四窗、旋转、剖切和[二维入口](https://wangliang101.github.io/cursor-dicom-viewer/?layout=2d)。仅使用合成体模，发布目录不包含样片、测试轨迹或本地文件。
