# DeskVerse Studio

DeskVerse Studio 是一款在浏览器中运行的三维桌搭工作台。导入 GLB 模型，按厘米校准尺寸，在三维视口或二维平面图中摆放物品，对比 A/B 方案，再导出布局或高清效果图。

> [!IMPORTANT]
> **场景不会自动保存。** 刷新或关闭页面会清空 A/B 方案、会话自定义资产库、屏幕媒体和撤销历史。布局 JSON **不内嵌模型文件**，自定义模型需保留原始 `.glb` 并在导入布局时与 JSON 一起选中。

## 快速启动

在仓库根目录运行以下命令。需要 **Python 3.9 或更新版本**，无需安装第三方 Python 包。建议使用开启硬件加速的 Chrome 或 Edge。

| 平台 | 启动方式 |
| --- | --- |
| Windows | 双击 [`启动_Windows.bat`](启动_Windows.bat)，或运行 `py start.py` |
| macOS / Linux | 运行 `python3 start.py` |

启动后打开 <http://127.0.0.1:8000>，按 `Ctrl+C` 停止服务。端口被占用时可追加 `--port 8002`，不想自动打开浏览器时追加 `--no-browser`。

> [!NOTE]
> [`dist/`](dist/) 同时是前端源码和交付目录，无需构建或安装 npm 依赖。Three.js、模型解码器与简体中文 OCR 资源均随仓库交付，基础摆放与尺寸图识别可离线使用。请通过 HTTP 打开页面，不要双击 `dist/index.html`。

[`start.py`](start.py) 只在 `127.0.0.1` 提供服务，同一仓库目录只能运行一个实例。若另用静态 HTTP 服务部署前端，除 `dist/` 外还需将仓库的 `models/` 下的 GLB 映射到 `/models/`，否则资产库和桌搭预设无法完整加载。静态托管不提供照片建模接口；本机代理也不适合直接作为公网服务。

## 使用工作台

1. **选好起点。** 首次打开自动载入实木床桌柜、独立椅子和显示器。左栏可导入「官方默认桌搭」（20 个对象）或「联想默认桌搭」（16 个对象）；两者都只替换当前方案，并可撤销。
2. **添加物品。** 左栏「模型资产库」有 43 张内置卡片，其中固定桌柜仅供查看。联想专区提供 11 款显示器、9 份笔记本模型和 5 款鼠标，支持搜索与筛选。也可拖入 `.glb` 或点击「导入本地 GLB」。更换桌柜使用「替换当前桌子 GLB」，导入失败不会移除旧桌。
3. **校准尺寸并摆放。** 在右侧调整宽 X、高 Y、深 Z 和模型朝向。支持等比缩放、恢复导入尺寸、参考规格、手工录入多规格和商品尺寸图 OCR（PNG / JPG / WebP，最大 20 MiB）。参考值和 OCR 结果需核对实物。开启吸附后，平移、旋转与缩放步长分别为 1 cm、15° 和 0.05。
4. **检查布局。** 在三维视口或右侧二维图编辑；二维图只改变 X/Z，保持高度。越界、尺寸和重叠分别提示，碰撞不会回退操作。已启用贴合的物品手动调高或调低时会解除贴合。
5. **对比并导出。** 首次切到方案 B 时复制方案 A。之后两套方案独立保留物品、校准、家具与收纳状态、尺寸图和撤销历史；主题、灯光与相机视角为共享设置。通过顶部「导出布局」或「效果图」保存结果。

| 功能 | 使用方式 |
| --- | --- |
| 家具与收纳 | 在「家具」页操作柜门、四个抽屉和椅子。开抽屉自动开门，关门先收回抽屉。抽屉打开至少一半可收纳物品，物品随抽屉移动。右侧托盘内腔为估算尺寸。 |
| 视角、主题与灯光 | 可切换三维自由视角、透视网格和可编辑的正交俯视。「观察与坐姿」提供距离、地板辅助网格与坐姿预览。另有三套界面主题和五种光照预设，可调亮度与冷暖。 |
| 屏幕媒体 | 默认显示器、联想专区的显示器和笔记本及数码外设中的笔记本支持播放、暂停、声音和进度控制。可选本地视频或照片，也可恢复默认壁纸或静音循环的演示视频。 |
| 效果图 | 导出 16:9 PNG（1080p、2K 或 4K）。默认使用当前视角，也可选正面、左前方、右前方或正交俯视。导出沿用场景光照，隐藏编辑辅助标记。 |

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
| 当前方案 | JSON 保存模型来源、变换、校准、朝向、家具开合、收纳、商品规格及预览设置。不保存撤销历史和尺寸图原图；A/B 需分别导出。 |
| 屏幕媒体 | 两套方案分别保留会话内的媒体和进度。重新导入布局后，受支持的设备会播放内置演示，不恢复本地媒体。 |
| 主题偏好与侧栏宽度 | 保存在当前浏览器中。 |

通过顶部「导入布局」选择 JSON，内置模型会从仓库资产恢复。若页面提示缺少自定义模型，请在同一次文件选择中选中 JSON 和对应的原始 GLB；遇到同名模型时，按提示使用指定文件名的副本。缺少或损坏资源时保留原场景；不支持旧的 Base64 内嵌布局。

导入 JSON 或内置预设只替换当前方案的场景，不按文件中的 A/B 标记切换。文件中保存的主题、灯光和视角会覆盖共享预览设置，因此另一方案的视图也会反映这些设置。撤销只恢复场景，不还原共享预览。

## 可选：Rodin 照片建模

新建「照片生成 GLB」任务需要联网、本机代理和可用的 Rodin API Key。基础摆放、尺寸图 OCR 和本机任务查找不需要密钥。

> [!WARNING]
> 新建任务会把选中的照片上传至 Rodin，并消耗账户额度。提交前请核对照片与计费确认，不要将 API Key 或任务订阅凭据加入 Git。

1. **配置密钥。** 在「照片生成 GLB」→「配置自己的 Rodin API Key」粘贴密钥，点击「本次启用」。密钥仅保存在本机服务进程内存，重启后失效。长期使用可运行 `python3 scripts/configure-rodin.py`（Windows 用 `py`）写入被 Git 忽略的 `.env`，或设置 `RODIN_API_KEY` 后重启服务。`scripts/check-rodin.py` 可查询密钥状态和余额，不上传照片或创建任务。
2. **提交照片。** 同一次任务选择同一物品的 1–5 张 PNG、JPG 或 WebP，单张不超过 20 MiB，合计不超过 40 MiB。模型就绪后可放入场景或下载原始 GLB。
3. **找回任务。** 刷新后页面不会恢复任务列表。重新选中内容和顺序相同的照片，点击「查找本机任务」，无需上传到 Rodin 或付费。任务记录和下载的 GLB 保存在 `.deskverse/`。推进在途任务需启动本机代理：有密钥指纹的任务需要提交时使用的 Rodin 密钥，旧任务若无指纹则使用当前配置的密钥。已下载的 GLB 不需要原密钥。提交结果不明时，请先到 Rodin 控制台核对，页面不会自动重发。

<details>
<summary>Rodin 本机接口</summary>

先 `GET /api/generation/config` 读取 `csrf`；所有 POST 请求都需设置 `X-DeskVerse-Token: <csrf>` 和 `Content-Type: application/json`。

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

Windows 若没有 `python3` 命令，后端测试使用 `py -B -m unittest discover -s tests -p 'test_*.py'`。按 [协作规则](AGENTS.md) 使用独立分支和 PR。

浏览器验收脚本位于 `scripts/check-*-ui.mjs`。先启动本机服务，用 `DESKVERSE_URL` 指定实际地址（脚本默认端口有 8000 和 8002 两种）。脚本使用 Chrome；在隔离环境安装 Playwright，将 `PLAYWRIGHT_MODULE` 指向其模块入口。家具、抽屉和照片建模脚本还需 `pngjs`，可通过 `PNGJS_MODULE` 指定模块入口。

| 路径 | 内容 |
| --- | --- |
| `dist/` | 前端源码、默认场景、布局预设、缩略图和浏览器运行依赖 |
| `models/` | 内置资产库的分类模型文件和参考尺寸图 |
| `start.py`、`rodin_service.py` | 本机 HTTP 服务和可选的照片建模代理 |
| `scripts/`、`tests/` | 依赖整理、资源工具和功能验证 |

单个 GLB 上限为 **80 MiB**，场景不设累计硬上限；左栏统计 GLB 文件体积，不代表实际内存或显存。支持内嵌几何和贴图的 glTF 2.0 GLB，不加载外部资源，不播放骨骼动画。摆放检查是几何辅助，不能作为承重、人体工学或安全认证。

随附的第三方许可：[Three.js](dist/vendor/three/LICENSE)、[Tesseract.js](dist/vendor/ocr/LICENSE.tesseract.js)、[Tesseract.js-core](dist/vendor/ocr/LICENSE.tesseract.js-core)、[简体中文识别数据](dist/vendor/ocr/LICENSE.tessdata_fast)。整理本地依赖用 `npm run vendor` 与 `npm run vendor:ocr`，不要手改 `dist/vendor/`。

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

- `setTransform` 校验规则：`position` / `rotation` 各项绝对值 `<= 100000`，`scale` 各项 `> 0` 且 `<= 100000`。合法输入固定返回 `{accepted: true, collision}`，发生重叠仍保留变换；传入不存在的 ID、固定资产、非法数值或在加载/二维拖动期间调用将抛出异常。
- 修改 `position[1]` (Y) 且未显式传入 `grounded` 时自动解除贴面（`grounded = false`）；传入 `scale` 会清除 `calibrated` 与 `referenceSizeIndex`。
- 加载或二维拖动未结束时，`importFiles` 直接返回而不执行，`setTransform` 不排队重试。
- `deskverse:change` 在物品编辑、导入、删除、撤销 / 重做和切换方案时派发；`detail` 与 `getState()` 结构相同。导出的 JSON 另有 `models` 来源索引和商品规格字段。纯视角变化不保证触发事件，读取镜头时请调用 `getState().view`。接口不提供独立的相机或导出修改方法。

### 坐标系统与顶层状态

`schemaVersion: 1`，`units: 'cm'`；右手坐标系（Y 向上、X 左右、Z 前后），旋转单位 `degrees`、顺序 `XYZ`，根节点 `pivot` 约定为旋转前底部中心（`bottom-center-before-rotation`）。工作面 `Y = 0` 与桌柜总高（如 210 cm）不同；无桌子时的初始参考桌面为 `X ∈ [-70, 70]`、`Z ∈ [-37.5, 37.5]`，不可将其当作真实桌板轮廓。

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

- `boundary` / `size` / `conflict` 均包含 `{state: 'ok'|'warning'|'na', label}`，`conflict` 另含 `ids` 列表。
- **判断桌面边界**：存在非空 `placement.surface.rings` 时按 even-odd 规则处理所有环，以保留孔洞与分离区域；否则回退到 `polygon`，参考桌面和估算桌面只提供该轮廓。`min/max` 和 `boundary.marginCm` 只反映外接范围或内腔余量，不能代替最终的 `boundary.state`。
- **`shapeSource` 与 `estimated`**：`shapeSource` 取值为 `'named-top-mesh'` / `'inferred-top-mesh'` / `'estimated-footprint'` / `'reference-footprint'`。`estimated: true` 表示存在几何估算或未校准的不确定性；模型轮廓真实不代表现实物理尺寸已确认。
- **`scope` 与冲突边界**：`scope` 区分 `'desktop'`、`'drawer'`、`'floor'`、`'unknown'` 与 `'fixed'`。仅边界接触或垂直完全分离不计为 `conflict`；由于物品使用保守凸包，凹形或镂空物品可能误报重叠。`placement` 的二维占地与全场景三维 `collision`（`per-part-obb` + 移动路径扫掠）相互独立，互不阻塞编辑。

</details>
