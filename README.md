# Dicom Studio · 从零实现 Web DICOM Viewer

第 19 章 · 切换序列时，迟到的结果该归谁

[本章讲义](chapters/19.md) · [源码](src/) · [浏览器用例](tests/browser/19.mjs) · [依赖锁文件](package-lock.json)

![当前章节运行画面](chapters/images/19.png)

本地教学工作台。推荐 Node.js 24 和带 WebGL 2 的 Chrome。内置数据均为合成示例，不能用于诊疗。

`main` 从第 01 章开始，每章一个提交。提交日期按北京时间的周末排课。`ch01` 至 `ch20` 标签和 `course/season-1` 保留原课程，依赖版本与本专栏有差异。[查看旧版项目](https://github.com/wangliang101/cursor-dicom-viewer/tree/80c4799591971b20b4bf457e8d05b5d4478d710b)。

本章使用 TypeScript 7.0.2、React 19.2.8 和 Vite 8.2.1。Cornerstone3D 各包统一使用 5.8.2。使用 nvm 时先执行 `nvm use`，本机尚未安装 Node.js 24 时执行 `nvm install`。

```sh
npm ci
npm run dev
```

在另一个终端内可独立验证。首次没有安装 Chrome 时先执行 `npx playwright install chromium`。可通过环境变量 `BROWSER_CHANNEL=chrome` 指定本机 Chrome。

```sh
npm run verify -- 19
npm run verify
```

第一条执行本章的类型检查、构建及配套用例。第二条还覆盖此前章节。浏览器检查会临时启动本机预览，结束后关闭。成功记录与截图在 `artifacts/`。从完整的专栏仓库单独取出本章时，按标题定位提交，进入新目录后按锁文件安装。

```sh
git worktree add --detach ../read-19 "$(git log main --first-parent -1 --format=%H --grep='^ch19 ')"
cd ../read-19
npm ci
```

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

使用 `npm run sample` 可在 `samples/` 中生成 144 张 Part 10 教学文件。

本地导入仅处理可解码的经典单帧、单通道、16 位 MONOCHROME2 CT。仅处理有权使用的脱敏数据。不上传文件。多帧、PACS、临床验证与 SEG 互操作不在本季范围内。
