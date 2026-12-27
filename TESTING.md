# Dicom Studio · 怎样复验一章与整季

[回到目录](README.md) · [交互和架构](DESIGN.md) · [第 31 章](chapters/31.md)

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
| `npm run verify` | 当前版本按编号执行全部用例，每章独立的浏览器上下文。第 31 章版本有 31 组浏览器场景 |
| `npm run build` 再 `npm run browser -- 20` | 单独检查已构建产物。用于复查基准图 |
| `npm run history -- 8 10` | 独立检出主线第 08 至 10 章，分别安装依赖并累计复验 |
| `npm run history` | 按顺序检出主线的 31 个章节提交，完整执行 1 + 2 + … + 31 = 496 组浏览器场景，还会运行每个版本当时的 Node 用例 |

`history` 需要完整的 Git 历史。从第 20 章或后续章节执行，脚本沿当前检出版本的第一父链，从根提交开始按章号复验。原始标签仍指向旧课程，脚本不会读取它们。源码 ZIP 和浅克隆无法提供完整父链。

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

## 验证工具切换与分割

运行 `npm run verify -- 24`。[工具切换用例](tests/tool-pairs.mjs)在同一画布上轻点，换工具后立即拖动。四窗、三窗各测 20 种方向，二维测 12 种，结果保存在 `artifacts/tool-pairs.json`。记录里的 ms 是两次按下的间隔，用来判断是否覆盖双击等待期。它与输入到画面更新的时间不同。

[第 24 章场景](tests/browser/24.mjs)关闭右栏后点低值区，检查提示、调整阈值入口、球心演示和三面标签像素。打开剖切并画线，旋转 VR 后清掉标签，检查测量和剖切仍在。中途按 2、失焦、Esc、取消指针都不能提交草稿。分割或从 MIP 恢复薄层后，在同帧回正，等标签装入后复核三面角度。最后从本地导入 15 张测试切片，切到第 8 张再进入四窗，手动点击标记球，仍应得到 739 个体素。再导入包含 3 × 5 × 7 长方体的冠状位序列，检查轴位、冠状位、矢状位依次为 21、15、35 格，三维体积为 126.0 mm³。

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

## 跨窗操作和倾角

运行 `npm run verify -- 23`。记录每个视口的 `CORNERSTONE_CAMERA_MODIFIED` 事件，按测试体模已知初始方向算出预期角度，再核对右栏和窗内标题。`artifacts/angles.json` 包含相邻两次按下的间隔、相机法向、当前窗、探针和读数。在冠状窗按下之前同步回放轴位点击，确保两窗收到按下的间隔小于 400 ms。定位前后逐面检查法向量之差，长度应小于 `1e-10`。覆盖快速跨窗、约 171° 后两次换窗、窄窗方位文字、三四窗切换、VR 旋转、单窗放大、粗细两种转速和回正。选定相同路径分 2 步和 40 步拖动时，末端差需小于 0.4°。

再在轴位旋转约 20°，单击图像内的空气区。白点应与点击处重合，体模读数为 −1000，法向不变。轻点和长按体外留边均保留原点。把交点拖出体数据后再拖回，应恢复到指针下。双击放大以及切到调窗工具后单击均不能改变定位。

开发模式另用 `npm run dev -- --force` 刷新依赖预构建。只要更新 `@cornerstonejs/tools`，先重新验证[兼容插件](scripts/cornerstone-compat.mjs)的两个匹配位置，再决定是否仍需保留。锁定版本、源码唯一性和无关文件不会被修改均有 [Node 测试](tests/23.test.mjs)保护。

## 基准要先审后用

[轴位基准](tests/baselines/axial.png) 与 [VR 基准](tests/baselines/vr.png) 来自 1440 × 900、DPR 1 的桌面四窗。标记球中心 IJK = (51, 84, 92)，显示值 1400。拍摄时隐藏文字和覆盖层，固定初始相机、调窗及传递函数。对照剖切前、关闭剖切后的画面。对浏览器版本、操作系统、设备像素比或显卡实现的改变，先核对环境再判断结果。

1. 先比尺寸。轴位每个 RGB 通道差值最大允许 18。VR 着色器使用随机抖动纹理，按 4 × 4 小块对比 RGB 通道均值，最大允许 12。任一通道超出计为差异，任一画布差异面积超过 1% 即失败。
2. [故障注入测试](tests/20.test.mjs) 要求相同图零差异、全黑与镜像超阈值、错误尺寸被拒绝。另有把物理顺序故意改为实例号顺序的反例。三维小块比较补充数值、交互和坐标断言，微小结构的正确性不能单靠这条阈值保证。
3. 查看 `artifacts/` 下对应的 `-expected.png`、`-actual.png` 与 `-diff.png`。差异图用红色显示超出阈值的区域。缺失基准时不会自动写入。若设计确实改变，用 `npm run build` 和 `npm run browser -- 20` 生成候选画面，逐一核对球心、方向和形状后，人工将确认过的文件复制到 `tests/baselines/`，再跑整套验收。

## 开源测试实践

[OHIF 的浏览器测试](https://docs.ohif.org/development/playwright-testing/)提供了按工具和视口组织动作的思路。[Cornerstone3D 的截图测试](https://www.cornerstonejs.org/docs/contribute/playwright-tests/)强调审核第一份期望画面。本课程将公共操作放进 [浏览器入口](tests/browser/run.mjs)，用 Node 断言配合 Playwright 和 pngjs，避免把整张页面文字和浮层当成影像。

## 把一整个 CT 文件夹或 ZIP 拖进工作台

执行 `npm run verify -- 25`。[浏览器用例](tests/browser/25.mjs)下载示例 ZIP 并按无后缀文件导回，混入重复 SOP 和普通文本，再进入四窗。用损坏的 ZIP 验证旧 VR 仍显示。用临时嵌套目录检查无后缀影像和多序列切换，最后拖放单张并取消一次在途读取。

## 从分割体素算出区域统计，导出 STL 并验算体积

执行 `npm run verify -- 26`。[浏览器用例](tests/browser/26.mjs)先分割标记球，检查统计、导出的二进制 STL 和三角形体积，再调窗并清空掩膜，确认统计值和下载按钮的生命周期。

再导入七层无后缀 CT，每层中心有 7 × 7 个高值体素。存储值从 700 起，每层递增 20。应用斜率 2 和截距 0，得到 1400、1440、1480、1520、1560、1600、1640。343 个体素分布在七个等频灰度级上，均值是 1520，总体标准差是 √[2 × (120² + 80² + 40²) ÷ 7] = 80。检查 `artifacts/26-range.png`，直方图两端应分别显示 1400 和 1640。

## GitHub Actions 与在线验收

[工作流](.github/workflows/verify.yml) 在推送 `main` 时调用[章节校验](scripts/chapters.mjs)和[任务生成脚本](scripts/ci-matrix.mjs)。首个任务校验前 20 个主线提交的顺序与父子关系，之后沿第一父路径按章节标题取出扩展章节，跳过维护提交。后续任务各自检出指定 SHA，再安装该章的依赖、Playwright 浏览器与系统依赖。用 `fc-list :lang=zh-cn family` 检查简体中文字体，缺失时才安装 Noto CJK 并复查。此步骤限时 5 分钟，字体仍缺失则失败。每章执行 `npm run verify`，核对测试报告的章号、顺序和数量。每个任务限时 55 分钟，包含依赖安装和产物上传。其中检出版本核对与累计用例验证单独限时 42 分钟。排查超时时，先在任务页区分浏览器下载、系统依赖安装与用例执行各自的耗时。单章失败不会取消其他任务。

第 22 章旋转结束后，相机法向通过下一帧写到面板。验收脚本等待渲染提交，再在一次浏览器读取中取得三面法向，减少跨帧读数。原有正交性、角度、像素、探针、剖切、分割和回正断言全部保留。CI 对含同一旧版场景 22 的历史检出统一采用本次工作流提交的这份浏览器用例，并在摘要和 `artifacts/scene-22.diff` 留下记录。应用代码与依赖锁仍来自各章 SHA。本地直接检出老提交执行 `npm run verify` 会使用原来的测试脚本。

第 19 章的迟到读取实验连续两次打开同名序列。第二次导入要等旧画布卸载，再检查新序列、诊断计数和可见影像的明暗结构。释放被拦截的读取后，画布必须仍是同一张，宽高和每一个 RGBA 字节都必须不变。这样能单独检测影像变化，排除画布上方的页面提示。CI 只对测试文件与已知旧版完全相同的历史检出同步这项测试，保存 `artifacts/scene-19.diff`，保持各章的应用代码和锁文件不变。

第 26 章成功提示只显示三秒。测试在触发分割前注册监听，找到入口后检查文本、可见性、可用状态和中心命中，再点击并验证焦点、CSV 与 STL。历史提交有两版统计用例，CI 仅同步这两版的入口操作，原有断言全部保留。差异可在 `artifacts/scene-26.diff` 查看。累计验证步骤给两轮完整检查预留 42 分钟。

浏览器报告若明确记录某个场景等待超时，CI 将该轮留在 `artifacts/first-attempt/`，标出场景编号，在同一时限内完整重跑该版本一次。再次超时、构建失败、单测失败、画面或数值断言失败均直接报错。早期版本没有失败报告时也直接报错。最终仍要按顺序核对全部场景，任务摘要会注明是否发生过重跑。

主线后续还有维护提交时，会另测当前提交。

进入 [Course 运行记录](https://github.com/wangliang101/cursor-dicom-viewer/actions/workflows/verify.yml)，按章号和短 SHA 定位任务。下载对应产物，打开 `commit.txt`、`verify.log` 和 `results.json`。PR 默认只验收当前版本。手动运行时保留 `history` 选项可复验全部章节，取消勾选只运行当前版本。用两套锁文件在本地复验时，可设置 `BROWSER_CHANNEL=chrome` 使用已安装的 Chrome。

第 09 章在缩放和调整窗口大小后，直接从三张画布测量标记球的亮像素中心。第 20 章在四窗和三窗各复验一次，并检查方向标记。`artifacts/marker.json` 保存方向和误差，`quad-marker.png` 与 `mpr-marker.png` 供人工复核。任一切面球心误差大于 1 个 CSS 像素都会失败。诊断计数浮层在截取画布时隐藏，资源释放仍由第 19 章单独断言。

GitHub Pages 从 `gh-pages` 分支根目录发布。用已验收主线提交的 `dist/` 产物和 `.nojekyll` 更新该分支，保留已有发布历史。`main` 的 CI 与 Pages 发布是两个独立流程。发布后应在[项目子路径](https://wangliang101.github.io/cursor-dicom-viewer/)复查四窗、旋转、剖切和[二维入口](https://wangliang101.github.io/cursor-dicom-viewer/?layout=2d)。仅使用合成体模，发布目录不包含样片、测试轨迹或本地文件。

## DICOM SEG

运行 `npm run verify -- 27`。[浏览器场景](tests/browser/27.mjs)与[第 27 章](chapters/27.md)配合练习。导出、清除再导入标记球，11 帧还原 739 个体素。错参考系必须中止，原选区仍可定位。额外核对倒序帧的步骤见讲义。

## 交互式编辑

运行 `npm run verify -- 28`。[浏览器场景](tests/browser/28.mjs)与[第 28 章](chapters/28.md)配合练习。直接读轴位中心的标签颜色，擦除后为 726 个体素，撤销后恢复绿色和 739 个体素。重合种子不能破坏上一份结果。

## 本地 NIfTI

运行 `npm run verify -- 29`。[浏览器场景](tests/browser/29.mjs)与[第 29 章](chapters/29.md)配合练习。下载 .nii.gz 并导入，在 LPS 原点读到 1400.5，分割椭球得到 455 个体素。验证反向层序、损坏压缩流和取消导入。

## DICOMweb 只读查询

运行 `npm run verify -- 30`。[浏览器场景](tests/browser/30.mjs)与[第 30 章](chapters/30.md)配合练习。内存演练应得到 192 × 192 × 15。检查错误 UID、重复分页、超限与取消。用讲义中的本机服务另测跨端口预检，真实网关须单独验收。

## PET / CT 融合

运行 `npm run verify -- 31`。[浏览器场景](tests/browser/31.mjs)与[第 31 章](chapters/31.md)配合练习。核对合成热点位置与 8800 Bq/mL，改变透明度和斜切方向，测试导入 PT、错误空间拒绝及关闭后纹理回收。
