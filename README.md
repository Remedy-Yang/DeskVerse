# DeskVerse Studio

DeskVerse Studio 是在浏览器中运行的三维桌搭工作台。导入 GLB 模型，按厘米校准尺寸，摆放物品并比较不同桌搭方案。

> [!IMPORTANT]
> **场景不会自动保存。** 刷新或关闭页面前，请分别导出要保留的 A/B 方案。使用自定义模型时，也请保留原始 GLB，恢复时与布局 JSON 一起选择。

## 目录

- [快速启动](#快速启动)
- [使用工作台](#使用工作台)
- [特色功能](#特色功能)
- [快捷键与操作速查](#快捷键与操作速查)
- [数据保存与布局恢复](#数据保存与布局恢复)
- [Rodin 照片建模](#可选rodin-照片建模)
- [开发、验证与资源边界](#开发验证与资源边界)
- [集成接口](#集成接口)

## 快速启动

在仓库根目录运行以下命令。需要 **Python 3.9 或更新版本**，无需安装第三方 Python 包。建议使用开启硬件加速的 Chrome 或 Edge。

| 平台 | 启动方式 |
| --- | --- |
| Windows | 双击 [`启动_Windows.bat`](启动_Windows.bat)，或运行 `py start.py` |
| macOS / Linux | 运行 `python3 start.py` |

启动后打开 <http://127.0.0.1:8000>。

- 端口占用时，给启动命令追加 `--port 8002`，浏览器改用对应端口。
- 仅启动服务时，追加 `--no-browser`。停止服务时，在终端按 `Ctrl+C`。

> [!NOTE]
> 基础摆放和尺寸图 OCR 可离线运行。[`dist/`](dist/) 同时是前端源码与交付目录，已内置 Three.js、模型解码器和简体中文 OCR 资源。通过 HTTP 打开工作台，无需构建或安装 npm 依赖。

- **本机运行**。[`start.py`](start.py) 只监听 `127.0.0.1`，每个仓库目录支持一个服务实例。
- **静态托管**。发布 `dist/`，并将 `models/` 中的 GLB 映射到 `/models/`，供资产库与桌搭预设加载。使用照片建模时，请从 `start.py` 提供的本机地址打开工作台。

## 使用工作台

```mermaid
flowchart TD
    A["从资产库添加或导入本地 GLB"] --> C["核对尺寸与朝向"]
    B["载入内置桌搭预设"] --> D["在三维视口或二维图摆放"]
    C --> D
    D --> E{"检查边界、尺寸与重叠"}
    E -->|继续调整| D
    E -->|保留方案| F["导出布局 JSON"]
    E -->|分享画面| G["导出效果图 PNG"]
```

- 首次打开时，场景包含实木床桌柜、独立椅子和显示器。
- 左栏可一键导入「官方默认桌搭」（20 个对象）或「联想默认桌搭」（16 个对象）。场景替换可撤销。
- 左栏模型卡片可点击「添加」，也可拖到同一页面的三维工作区或可见的右侧二维俯视图。窄窗口下属性面板收起时，可直接拖到三维工作区。模型按默认位置添加，之后可调整位置。
- 自定义 GLB 可拖入页面，也可点击「导入本地 GLB」。通过「替换当前桌子 GLB」更换固定桌柜，加载失败时保留原桌。

## 特色功能

### 资产库与尺寸校准

- 43 张内置卡片支持搜索与筛选，其中固定桌柜仅供查看。联想专区包含 11 款显示器、9 份笔记本模型和 5 款鼠标。
- 在右侧按宽 X、高 Y、深 Z 校准实物尺寸，可等比缩放、调整朝向或恢复导入尺寸。
- 商品规格可手工录入，也可通过本地 OCR 识别尺寸图（PNG、JPG 或 WebP，最大 20 MiB）。参考尺寸和识别结果需核对实物。

### 平面摆放与家具收纳

- 二维图拖动只调整 X/Z。手动修改 Y 会解除物品的贴合状态。启用吸附后，平移、旋转和缩放步长分别为 1 cm、15° 和 0.05。
- 越界、尺寸与重叠分开提示，碰撞提醒不回退操作。
- 「家具」页可操作柜门、四个抽屉和椅子。开抽屉会自动开门，关门前会先收回抽屉。
- 抽屉打开至少一半后可收纳物品，物品会随抽屉移动。右侧托盘内腔为估算尺寸。

### 多方案预览与出图

- 首次切到方案 B 时复制方案 A。之后两套方案各自保留物品、校准、家具与收纳、尺寸图及撤销历史。
- 三维自由视角、透视网格和可编辑的正交俯视适合不同操作。「观察与坐姿」提供距离调节、地板辅助网格和坐姿预览。
- 可使用三套界面主题和五种光照预设，并调整亮度与冷暖。主题、灯光和相机在 A/B 间共享。
- 顶部「效果图」导出 16:9 PNG，提供 1080p、2K 和 4K。可使用当前视角，也可选正面、左前方、右前方或正交俯视。
- 出图沿用场景光照，并隐藏编辑辅助标记。

### 设备屏幕媒体

- 默认显示器、联想专区的显示器和笔记本，以及数码外设中的笔记本支持屏幕媒体。
- 演示视频默认静音循环播放。可播放或暂停、切换声音、调整进度，也可选择本地视频或照片。通过「默认壁纸」或「演示视频」恢复内置内容。

## 快捷键与操作速查

| 操作 | 快捷键 / 方式 | 说明 |
| --- | --- | --- |
| 桌面拖动 / 三轴移动 | `V` / `G`（默认） | `V` 沿 XZ 平面直接拖动；`G` 使用 X/Y/Z 坐标轴手柄或数值输入 |
| 点击落点 | `Q` 或底部靶心按钮 | 选中物品后，单击桌面、架面或抽屉底板放置；完成后回到移动模式 |
| 旋转 / 缩放 | `R` / `S` | 拖动旋转圆环或缩放手柄，也可在右侧输入角度或尺寸 |
| 相机环绕 / 平移 / 缩放 | 中键拖动 / 右键拖动（或 `Shift`+中键）/ 滚轮 | 坐姿模式下：左键左右拖动原地转头，右键拖动平移 |
| 聚焦 / 初始视角 / 俯视 | `F`（或双击物品）/ `H` / `T` | `Esc` 可退出坐姿、取消选择或取消当前二维拖动 |
| 删除 / 撤销 / 重做 | `Delete` 或 `Backspace` / `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` | 固定桌柜不可删除；在输入框中编辑不会触发场景快捷键 |

## 数据保存与布局恢复

| 数据类型 | 持久性说明 |
| --- | --- |
| 布局 JSON | 保存模型来源、变换、校准、朝向、家具开合、收纳、商品规格及预览设置。A/B 需分别导出。 |
| 屏幕媒体 | 两套方案分别保留会话内的媒体和进度。重新导入布局后，受支持的设备会播放内置演示，不恢复本地媒体。 |
| 主题偏好与侧栏宽度 | 保存在当前浏览器中。 |

### 恢复布局

1. 点击顶部「导入布局」，选择 JSON。内置模型会从仓库资产恢复。
2. 若提示缺少自定义模型，在同一次文件选择中选中 JSON 和对应的原始 GLB。遇到同名模型时，使用页面指定文件名的副本。
3. 导入替换当前场景，维持当前 A/B 选择。保存于文件中的主题、灯光和视角会覆盖两套方案的共享预览设置。

- 布局 JSON 不包含 GLB、撤销历史或尺寸图原图。旧的 Base64 内嵌布局不受支持。
- 当模型缺失或损坏时，工作台保留原场景。
- 撤销恢复当前场景，共享预览仍沿用导入后的设置。

## 可选：Rodin 照片建模

新建「照片生成 GLB」任务需要联网、本机代理和可用的 Rodin API Key。基础摆放、尺寸图 OCR 和本机任务查找不需要密钥。

> [!WARNING]
> 新建任务会把选中的照片上传至 Rodin，并消耗账户额度。提交前请核对照片与计费确认，不要将 API Key 或任务订阅凭据加入 Git。

### 配置密钥

- **本次启用**。在「照片生成 GLB」中打开「配置自己的 Rodin API Key」。密钥保存在本机服务进程内存，重启后失效。
- **长期配置**。运行 `python3 scripts/configure-rodin.py`（Windows 用 `py`）写入被 Git 忽略的 `.env`，或设置 `RODIN_API_KEY`，然后重启服务。
- **检查余额**。`scripts/check-rodin.py` 可查询密钥状态和余额，无需上传照片或创建任务。

### 生成与找回模型

1. 选择同一物品的 1–5 张 PNG、JPG 或 WebP，单张不超过 20 MiB，合计不超过 40 MiB。
2. 确认上传与计费后提交。模型就绪后，可放入场景或下载原始 GLB。
3. 刷新后若需找回任务，按原顺序选择同一组照片，点击「查找本机任务」。查找在本机完成，无需付费。任务记录与下载的 GLB 位于 `.deskverse/`。

- 已下载的 GLB 可直接使用。继续推进在途任务时，有密钥指纹的任务使用提交时的密钥，旧任务若无指纹则使用当前配置的密钥。
- 提交结果不明时，先到 Rodin 控制台核对。页面不会自动重发。

<details>
<summary>Rodin 本机接口</summary>

先 `GET /api/generation/config` 读取 `csrf`。所有 POST 请求都需设置 `X-DeskVerse-Token: <csrf>` 和 `Content-Type: application/json`。

| 接口 | 用途 |
| --- | --- |
| `POST /api/generation/config` | 接收 `{apiKey}` 以启用本次密钥，仅返回配置状态，不回传密钥。 |
| `POST /api/generation/jobs` | 传入 `{id, name, images}`。`id` 必须是小写、带连字符的标准 UUID 字符串；`images` 是不带 data URL 前缀的 Base64 字符串数组。新建任务需传 `confirmed: true` 并配置可用密钥。仅查找本机任务时传 `reuseOnly: true`，无需 `confirmed`，无匹配返回 `404`。 |
| `GET /api/generation/jobs/<id>` | 查询任务状态；`imageCount` 为照片数，已就绪时返回可用于下载 GLB 的 `modelUrl`。 |

</details>

## 开发、验证与资源边界

```bash
npm ci
npm test
node scripts/check-static.mjs
npm run test:server
```

- Windows 若没有 `python3` 命令，运行 `py -B -m unittest discover -s tests -p 'test_*.py'` 进行后端测试。
- 分支与 PR 流程见[协作规则](AGENTS.md)。

### 浏览器验收

`scripts/check-*-ui.mjs` 使用 Chrome 和 Playwright。先启动本机服务，再设置脚本需要的环境变量：

| 环境变量 | 设置方式 |
| --- | --- |
| `DESKVERSE_URL` | 本机服务的实际地址。脚本默认端口有 8000 和 8002 两种。 |
| `PLAYWRIGHT_MODULE` | 隔离环境中的 Playwright 模块入口。 |
| `PNGJS_MODULE` | 隔离环境中的 `pngjs` 模块入口，供家具、抽屉和照片建模验收脚本使用。 |

### 仓库结构

| 路径 | 内容 |
| --- | --- |
| `dist/` | 前端源码、默认场景、布局预设、缩略图和浏览器运行依赖 |
| `models/` | 内置资产库的分类模型文件和参考尺寸图 |
| `start.py`、`rodin_service.py` | 本机 HTTP 服务和可选的照片建模代理 |
| `scripts/`、`tests/` | 依赖整理、资源工具和功能验证 |

### 资源与使用边界

- 单个 GLB 上限为 **80 MiB**。场景不设累计硬上限，左栏显示引用的 GLB 文件体积，实际承载量取决于浏览器内存和显存。
- 支持内嵌几何和贴图的 glTF 2.0 GLB。请将外部资源封装进 GLB。工作台只展示模型，不播放骨骼动画。
- 摆放检查提供几何辅助，不用于承重、人体工学或安全认证。
- 用 `npm run vendor` 和 `npm run vendor:ocr` 更新随附依赖。第三方许可见 [Three.js](dist/vendor/three/LICENSE)、[Tesseract.js](dist/vendor/ocr/LICENSE.tesseract.js)、[Tesseract.js-core](dist/vendor/ocr/LICENSE.tesseract.js-core) 和[简体中文识别数据](dist/vendor/ocr/LICENSE.tessdata_fast)。

## 集成接口

使用 `window.deskverse` 读取和编辑当前场景（实现见 [`dist/app.js`](dist/app.js)）。工作台和模型加载完成后，可执行以下示例：

```js
const api = window.deskverse;
const state = api.getState();
const movable = state.objects.find(obj => !obj.locked);
if (movable) {
  api.select(movable.id);
  const res = api.setTransform(movable.id, { position: [20, 0, -30], rotation: [0, 45, 0], grounded: false });
  console.log(res.accepted, res.collision);
}
window.addEventListener('deskverse:change', e => console.log(e.detail.workspace, e.detail.objects));
```

<details>
<summary>完整契约：方法规则、坐标系统、placement 边界环与 collision 碰撞字段说明</summary>

### 方法与更新规则

| 方法 | 契约说明 |
| --- | --- |
| `getState()` | 返回当前方案与全局预览状态的深拷贝；修改返回值不会影响场景 |
| `select(id)` | 选中当前方案指定对象；传入 `null` 取消选择 |
| `setTransform(id, patch)` | 可传 `position` / `rotation` / `scale`（三项有限数值数组）及 `grounded` 布尔值；仅作用于可移动对象 |
| `importFiles(files, role='item')` | 异步导入 `File` 集合；`role='table'` 会离线原子准备并替换当前方案桌子（保留其他物品） |

- 变换校验：`position` 和 `rotation` 各项绝对值 `<= 100000`，`scale` 各项 `> 0` 且 `<= 100000`。合法输入返回 `{accepted: true, collision}`，发生重叠仍保留变换。
- 输入错误：未知 ID、固定资产或非法数值会导致 `setTransform` 抛出异常。加载或二维拖动期间，`setTransform` 抛出异常，`importFiles` 直接返回。
- 尺寸状态：修改 Y 且未显式传 `grounded` 时自动解除贴合。传入 `scale` 会清除校准与参考尺寸标记。
- 状态事件：编辑、导入、删除、撤销 / 重做和切换方案时派发 `deskverse:change`，`detail` 与 `getState()` 结构相同。导出的 JSON 另有 `models` 来源索引和商品规格字段。
- 相机：纯视角变化不保证派发事件，读取时主动调用 `getState().view`。公开接口没有独立的相机或导出修改方法。

### 坐标系统与顶层状态

- 状态使用 `schemaVersion: 1` 和 `units: 'cm'`。右手坐标系中，X 为左右、Y 向上、Z 为前后。旋转用度数，顺序为 `XYZ`。根节点原点是旋转前的底部中心（`bottom-center-before-rotation`）。
- 工作面为 `Y = 0`。无桌子时使用 `X ∈ [-70, 70]`、`Z ∈ [-37.5, 37.5]` 的参考桌面。真实桌板轮廓应从 `placement.surface` 读取。

| 顶层字段 | 含义与取值 |
| --- | --- |
| `coordinateSystem` | `{handedness:'right', up:'Y', horizontal:'X', depth:'Z', rotationUnit:'degrees', rotationOrder:'XYZ', pivot:'bottom-center-before-rotation'}` |
| `workspace` | `{id: 'a'\|'b', label}`，当前编辑与导出的方案 |
| `appearance` | `{theme}`，共享主题：`atelier` / `obsidian` / `blueprint` |
| `view` | `{mode, cameraType, position, target, zoom}`；`mode` 为 `perspective` / `top` / `wireframe`（线框仍为 `PerspectiveCamera`） |
| `surface` | `{type, heightCm, tableId, referenceSizeCm}`；`type` 为 `model-work-surface` 或 `reference-plane`，`referenceSizeCm`（`[140,75]`）不代表真实桌板轮廓 |
| `lighting` | `{preset, intensity, warmth}`；`preset` 为 `dorm-day` / `window-side` / `dorm-night` / `desk-lamp` / `studio`，`intensity` 0.5–1.5，`warmth` -100–100 |
| `objects` / `drawers` / `doors` | 当前方案的对象、抽屉及柜门状态数组（无对应机构时为空数组） |
| `placement` | 当前方案的二维平面投影与选中物品专属检查（见下文） |
| `collision` | 全场景 / 最近路径提醒；含 `enabled:true`、`mode:'warn'`、`method:'per-part-obb'`、`blocked:false`、`detected`、`kind`、`message`、`objectId`、`part` |

### `objects[]`、`drawers[]`、`doors[]` 与 `collision`

| `objects[]` 字段 | 含义 |
| --- | --- |
| `id` / `name` / `sourceFile` | 会话 ID、显示名与来源标识；`sourceFile` 不保证与 `dist/assets/` 文件名一致，拆出的椅子带 `#chair` 后缀 |
| `role` | `'item'` 或 `'table'` |
| `position` / `rotation` / `rotationOrder` | 根节点世界坐标、度数旋转与 `'XYZ'`（`position` 不是世界包围盒中心） |
| `scale` | 外层归一化根节点缩放，含导入/校准比例；不包含已烘焙进几何的预处理，不能统一视为原始 GLB 米转厘米系数 |
| `dimensionsCm` | 校准基准旋转前局部 `[宽X, 高Y, 深Z]`，不随柜门/抽屉开合实时重算，不等于床框标称尺寸或底座占地 |
| `worldBoundsCm` | 当前姿态世界轴对齐包围盒 `{min:[x,y,z], max:[x,y,z]}` |
| `grounded` / `surfaceY` | 是否贴合支撑面、支撑面高度或 `null`（可能为桌面、地面或抽屉） |
| `calibrated` / `locked` / `demo` | 是否已实物校准、是否固定资产、是否内置示例 |
| `storage` | `null` 或 `{drawerId}`；收纳后坐标与 `worldBoundsCm` 仍以世界坐标系表示 |
| `modelOrientation` | 归一化前的朝向修正四元数 `[x,y,z,w]`（与用户旋转独立）；无修正包装时为 `null` |
| `referenceSize` | `{category, index, estimated: true}` 或 `null`，仅表示参考值而非实测校准 |

- `drawers[]` 包含 `id`、`name`、`opening`（`0–1`）、`travelCm`、`interiorCm: {min, max}` 与 `dimensionsCm`；右抽屉另有 `direction: [-1, 0, 0]` 与 `estimated: true`，左抽屉沿 `+Z` 移动。`doors[]` 包含 `id`、`opening`、`angleDegrees`。
- `collision` 的 `kind` 可为 `'overlap'` / `'floor'` / `'capacity'` / `'path'` / `null`；所有碰撞与收纳超限均为只读警告（`blocked: false`），不会回退或锁定用户变换。

### `placement`（边界环 `rings` vs 碰撞警告与估算边界）

| `placement` 字段 | 含义 |
| --- | --- |
| `method` | `'projected-convex-hull'`，物品占地采用保守 XZ 投影凸包 |
| `surface` / `supports` | 桌面 / 抽屉支撑面，含 `kind`、`label`、`min`、`max`、`polygon`、`estimated`；`surface` 另有 `shapeSource` 和可选的 `rings`，`supports` 另有 `id` |
| `items` | 非桌体物品数组 `{id, name, polygon, minY, maxY, scope, selected}`，轮廓点为世界 `[x, z]` |
| `selected` | 未选中时为 `null`；选中时含 `id`、`scope`、`supportKind`、`supportId` 及独立的 `boundary`、`size`、`conflict` |

- `boundary`、`size`、`conflict` 各自包含 `state`（`ok`、`warning` 或 `na`）和 `label`，`conflict` 另含 `ids`。
- **判断桌面边界**时，存在非空 `placement.surface.rings` 就按 even-odd 规则处理所有环以保留孔洞与分离区域，否则使用 `polygon`。最终判断读取 `boundary.state`。`min/max` 和 `boundary.marginCm` 仅供参考外接范围与余量。
- `shapeSource` 取值为 `named-top-mesh`、`inferred-top-mesh`、`estimated-footprint` 或 `reference-footprint`。`estimated: true` 表示几何或实物尺寸仍有估算成分。
- `scope` 区分 `desktop`、`drawer`、`floor`、`unknown` 与 `fixed`。仅边界接触或高度完全分离时不计为 `conflict`。保守凸包可能高估凹形或镂空物品的占地。
- 二维 `placement` 和全场景 `collision`（部件 OBB 与移动路径检查）各自给出提示，保持物品可自由编辑。

</details>
