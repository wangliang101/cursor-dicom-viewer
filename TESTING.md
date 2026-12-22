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
| `npm run verify` | 当前版本按编号执行全部用例，每章独立的浏览器上下文。第 22 章版本有 22 组浏览器场景 |
| `npm run build` 再 `npm run browser -- 20` | 单独检查已构建产物。用于复查基准图 |
| `npm run history -- 8 10` | 独立检出 ch08 到 ch10，分别安装依赖并累计复验 |
| `npm run history` | 顺序检出所有 22 个标签，完整执行 1 + 2 + … + 22 = 253 组浏览器场景，还会运行每个版本当时的 Node 用例 |

`history` 从最终版仓库发起，需要 Git 标签和完整父提交。源码 ZIP 里没有 Git 元数据，需用带历史的仓库或交付的 bundle。例子假定在 bundle 所在目录操作。

```sh
git clone -b course/season-1 Dicom-Studio-22章.bundle studio-course
cd studio-course
git tag --list 'ch*'
npm ci
npm run history -- 8 8
```

[复验脚本](scripts/history.mjs) 校验标签、主题、直接父提交及报告的覆盖范围。默认在系统临时目录创建副本，成功与失败日志写到 `artifacts/history` 后清理自己的副本。要保留所有副本，可用 `REPLAY_ROOT=/path/to/new-directory npm run history -- 8 8` 指定一个新的目录。保留整季会产生多份 node_modules，请预留磁盘空间。只查看源码也可以单独执行 `git worktree add --detach ../chapter-08 ch08`。

## 如何看结果

- 构建、用例或基准缺失都会返回非零退出码。第 20 章的 `artifacts/results.json` 记录本次浏览器状态和逐章耗时。只运行某一章时报告也只包含这一章。历史报告会另存每个标签的提交号、浏览器版本、用例和控制台日志。
- 文件读取和解码使用合成 Part 10 数据，序列内的实例号故意打乱。浏览器操作真实按钮和画布。每张成功截图放在 `artifacts/NN.png`，失败截图为 `NN-failed.png`。这些画面是调试证据，是否通过以本轮命令退出码和 JSON 为准。
- 在 macOS 或 Linux 中用 `TRACE=1 npm run verify -- 19` 打开轨迹记录。浏览器场景失败时用 `npx playwright show-trace artifacts/19-trace.zip` 复查。仅对合成数据开启轨迹。不要发布包含真实文件的轨迹或截图。
- 第 18 章开始，前 17 个用例用 `?layout=2d` 复现旧版入口。第 18 章检验默认四窗和窄屏切换，第 19 章用 `?diagnostics` 验证关闭后引擎、视口、文件、工具组、体、翻片监听和缓存字节均归零。第 20 章还会在 390 × 844 窗口重新加载，检查移动端入口。

## 测量交互延迟

```sh
npm run build
npm run perf
PERF_LARGE=1 PERF_NAME=large npm run perf
PERF_LARGE=1 PERF_ADAPTIVE=1 PERF_ONLY=VR PERF_NAME=vr-budget npm run perf
```

`scripts/perf.mjs` 使用独立 Chromium 进程和本机 Vite 预览，不上传影像。生产构建默认使用 GPU，记录 WebGL 渲染器。`PERF_SW=1` 会选择软件渲染。`PERF_DPR=2` 指定设备像素比，`PERF_MS=2000` 指定单次连续操作时长。多次比较时保持电源模式、浏览器、窗口、数据与场景一致，避免同时跑其他 GPU 任务。`PERF_DIST` 可指向另外一次构建的 dist 目录。使用 `PERF_NAME` 时每份结果单独写入 `artifacts/<名称>.json`。

大体模用同一数据扩展到 512 × 512 × 144，像素间距同时改成 0.375 mm，体数据约 72 MiB。测试把合成文件存入 `artifacts/perf-dicom`，走正常本地导入路径。单击只测一次，其他操作预热后再录制。拖动主动窗为轴位，定位与斜切统计联动的冠状窗。其余操作记录目标窗。通过 `counts` 可以看到其他视口有无意外重画。

- `fps` 指第一条至最后一条输入之间，目标视口对应不同输入序号的提交数除以秒数。`frames` 包含最后一次输入在松手后的首次提交，故不一定等于 `fps` 乘时长。停在同一位置、未超过旋转阈值或同一帧合并输入都可能减少提交数。
- `intervalP95` 是相邻有效提交间隔的第 95 百分位数。`delayP95` 统计最近一次输入的时间戳至对应 `IMAGE_RENDERED` 事件的时间。二者单位为毫秒，均不包含显示器物理扫描时间。脚本的滚轮事件发送速率受浏览器调度影响，需同时看 `inputs`，不能以此推断设备的最高刷新率。
- `npm run verify -- 21` 检查未剖切时 VR 不重绘、原生采样间距加大后恢复。`npm run verify -- 22` 通过实际圆柄旋转两次，再对比像素、法向、交点、剖切和标签。不要把绝对 fps 当成跨平台 CI 合格线。

## 基准要先审后用

[轴位基准](tests/baselines/axial.png) 与 [VR 基准](tests/baselines/vr.png) 来自 1440 × 900、DPR 1 的桌面四窗。标记球中心 IJK = (51, 84, 92)，显示值 1400。拍摄时隐藏文字和覆盖层，固定初始相机、调窗及传递函数。对照剖切前、关闭剖切后的画面。对浏览器版本、操作系统、设备像素比或显卡实现的改变，先核对环境再判断结果。

1. 先比尺寸。轴位每个 RGB 通道差值最大允许 18。VR 着色器使用随机抖动纹理，按 4 × 4 小块对比 RGB 通道均值，最大允许 12。任一通道超出计为差异，任一画布差异面积超过 1% 即失败。
2. [故障注入测试](tests/20.test.mjs) 要求相同图零差异、全黑与镜像超阈值、错误尺寸被拒绝。另有把物理顺序故意改为实例号顺序的反例。三维小块比较补充数值、交互和坐标断言，微小结构的正确性不能单靠这条阈值保证。
3. 查看 `artifacts/` 下对应的 `-expected.png`、`-actual.png` 与 `-diff.png`。差异图用红色显示超出阈值的区域。缺失基准时不会自动写入。若设计确实改变，用 `npm run build` 和 `npm run browser -- 20` 生成候选画面，逐一核对球心、方向和形状后，人工将确认过的文件复制到 `tests/baselines/`，再跑整套验收。

## 开源测试实践

[OHIF 的浏览器测试](https://docs.ohif.org/development/playwright-testing/)提供了按工具和视口组织动作的思路。[Cornerstone3D 的截图测试](https://www.cornerstonejs.org/docs/contribute/playwright-tests/)强调审核第一份期望画面。本课程将公共操作放进 [浏览器入口](tests/browser/run.mjs)，用 Node 断言配合 Playwright 和 pngjs，避免把整张页面文字和浮层当成影像。

[GitHub Actions 配置](.github/workflows/verify.yml) 使用 [checkout](https://github.com/actions/checkout)、[setup-node](https://github.com/actions/setup-node) 与 [upload-artifact](https://github.com/actions/upload-artifact)。推送课程分支或提交 PR 时运行当前版本。在默认分支存在该工作流且各标签已推送后，可在手动运行时选中 history。运行结果以实际工作流记录为准。
