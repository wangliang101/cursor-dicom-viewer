# Dicom Studio · 从零实现 Web DICOM Viewer

第 31 章 · PET 与 CT 三面融合，从同一空间位置读出两种数值

[已发布的在线版](https://wangliang101.github.io/cursor-dicom-viewer/) · [二维入口](https://wangliang101.github.io/cursor-dicom-viewer/?layout=2d) · [逐章 CI](https://github.com/wangliang101/cursor-dicom-viewer/actions/workflows/verify.yml)

[本章讲义](chapters/31.md) · [源码](src/) · [浏览器用例](tests/browser/31.mjs) · [依赖锁文件](package-lock.json)

![当前章节运行画面](chapters/images/31.png)

桌面默认显示轴位、冠状位、矢状位和体绘制。窄屏默认打开 2D，可用顶栏切到 MPR 或 MPR + VR。点击“定位标记球”，应读到 `51 · 84 · 92` 和 `1400`。在右下角拖动可旋转 VR，打开“剖切”后滚动冠状位可移动剖面。点击“分割”应选中 739 个体素，体积为 886.8 mm³。

**DICOM SEG**　分割标记球后点“导出 SEG”。清除分割，再从右栏“导入 SEG”，点击“定位选区”核对切面。[分步练习](chapters/27.md)

**交互式编辑**　定位标记球，运行 GrowCut。用 2 mm 橡皮在轴位中心点一次，再撤销。[分步练习](chapters/28.md)

**本地 NIfTI**　从“打开”下载 NIfTI 示例，单独拖入 .nii 或 .nii.gz，切到 MPR + VR 核对原点和浮点读数。[分步练习](chapters/29.md)

**DICOMweb 只读查询**　从“打开”选择“连接 DICOMweb”，体验合成服务并导入 15 张 CT。也可用 `npm run pacs` 启动本机练习服务。[分步练习](chapters/30.md)

**PET / CT 融合**　在内置体模右栏点“融合示例”。三面交叉点显示 PET 8800 Bq/mL，右下窗保留 CT 体绘制。[分步练习](chapters/31.md)

**导入本地 CT**　点“打开”选择文件、整个文件夹或 ZIP，也可以直接拖入工作台。用“下载合成 CT 示例”取得 144 张切片，拖回后切换到 MPR + VR。导入会显示进度、重复与失败数量，取消后保留当前影像。

**分割定量与三维模型**　完成分割后，在参数栏的“区域生长”查看区域统计及直方图，选择“导出 STL”保存体素边界模型。用 LPS 毫米坐标读回时，示例标记球的体积应为 886.8 mm³。

**分割与测量**　分割使用当前十字中心的体素。默认中心低于阈值时，选择提示中的“分割标记球”即可载入练习。蓝色表示分割或剖切已开启，绿色表示当前布局和切面左键工具。再次点击“分割”清除标签。重建成功的本地 CT 也可做相同的六邻域练习，需手动选点并设置阈值，限 20,000 个体素。

**试一下双斜位**　选择定位，悬停十字线，拖圆柄旋转另外两张切面。换一窗再旋转，检查三窗仍穿过标记球。按「回正」恢复初始方向。右栏的「当前」标出操作窗。拖动该窗圆柄时，该窗倾角保持不变。

通过 `npm run build` 和 `PERF_LARGE=1 npm run perf` 可在本机测量拖动。在线体验由 `gh-pages` 分支发布。

推荐 Node.js 24 和带 WebGL 2 的 Chrome。内置数据均为合成示例，不能用于诊疗。

`main` 从第 01 章开始，每章一个提交。提交日期按北京时间的周末排课。检出指定章节请按下方命令沿主线查找。`ch01` 至 `ch22` 标签指向 `course/season-1`，属于另一套课程历史。[查看旧版项目](https://github.com/wangliang101/cursor-dicom-viewer/tree/80c4799591971b20b4bf457e8d05b5d4478d710b)。

第 20 章升级到 TypeScript 7.1.2、React 19.3.1、Vite 8.4.4 和 Cornerstone3D 5.29.8。升级前后的版本与检查方法见[依赖对照](DESIGN.md#从原工程迁移)。使用 nvm 时先执行 `nvm use`，本机尚未安装 Node.js 24 时执行 `nvm install`。

```sh
npm ci
npm run dev
```

在另一个终端内可独立验证。首次没有安装 Chrome 时先执行 `npx playwright install chromium`。可通过环境变量 `BROWSER_CHANNEL=chrome` 指定本机 Chrome。

```sh
npm run verify -- 31
npm run verify
```

第一条执行本章的类型检查、构建及配套用例。第二条还覆盖此前章节。浏览器检查会临时启动本机预览，结束后关闭。成功记录与截图在 `artifacts/`。从完整的专栏仓库单独取出本章时，按标题定位提交，进入新目录后按锁文件安装。

```sh
git worktree add --detach ../read-31 "$(git log HEAD --first-parent -1 --format=%H --grep='^ch31 ')"
cd ../read-31
npm ci
```

每章讲义都附有可复现的测试、预期值和排查提示。推送到 `main` 后，GitHub Actions 按提交号分别运行所有章节的累计测试。在本章执行 `npm run history` 可在本机按相同顺序复验，详见[测试说明](TESTING.md)。

## 跟着一颗标记球做验算

| 想核对什么 | 从哪里开始 | 到哪里验证 |
| --- | --- | --- |
| 调窗会改变探针读数吗 | [存储值与 HU](chapters/02.md) → [窗宽和窗位](chapters/07.md) | [体素探针](chapters/09.md)读原始位置的模态值，[窗预设](chapters/18.md)只改变显示灰度 |
| 为什么同一点在几幅图里看起来不同 | [三面重建](chapters/08.md) → [体绘制](chapters/10.md) | [厚层投影](chapters/13.md)取射线上的极值，[剖切](chapters/14.md)改变参与绘制的范围 |
| 球的体积如何复算 | [物理距离](chapters/15.md) → [六邻域分割](chapters/16.md) | [截面与体积](chapters/17.md)用 739 个体素算出 886.8 mm³，再用[阈值实验](chapters/20.md)检查边界 |

## 从空白页读到有序切片

- [第 01 章　从空目录搭起影像工作台](chapters/01.md)
- [第 02 章　在 144 张合成切片中放一颗标记球](chapters/02.md)
- [第 03 章　第一张 DICOM 为什么是黑的](chapters/03.md)
- [第 04 章　滚一格，为什么跳了 42 毫米](chapters/04.md)
- [第 05 章　把切片排回三维空间](chapters/05.md)

## 从本地导入走到三维体绘制

- [第 06 章　让本地文件找到自己的序列](chapters/06.md)
- [第 07 章　调窗、平移、缩放怎样共用一只鼠标](chapters/07.md)
- [第 08 章　用一份 Volume 重建三个正交切面](chapters/08.md)
- [第 09 章　三组十字线，只存一个世界坐标点](chapters/09.md)
- [第 10 章　把第四个窗口变成真正的 VR](chapters/10.md)

## 在同一工作台上操作和测量

- [第 11 章　让 2D、MPR、MPR + VR 进入同一排工具栏](chapters/11.md)
- [第 12 章　用不透明度曲线单独留下亮球](chapters/12.md)
- [第 13 章　同一颗球，为什么 MIP 看得见、MinIP 看不见](chapters/13.md)
- [第 14 章　沿着冠状面剖开三维体](chapters/14.md)
- [第 15 章　放大两倍，量出的线为什么还是 10 毫米](chapters/15.md)

## 从分割实验到可复现交付

- [第 16 章　从一颗种子找到 739 个体素](chapters/16.md)
- [第 17 章　体积为什么比球体公式小了 1.99%](chapters/17.md)
- [第 18 章　把实验界面整理成阅片工作台](chapters/18.md)
- [第 19 章　切换序列时，迟到的结果该归谁](chapters/19.md)
- [第 20 章　怎样证明读者检出的每一章都能跑](chapters/20.md)

## 性能和任意角度重建

- [第 21 章　拖动慢在哪一帧，怎样让 VR 和 MPR 各做各的事](chapters/21.md)
- [第 22 章　用 Cornerstone3D 的 CrosshairsTool 做任意角度 MPR](chapters/22.md)
- [第 23 章　换窗后角度不动，怎样复现和修复 MPR 的两种交互故障](chapters/23.md)
- [第 24 章　点了分割没反应？把鼠标工具、分割和剖切分开管理](chapters/24.md)

## 本地数据与分割模型

- [第 25 章　把一整个 CT 文件夹或 ZIP 拖进工作台](chapters/25.md)
- [第 26 章　从分割体素算出区域统计，导出 STL 并验算体积](chapters/26.md)
- [第 27 章　把分割写成 DICOM SEG，再逐层找回原 CT](chapters/27.md)
- [第 28 章　用画笔修整三维掩膜，让前景和背景在 GrowCut 中竞争](chapters/28.md)

## 多格式影像与跨序列显示

- [第 29 章　把 NIfTI 放进三面重建，验算左右方向、层序与浮点强度](chapters/29.md)
- [第 30 章　从 PACS 查询到三面重建，走通一次 DICOMweb 读取](chapters/30.md)
- [第 31 章　PET 与 CT 三面融合，从同一空间位置读出两种数值](chapters/31.md)

使用 `npm run sample` 可在 `samples/` 中生成 144 张 Part 10 教学文件。

CT 导入仅处理可解码的经典单帧、单通道、16 位 MONOCHROME2 CT。文件与 ZIP 展开后的批次各限 512 份、256 MiB，单个影像文件限 16 MiB。ZIP 支持 Store / Deflate，不支持嵌套和加密。仅处理有权使用的脱敏数据。不上传文件。增强多帧 CT 不在本季范围内。各格式的支持范围和数据使用注意事项见设计说明。

[设计与依赖取舍](DESIGN.md) · [回归、基准与历史复验](TESTING.md)
