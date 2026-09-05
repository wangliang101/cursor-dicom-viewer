# Dicom Studio · 从零实现 Web DICOM Viewer

第 05 章 · 把切片排回三维空间

[本章讲义](chapters/05.md) · [源码](src/) · [浏览器用例](tests/browser/05.mjs) · [依赖锁文件](package-lock.json)

![当前章节运行画面](chapters/images/05.png)

本地教学工作台。推荐 Node.js 24 和带 WebGL 2 的 Chrome。内置数据均为合成示例，不能用于诊疗。

`main` 从第 01 章开始，每章一个提交。提交日期按北京时间的周末排课。`ch01` 至 `ch20` 标签和 `course/season-1` 保留原课程，依赖版本与本专栏有差异。[查看旧版项目](https://github.com/wangliang101/cursor-dicom-viewer/tree/80c4799591971b20b4bf457e8d05b5d4478d710b)。

本章使用 TypeScript 7.0.2、React 19.2.8 和 Vite 8.2.1。Cornerstone3D 各包统一使用 5.8.2。使用 nvm 时先执行 `nvm use`，本机尚未安装 Node.js 24 时执行 `nvm install`。

```sh
npm ci
npm run dev
```

在另一个终端内可独立验证。首次没有安装 Chrome 时先执行 `npx playwright install chromium`。可通过环境变量 `BROWSER_CHANNEL=chrome` 指定本机 Chrome。

```sh
npm run verify -- 05
npm run verify
```

第一条执行本章的类型检查、构建及配套用例。第二条还覆盖此前章节。浏览器检查会临时启动本机预览，结束后关闭。成功记录与截图在 `artifacts/`。从完整的专栏仓库单独取出本章时，按标题定位提交，进入新目录后按锁文件安装。

```sh
git worktree add --detach ../read-05 "$(git log main --first-parent -1 --format=%H --grep='^ch05 ')"
cd ../read-05
npm ci
```

## 从空白页读到有序切片

- [第 01 章　从空目录搭起影像工作台](chapters/01.md)
- [第 02 章　在 144 张合成切片中放一颗标记球](chapters/02.md)
- [第 03 章　第一张 DICOM 为什么是黑的](chapters/03.md)
- [第 04 章　滚一格，为什么跳了 42 毫米](chapters/04.md)
- [第 05 章　把切片排回三维空间](chapters/05.md)


使用 `npm run sample` 可在 `samples/` 中生成 144 张 Part 10 教学文件。
