# 橙光星河 · 给然然的圣诞树

一棵种在浏览器里的橙色粒子圣诞树。树脚下是缓缓旋转的橙金星河；点一颗星，写一张会发光的贺卡，再从银河里随机捞起一封别人留下的信。

> 已有 **？** 个椰蓉为 domi 点亮星星，你愿意一起为然然点亮这片星空吗？
>
> 页面里的「？」会变成实时人数：每个浏览器第一次点亮时计一位，重复写贺卡不会重复计数。

**在线体验**：<https://christieho2006.github.io/for-ranran/>  
**GitHub 仓库**：<https://github.com/christieho2006/for-ranran>

![橙光星河桌面预览](docs/preview-desktop.jpg)

![双光团入场：两团光从树脚两侧反向环绕上升，沿途落下的粒子逐渐长成圣诞树](docs/preview-intro.jpg)

<p align="center"><img src="docs/preview-mobile.jpg" width="270" alt="橙光星河手机竖屏预览" /></p>

| 树上的贺卡小挂件 | 让祝福在夜空绽放 |
| :---: | :---: |
| <img src="docs/preview-lanterns.jpg" alt="树上的星芒、铃铛、雪花、糖果和蝴蝶结挂件" /> | <img src="docs/preview-firework.jpg" alt="祝福语变成夜空中的粒子文字烟花" /> |

<p align="center">
  <img src="docs/preview-poster.jpg" width="300" alt="可保存的雪夜小屋星愿卡，含贺卡、点亮人数和二维码" />
  <img src="docs/preview-poster-sheep.jpg" width="300" alt="可保存的福气小羊星愿卡，含贺卡、点亮人数和二维码" />
</p>

| domi的礼物 | 随时间换色的夜空 |
| :---: | :---: |
| <img src="docs/preview-gift.jpg" alt="点击 domi的礼物后，流星雨和星屑雨中出现给椰蓉的祝福" /> | <img src="docs/preview-night.jpg" alt="随本地时间变成深夜蓝调的银河与橙色圣诞树" /> |

![小羊形态：三视图圆润的小羊，羊毛上开满金色祝福花与贺卡挂饰](docs/preview-sheep-morph.jpg)

![小羊的三个视角：侧面、旋转后的正面、旋转后的背面](docs/preview-sheep-turns.jpg)

![迷你羊固定在小羊正面左侧：侧面隐藏、正面在左、另一侧可见、背面隐藏](docs/preview-sheep-mini-angle-sync.jpg)

## 有什么

- **橙色粒子圣诞树**：约 9.2 万颗星屑组成的圆锥树身、四股金色灯带、树梢星芒与银河星盘；WebGL + Three.js 实时渲染，带轻量 Bloom，无任何外部图片或 3D 模型。
- **双光团螺旋入场**：两团暖光从树脚两侧出发，反向绕着圣诞树飞升 4.25 圈；它们沿途抛下的粒子在原位落定、逐渐长成整棵树，最后两团光在树梢汇成一枚亮星。入场约 6 秒，可点右上角「跳过入场」、轻点星空跳过；`prefers-reduced-motion` 时会直接显示完整圣诞树。
- **树上的贺卡小挂件**：每张共享贺卡都会变成树上的一个小挂件：星芒、铃铛、雪花、糖果或蝴蝶结。写卡时可以自己挑一个；位置只由贺卡 id 决定，不随刷新改变。桌面端悬停时轻轻放大，点击小星直接读那封信；手机端点按也能打开。切到小羊形态后，挂件会飞到羊毛上缩成小纹样，仍然可以点开读信。没有挂件字段的旧贺卡会默认显示成星芒。
- **domi的礼物**：点「domi的礼物」，密集的流星雨从右向左划过，夜空同时落下满屏星屑，随后文字慢慢浮现：「To my椰蓉：收下这片星空，名为永恒礼物。我珍爱你们，和星光一样真切。」
- **小羊形态（圣诞树 ⇄ 羊）**：点「小羊形态」，树顶星先闪两下，光从树脚扫到顶部；星爆后树冠粒子化成暖白雪片落下，被底部的圆形涡流卷成几团羊毛球，再拼出一只参考图里的小羊。身体不是光滑圆球，而是**三视图重建的云朵状羊毛**：侧面剪影决定 x/y，正面与背面剪影逐行取重合区域决定 z 深度和粒子密度；转动时正面会出现双卷角、耳朵和脸，背面会出现对称羊角、背花纹和尾球，而不是把侧面简单拉宽。正面、背面不仅用各自剪影，还使用从对应小图取样的颜色，眼鼻等对比细节会分配更多粒子。**头部是单独的白色圆润锥形**：头顶更窄、往颈部略放宽，侧看不到身体和羊角宽度的一半，正面也明显更窄。红橙螺旋羊角、松石绿与鎏金环带、抬起的口鼻和琥珀眼、彩绘花瓣与绣球尾巴都来自原图。最后羊头轻轻抬起并呼吸。再点「回到圣诞树」不是所有粒子一起旋转炸开：羊毛先抖一下，随后只有羊毛沿螺旋上升；腿、羊角、眼睛各走自己的路径，最后从下往上点亮。全程约 4 秒。`prefers-reduced-motion` 下直接切换形态。
- **小羊身上的祝福可视化**：前 239 个点亮星星的人会在羊的羊毛上开出一朵金色四瓣小花，越多人花越密；花从胸口向外依次长出来。每张贺卡还会变成可点开的纹样小挂饰，落在自己的羊毛位置上，悬停会放大，点它依然能读信。小羊形态下文案会说明「金色小花是点亮的人」，让祝福一眼可见。
- **第 200 位彩蛋**：从 199 变成 200 的那位椰蓉会看到弹窗「恭喜你是第200个椰蓉为然然送出祝福，解锁小彩蛋。你的祝福将单独作为一只迷你羊出现」。小羊成形的同时，会多出一只和小羊同角度的迷你羊，它固定在小羊三维空间的正面左侧：正面看它就在主羊左边，从一侧绕过去能看到，从另一侧和背面会被主羊遮住；侧面、正面、背面的颜色仍与主羊同步。手机端会缩小。
- **第 240 位起的五角星**：从第 240 个人开始，新增祝福不再长成小花，而是变成小羊脚边的金色五角星；第 n 个人对应 n−239 颗，按黄金角环绕脚边铺开，人越多星星越密。
- **星尘涂鸦**：点「星尘涂鸦」进入画星模式，按住夜空画线，会留下会呼吸、慢慢飘散的星屑笔迹；再点「结束涂鸦」回到旋转视角。开启后拖动不会误旋转星空。
- **把祝福放成粒子烟花**：贺卡弹窗里的「让祝福绽放」会把祝福语做成两行发光粒子，先收成一个光点、再炸成文字，停留片刻后散开；最多取前 18 个字，手机竖屏也有单独排版。
- **流星送信**：点「在银河里捞一张贺卡」时，先有一颗流星划过夜空落到树梢，再把随机贺卡送到眼前；弹窗里的「再捞一张」会旋转翻面，并避免立刻重复。
- **会呼吸的夜空**：银河缓慢自转、星屑明灭、随机流星、点击星尘，还有若隐若现的落雪、流萤；树梢点亮和每次写卡/点亮还会从银河中心荡开金色涟漪。天空会跟着本地时间在晨光、白昼、暮色、深夜之间换色（页脚显示当前光线）。
- **无限旋转，放近看星**：单指拖动带惯性，可以连续旋转任意多圈；双指捏合或桌面滚轮缩放可以一路放大到粒子铺满整屏，双击空白处复位。桌面端鼠标悬停树上的小星或树梢时会出现放大与指针反馈。手机端会根据文字和按钮的位置自动把树放在画面中央，并为按钮留出空间。
- **打字写贺卡**：名字选填，180 字以内；边写边预览，三张信纸可选，写完后以「打字机」节奏展开。支持表单校验、长度计数与 16 字署名上限。
- **随机捞一张别人的贺卡**：从所有已共享的来信里随机挑一张，可继续换一张；「不再看这张」只在当前浏览器隐藏，不会删掉别人的信。
- **共享点亮人数**：无需注册。每张贺卡或「只点亮一颗星」都会以签名公开事件写入公共 Nostr 中继；所有访客从同一批中继读取，所以人数和贺卡是真正共享的。
- **专属星愿卡**：点「保存专属星愿卡」会在浏览器里生成一张 1080 宽的竖版 PNG。可在「雪夜小屋」和「福气小羊」两张红色金边背景之间切换，上面都保留贺卡正文、日期、点亮人数以及可扫码回到网站的二维码；可直接保存或手机长按图片保存。
- **弱网也不丢心意**：写好的贺卡先写入本机 outbox，网络不通时先显示为本地星河来信，下次打开页面自动重试送达。
- **银河音乐盒**：右上角「声音」用 Web Audio 合成轻柔和弦与铃音，默认关闭，不会自动播放；打开后会出现 ♪ 按钮，可以在「星海微风」「雪夜铃音」「午夜八音盒」三首曲目间切换。每次点亮仍会响一声按五声音阶递进的钟琴。
- **分享**：优先调用系统分享面板，否则复制带当前人数的分享文案与链接。
- **小彩蛋**：连点树梢 3 下会落下一场心形星雨；依次按下 `ranran` 会飘起金色雪花（在输入框里打字不会触发）；还有专属的数字「星愿编号」。
- **可访问性与动效偏好**：语义化按钮与表单、键盘可操作、焦点样式、`prefers-reduced-motion` 时会收敛动效。已通过 axe 核心 WCAG A/AA 自动检查（首页、写卡、来信、星愿卡、domi的礼物等界面）。

## 小玩法速查

| 想做什么 | 怎么玩 |
| --- | --- |
| 读树上的信 | 悬停/点按树上的金色小星；或者点「在银河里捞一张贺卡」随机抽一封 |
| 换一张 / 换一个心情 | 弹窗内「再捞一张」会旋转翻面；「不再看这张」只影响当前浏览器 |
| 选一个树上的挂件 | 写贺卡时在「再选一个挂在树上的小挂件」里挑星芒 / 铃铛 / 雪花 / 糖果 / 蝴蝶结 |
| 看 domi的礼物 | 点「domi的礼物」，等流星雨和星屑落下，再看慢慢浮现的祝福 |
| 看小羊形态 | 点「小羊形态」，等树梢星爆、落雪聚成羊毛；再点「回到圣诞树」让羊毛螺旋飞回去 |
| 看羊身上的祝福 | 小羊成形后，点亮人数会变成羊毛上的金色小花；点羊身上的贺卡挂饰能读信 |
| 画一条星尘 | 点「星尘涂鸦」，按住夜空画线；再点「结束涂鸦」退出 |
| 切换音乐盒 | 打开声音后，点右上角 ♪ 切换「星海微风 / 雪夜铃音 / 午夜八音盒」 |
| 看不同时间的光 | 页面会随本地时间自动切换晨光 / 白昼 / 暮色 / 深夜，页脚能看到当前光线 |
| 让祝福发光 | 打开任意一张贺卡，点「让祝福绽放」 |
| 换个角度看树 | 拖动可无限旋转，滚轮或捏合可放大到满屏粒子，双击空白复位 |
| 保存 / 分享贺卡 | 贺卡弹窗 →「保存专属星愿卡」→ 选「雪夜小屋 / 福气小羊」→ 保存图片 |
| 隐藏彩蛋 | 连点树梢 3 下；或不在输入框里依次按下 `ranran` |

## 贺卡存在哪里？

没有自建数据库，也没有需要暴露在浏览器里的服务端密钥。

1. 每个浏览器在本地生成一个随机密钥，并把它保存在 `localStorage`；同一个浏览器的后续访问沿用同一个身份。
2. 贺卡和「点亮」事件用这个密钥签名，发布到 `src/store.js` 里的公共 Nostr 中继（`kind: 30078`，自定义 campaign 标签）。
3. 页面读取同名 campaign 标签的全部事件，按 `pubkey` 去重统计点亮人数；同一人写多张贺卡只计一位。
4. 读取与发布事件都经过大小、campaign、payload 与长度校验；内容只以 `textContent` 渲染，不解析用户 HTML。

**请把贺卡当作公开明信片**：文案会出现在公共中继上，任何拿到链接的人都能捞到。请不要写电话、地址等隐私信息。`不再看这张` 仅对当前浏览器生效，并不是全站删除/举报。

想要一个全新的空星河，把 `src/lib/star-events.js` 里的 `CAMPAIGN_TAG` 换成新字符串即可，旧事件不会再被读取。想换成自己的中继，改 `src/store.js` 的 `PRIMARY_RELAYS` / `EXTRA_RELAYS`。

## 本地运行

需要 Node.js 22+（CI 使用 Node 22）。

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

本机调试时可以用 `?campaign=domi-reran-star-e2e-<任意后缀>` 把读写隔离到测试星河（这个覆盖只允许 `localhost` / `127.0.0.1`，线上会忽略）。

## 部署到 GitHub Pages

仓库已经包含 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)。把代码推到 `main` 分支后：

1. 进入仓库 **Settings → Pages**，把 **Source** 设为 **GitHub Actions**（或运行一次 `gh api --method POST repos/<owner>/<repo>/pages -f build_type=workflow`）。
2. `Deploy to GitHub Pages` workflow 会执行 `npm ci`、`npm test`、`npm run build` 并发布 `dist/`。
3. 在 Actions 或 Pages 设置里拿到最终地址。

构建使用相对资源路径（`vite.config.js` 的 `base: './'`），放在 `<用户名>.github.io/<仓库名>/` 也能正常加载。

## 想改成自己的故事

- 文案、署名与「椰蓉 / domi / 然然」：直接改 `index.html` 的 Hero 与弹窗文字；`src/main.js` 里有分享文案。
- 颜色、粒子数量、树形、入场轨迹与摄像机安全区：`src/scene.js` 顶部的调色板、`INTRO_DURATION` / `INTRO_TURNS` 与 `clusterAt` / `emissionForTreePoint` / `#fitMobileCamera`。
- 贺卡挂件、流萤、银河涟漪、树的位置与手势/缩放阈值：`src/scene.js` 里的 `setCardLanterns`、`createOrnamentTextures`、`setDoodleMode`、`#bindEvents` 与 `resize`。
- 祝福粒子烟花、流星送信、心形星雨、domi的礼物星屑雨与涂鸦：`src/fx.js` 里的 `textFirework`、`deliverStar`、`heartBurst`、`meteorShower`、`giftRain`、`doodleSegment`。
- 小羊形态：`src/lib/sheep-cloud.js` 是从 `docs/reference-sheep.jpg` 三视图重建的 40,090 点云（`tools/build_sheep_cloud.py` 可重新生成）；侧视剪影给 x/y，正面/背面剪影的逐行重合区域给 z 深度，并附两套正面/背面取样颜色。`src/scene.js` 的 `uSheepView` / `viewBlend` 按旋转角切换颜色，`sheepMorph` 顶点着色器负责蓄力、落雪、羊毛球、羊形定格、抖毛与分类回树。另有 480 个长在羊毛上的祝福锚点与 600 个脚边星位。
- 羊身祝福：`setBlessingCount()` / `#animateBlessings()` / `createBlessingBloomTexture()` 在 `src/scene.js`；`setCardLanterns()` 同时保存树上的挂件位置和羊身上的锚点。`renderState()` 每次收到存储快照时把 `litCount` 同步给 `scene.setBlessingCount()`。
- 第 200 位弹窗与第 240 位起的星星：`src/main.js` 的 `queueMilestoneDialog()` 只在本次提交把 `litCount` 从 199 跨到 200 时弹出；`src/scene.js` 的 `#animateBlessingGifts()` 负责 200 位迷你羊与从 240 起递增的五角星（`createFivePointStarTexture`、`sheepStarGroup`）。弹窗样式在 `src/style.css` 的 `.milestone`。
- 挂件选项在 `src/lib/star-events.js` 的 `ORNAMENTS`；时间光线在 `src/lib/time-mood.js`；音乐盒曲目在 `src/audio.js`；礼物文案在 `index.html` 的 `giftDialog`。
- 星愿卡版式与二维码：`src/lib/wish-poster.js`。
- 每张信纸的配色：`src/style.css` 里的 `.wish-card--amber` / `--peach` / `--cream`。
- 只想要一个完全静态的页面：把 `StarStore` 替换成你的 API 或 `localStorage` 实现即可，界面只依赖它返回的 `cards` / `litCount` / `sync`。

## 技术栈与文件

- [Vite](https://vite.dev/) · [Three.js](https://threejs.org/) · [nostr-tools](https://github.com/nbd-wtf/nostr-tools) · [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
- `src/scene.js`：程序化粒子、着色器、Bloom、自适应相机
- `src/store.js`：公开中继读写、签名、缓存、outbox、去重统计
- `src/lib/star-events.js`：纯函数校验、事件解析、随机抽取
- `src/lib/time-mood.js`：按本地时间切换天空光线
- `src/lib/wish-poster.js`：两款红色背景星愿卡 Canvas 与二维码
- `src/lib/sheep-cloud.js`：参考图采样的云朵羊毛点云（羊毛身体、头部、四肢、琥珀眼、彩绘花瓣、羊角、绣球尾巴）
- `tools/build_sheep_cloud.py` / `docs/reference-sheep.jpg`：从三视图用 GrabCut 求剪影、语义分组和正背面逐行深度，并生成带视角颜色的点云、480 个祝福锚点
- `src/fx.js`：星屑、随机流星、祝福文字烟花、流星送信、心形星雨、domi的礼物流星雨与星屑雨、星尘涂鸦；`src/audio.js`：可选的 Web Audio 环境声与三首音乐盒曲目
- `src/main.js` / `src/style.css`：界面、弹窗、无障碍与响应式
- `tests/`：Node 原生测试，覆盖校验、挂件、解析、随机抽取、时间光线、去重、离线重试与小羊点云拓扑

## 字体与致谢

- 项目灵感来自 [zwxll/galaxy-christmas-tree](https://github.com/zwxll/galaxy-christmas-tree) 的星河粒子圣诞树。本仓库的代码、粒子造型、界面与贺卡玩法均为重新实现，没有复制原仓库的代码或素材。
- 中文字体：**Ma Shan Zheng**（已按使用字符子集化）；西文字体：**Cormorant Garamond**。二者均采用 SIL Open Font License 1.1，许可文本在 [`public/licenses/`](public/licenses/)。
- 贺卡正文、署名、粒子祝福文字与星愿卡内文统一使用系统简洁无衬线字体，避免生僻字回退到手写字体产生混排差异；Ma Shan Zheng 只用于站点标题等固定装饰文字。
- 无需任何分析脚本、广告、追踪器或第三方运行时 CDN。

## License

[MIT](LICENSE)（字体按其自身的 OFL 许可分发）。
