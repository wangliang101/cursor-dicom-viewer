# Dicom Studio · 界面、架构与依赖

[课程目录](README.md) · [回归说明](TESTING.md) · [原项目 80c4799](https://github.com/wangliang101/cursor-dicom-viewer/tree/80c4799591971b20b4bf457e8d05b5d4478d710b)

![工作台的实际渲染画面](chapters/images/24.png)

## 先试一个能算出答案的例子

桌面 Chrome 打开首页。等右下角出现暖色三维骨架，点击右栏的「定位标记球」，再点顶部「分割」。三张切面应同时出现绿色截面。在参数栏向下滚动，可以看到探针位置、阈值和体积。再次点击可清除分割。这里的 VR 指 Volume Rendering。

| 操作 | 观察点 |
| --- | --- |
| 键盘 1、2、3 或顶栏同组图标 | 在单张序列、三面和三面加 VR 之间切换。光标在数值框里时数字只用于输入 |
| 选定位 / 斜切后单击一个切面，滚轮前进 | 十字线在同一世界点相交。坐标以 mm 显示 |
| 悬停参考线，拖动圆形手柄 | 绕当前视口法向旋转另外两个切面。换窗继续拖动可做双斜位。点击回正，保留体内交点并恢复标准方向 |
| 调窗、平移或缩放 | 左键在二维切面拖动。VR 左键旋转，右键缩放 |
| 双击二维切面或点窗内右上角 | 放大视口。Esc 退出，移动端优先收起侧栏 |
| 厚层选择 MIP 或 MinIP | 只改变冠状位。厚度指完整范围，探针仍读取中心面 |
| 将不透明度起点调为 980 | 三维图仅留下高值标记。二维读数不受影响 |
| 标记球中心处按分割，阈值 1200 | 739 个体素，中心层 113 格，体积 886.8 mm³。内置体模提供标记球示例，已完成重建的本地 CT 需手动选点 |
| 点击剖切后滚动冠状位 | VR 平面沿冠状位移动。旋转相机不会改变剖切所在的世界坐标 |
| 测量、撤销 | 在有标定的二维薄层上拖动得到世界长度。Esc 只取消当前草稿 |

第 24 章将左键工具和独立开关分开。切面同一时间只绑定定位、调窗、平移、缩放、测量中的一项。蓝色标记的分割和剖切不接管鼠标，第四窗有独立的旋转、缩放绑定。分割以当前交点的同步读数为准。阈值不满足时，在工作台里直接提示读数和操作入口，右栏关闭也能继续。厚层冠状窗可切回薄层再测量和查看掩膜。单独放大 VR 时选用切面工具会回到多窗。

桌面把布局命令放入与打开、工具、测量同一条图标栏。布局与鼠标工具各自保持选中状态。左侧切换序列，中央显示真实画布，右侧只出现当前模式能用的参数。蓝绿色边框标记活动窗。窄屏默认先展示二维，左右抽屉互斥，顶部工具条可横向滚动。`?layout=2d` 可在桌面复现前几章，`?diagnostics` 会显示资源计数。

## 代码由谁改变

```mermaid
flowchart TD
  A[工作台 App] --> B[Toolbar / Library / 参数控件]
  B --> C[useStudy 和 Latest]
  C --> D[文件头解析、UID 分组和几何检查]
  D --> E[候选首帧解码]
  E --> F[二维 Stack]
  E --> G[共享体数据]
  G --> H[三个正交 VolumeViewport]
  G --> I[VolumeViewport3D]
  H --> J[世界坐标与测量、掩膜]
  H --> K[冠状位投影与剖切平面]
  K --> I
  I --> L[传递函数和相机工具组]
  F --> M[会话释放]
  G --> M
```

| 边界 | 主要文件 | 约定 |
| --- | --- | --- |
| 文件与几何 | [catalog](src/catalog.ts)、[geometry](src/geometry.ts)、[phantom](src/phantom.ts) | 从 DICOM 头得出法向量，以 IPP 与法向点积排序。检查方向、位移、采样间隔、UID。多组数据按检查和序列分组 |
| 选择与生命周期 | [useStudy](src/useStudy.ts)、[latest](src/latest.ts)、[resources](src/resources.ts) | 只有最后一次选择能提交。先校验待显示的切片再切换。每个渲染会话持有独立的文件 ID、引擎和清理函数 |
| 二维 | [engine](src/engine.ts)、[window](src/window.ts)、[tools](src/tools.ts) | 保留最新滚动目标。异步解码结束后更新索引。调窗、缩放和平移有明确的起点 |
| MPR 与 VR | [mpr](src/mpr.ts)、[volume](src/volume.ts)、[vr](src/vr.ts)、[transfer](src/transfer.ts)、[cut](src/cut.ts) | 三个正交视口一次注册。VR 作为附加视口启停，四窗共享一份体数据和同一引擎。VR 拥有独立工具组与相机 |
| 交互与结果 | [Ruler](src/Ruler.tsx)、[grow](src/grow.ts)、[Mask](src/Mask.tsx)、[useWorkspace](src/useWorkspace.ts) | 长度用世界坐标，区域生长用体素索引，覆盖层使用共享的 [Labelmap](src/labelmap.ts)。抽屉、放大和键盘状态单独管理 |

课程保持同步解码后建体的路线，每批并发最多 4 个加载任务。关闭时先断开监听与观察，再释放工具组、视口、体和本地图像引用。在途解码可能稍后才结束。首帧检查无法替后续所有切片和 GPU 作保证，三维不可用时保留二维路径。缓存计数不代表显卡驱动实际占用的显存。

## 哪些功能交给库

- `CrosshairsTool` 管理交点、手柄、参考线和相机旋转，`StackScrollTool` 负责 MPR 滚轮，`PanTool` 和 `ZoomTool` 负责 MPR 平移和缩放。第 22 章替换此前固定的 SVG 十字线。工具按会话创建和释放。
- `TrackballRotateTool` 和 `ZoomTool` 独立服务第四窗。通过公开接口选择原生固定交互步长或动态帧预算。只用 `?vr=adaptive` 切换预算，静止后都恢复原始画质。
- 应用负责工具模式、单击和双击衔接、角度显示、体外保护、联动剖切和精确的验收读数。第 7 章的二维交互与三窗调窗保留课程中的映射。此版本的 `WindowLevelTool` 会请求同一体的其他视口重画，所以三窗调窗只更新切面，把独立的 VR 传递函数留给第四窗。第 15 至 17 章中的世界坐标标尺和六邻域算法仍用于教学。
- 切面倾斜后，三窗共享同一份 Cornerstone Labelmap。标签随相机渲染。厚层投影暂停该窗的标签与标尺。角度是该面与初始法向的夹角，不是欧拉角输入框。

第 23 章针对 `@cornerstonejs/tools` 5.29.8 使用两处构建期[兼容处理](scripts/cornerstone-compat.mjs)。在原生鼠标监听器里先结束另一视口尚待判定的点击，在 CrosshairsTool 中保留每次手势的完整转角。开发预构建和生产构建使用同一规则，安装目录和锁文件保持不变。应用仍然通过工具组操作切面。换窗只改变当前窗提示，拖动圆柄才会旋转另外两面。详见[故障复现与验收](chapters/23.md)。

## 从原工程迁移

[原版查看器](https://github.com/wangliang101/cursor-dicom-viewer/tree/80c4799591971b20b4bf457e8d05b5d4478d710b) 留作对照。专栏主线从第 01 章开始。第 02 章加入 dicom-parser，第 03 章引入 Cornerstone3D 的核心包、元数据和加载器，第 10 章加入 Tools 并显式锁定 vtk.js。第 20 章统一升级，重新跑前 19 章的场景，并加入图像回归。

| 依赖 | 原版 | 第 01 至 19 章引入时 | 第 20 章 |
| --- | --- | --- | --- |
| Cornerstone core、metadata、tools、dicom-image-loader | ^3.0.4（无独立 metadata） | 5.8.2 | 5.29.8 |
| @kitware/vtk.js | 32.9.0 | 36.4.1 | 36.4.1 |
| React、React DOM | ^18.3.1 | 19.2.8 | 19.3.1 |
| Vite、React 插件 | ^5.4.9、^4.3.3 | 8.2.1、6.0.5 | 8.4.4、6.3.1 |
| TypeScript | JSX | 7.0.2 | 7.1.2 |
| dicom-parser | ^1.8.21 | 1.8.21 | 1.8.21 |
| Prettier | ^3.3.3 | 3.9.6 | 3.10.3 |
| Playwright、pngjs | 无 | 1.62.1、7.0.0 | 1.66.1、7.0.0 |
| lucide-react、events | 无 | 1.30.0、3.3.0 | 1.94.0、3.3.0 |

两个版本的 Tools 都声明 `@kitware/vtk.js@36.4.1` 为对等依赖。更新 Tools 后可按下列步骤核对安装树和版本要求。

```sh
npm ls --depth=0
npm outdated --json
node -p "require('./node_modules/@cornerstonejs/tools/package.json').peerDependencies"
```

旧版 WADO 加载器、独立流式 volume loader 和多套解析链已从直接依赖移除。体数据使用 core 的 volumeLoader，文件读取使用同版 dicom-image-loader 和 dicom-parser。图标用 Lucide，布局与视觉样式用 CSS。当前采用单页和单应用状态，全局 Store、路由、HTTP 客户端与组件库不再是直接依赖。类型检查、格式化、Node 测试与浏览器回归分别运行，旧版 ESLint 脚本没有沿用。

[构建配置](vite.config.ts) 保留解码器所需的 Worker、WASM 和 CommonJS 预处理设置。首次构建可能有传递依赖弃用、WASM 包内 Node 模块外部化及大分块提示。升级时要重新跑解码、切片和三维浏览器用例。

## 可用范围

- 使用本机有权使用的脱敏数据。演示体模全部由程序生成。页面不会把所选文件上传到服务端。界面会显示本地序列描述，分享截图前仍需检查。
- CT 输入限可解码的经典单帧、单通道、16 位 MONOCHROME2 CT。单批最多 512 张、总计 256 MiB，单文件上限 16 MiB。小端未压缩格式支持缩略图。其余格式的解码能力取决于加载器，本季自动验收使用合成的未压缩文件。
- 建体至少 3 张，最多 64 Mi 体素。重复层位、间距不规则、定位片、方向或参考系不一致等情形只允许二维浏览或提示失败。没有对缺层和倾斜做猜测性修补。
- 本项目供教学。未做临床验证，不支持多帧增强 CT 或向远程系统写回。分割、测量和显示结果不可用于诊疗。

## 文件、文件夹与压缩包

[本地导入](src/Importer.tsx)允许从选择器或拖放操作获得文件。目录遍历、[ZIP 展开](src/archive.ts)、解析分组、首屏预解码共用同一个取消信号。候选通过检查后才替换工作台。序列栏只对接近可视区的组生成缩略图。

[@zip.js/zip.js](https://github.com/gildas-lormeau/zip.js) 2.28.0 采用 BSD-3-Clause 许可。只在遇到压缩包或生成合成样本时加载，使用浏览器本地流。导入的文件不写到磁盘。ZIP 和 DICOM 的压缩传输语法分别处理。忽略 DICOMDIR、系统文件与符号链接，限制归档输入和展开体积，检查 CRC。解码结果仍须经过 [CT 检查](src/geometry.ts)和[序列分组](src/catalog.ts)。详见[第 25 章](chapters/25.md)。

## 分割统计与模型导出

[统计面板](src/RegionAnalysis.tsx)在分割有效时从体数据取一次模态值，按掩膜和场景缓存。仅在各层明确标注 HU 时显示该单位。CSV 按总体标准差和直方图输出，体积保留七位有效数字。换序列或清空掩膜时取消未完成的导出。

[STL 生成器](src/surface.ts)按需加载 vtk.js，网格只取离散掩膜的外露面。用体数据原点、间距和方向转换到 LPS 毫米坐标。顶点保留体素台阶，棱角接触可能形成非流形边界。文件本身不记录单位、方向说明或 DICOM 引用。详见[第 26 章](chapters/26.md)。

## DICOM SEG

[分割交换](src/seg.ts)在 Worker 中按源 CT 的检查、参考系、序列、实例与逐帧几何验证 SEG。仅限原网格单段 1 位 BINARY、未压缩显式 VR 小端，文件至多 16 MiB。只从已知无损 CT 写出教学分割。文件包含可关联的 UID，导出前确认使用范围。详见[第 27 章](chapters/27.md)。

## 交互式编辑

[局部 GrowCut](src/editing.ts)在最多 41³ 个体素中传播强度，由 Worker 计算。正交薄层的笔画松手后提交，最多保存 10 次撤销，更新同一标签体的变化层。详见[第 28 章](chapters/28.md)。

## 本地 NIfTI

[单文件 NIfTI-1](src/nifti.ts)读取有物理空间定义的三维标量体，支持 8/16 位整数和 Float32，最多 33,554,432 个体素。核对仿射方向、单位与缩放后按 LPS 显示。此路径没有原 CT 的实例引用，关闭 SEG 交换。详见[第 29 章](chapters/29.md)。

## DICOMweb 只读查询

[DICOMweb](src/dicomweb.ts)只读经典 CT。QIDO-RS 先查检查、序列和实例目录，WADO-RS 最多并行读取三张。仅连接获授权的脱敏服务。请求会发送查询条件及可选 Bearer 令牌。没有写回、自动授权或后台代理。详见[第 30 章](chapters/30.md)。

## PET / CT 融合

[PET / CT](src/Fusion.tsx)要求同检查、同参考系并已对齐的经典静态或全身单帧 PT，未压缩小端。至多 512 张、96 MiB、16,777,216 个体素。WebGL 2 纹理在三窗复用，厚层暂停叠加。未实现配准或 SUV 换算。详见[第 31 章](chapters/31.md)。
