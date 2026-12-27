<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./mac/Web/mark.svg"><img src="./mac/Web/mark-black.svg" width="44" height="44" alt="零一玩家"></picture> 零一</h1>

<p align="center">喊一声「零一」，或拍两下手。在同一个 Mac 应用里对话、查资料、漫游城市和制作悬屏。</p>

<p align="center"><a href="#安装">安装</a>　·　<a href="#上手">上手</a>　·　<a href="#本机资料库">本机资料库</a>　·　<a href="#开发">开发</a>　·　<a href="#来源与许可">来源与许可</a></p>

<p align="center"><img src="./assets/01/stage.jpg" width="860" alt="零一聆听时，银白与蓝紫的细线在黑底上沿涡旋舒展"></p>

> [!IMPORTANT]
> 零一 0.5.0 是 Apple Silicon Mac 上的本地语音助手。开启唤醒后，应用运行期间会使用麦克风，关闭窗口仍可通过菜单栏使用。唤醒词和拍手无法验证身份，旁人或扬声器也可能触发。公共场合请暂停唤醒。
>
> 第一次安装会下载模型。日常对话、识别、检索与语音合成都在本机完成。无需配置云端 API。应用采用本机签名，未做 Apple 公证。

## 上手

打开 **零一.app**，开机简报会依次显示本机称呼、署名、角色、资料索引和六个模块的状态。按 Esc 跳过，在「资料库」或菜单栏里可以重播。右上角的指南针打开城市漫游，双屏图标打开悬屏合成台。

<p align="center"><img src="./assets/01/briefing.jpg" width="48%" alt="示例身份与资料计数在零一标志两侧展开"> <img src="./assets/01/harbor.jpg" width="48%" alt="蓝湾夜航，沿河面飞向远处的光环"></p>

上图使用示例资料。简报读取配置，无法验证说话人的身份。开启语音回复时，简报默认播报称呼和资料总数。菜单栏里的「开机语音简报」「交互音效与环境声」可以分别关闭。

| 想做的事 | 操作 |
| --- | --- |
| 开始交谈 | 说「零一」，听到「我在」后提问，也可连说「零一，现在几点了」 |
| 用拍手开场 | 连拍两下，间隔约 0.2 至 0.6 秒，唤起纯动效。对话时再双拍可收起窗口 |
| 继续说 | 回答后可直接追问，约 14 秒没有讲话会回到待机。说「结束对话」可提前结束 |
| 看文字与来源 | 纯动效时按空格或 Esc，返回窗口查看本轮内容。输入文字时默认不朗读 |
| 换一种视觉 | 说「换个形态」，或焦点离开输入框后按 1、2、3，分别对应光丝、白描、玻璃环 |
| 城市漫游 | 说「零一，带我去雪山」，或按 ⌘G 进入蓝湾。按 T 边飞边聊，按 1、2、3 切换目的地，按 Esc 收起输入框或回到对话。[漫游指南](./mac/漫游与实拍.md) |
| 悬屏合成 | 按 ⌘I 或说「打开悬屏合成台」，导入实拍、调整透视、导出透明帧。在合成台里暂停语音唤醒，返回时恢复原设置。[拍摄指南](./mac/Studio/拍摄与合成.md) |
| 暂停与退出 | 左下角或菜单栏可暂停唤醒。⌘J 开始说话，⌘K 切换纯动效，⌘. 停止，⌘N 新建对话，⌘Q 完全退出 |

<p align="center"><img src="./assets/01/flow.jpg" width="48%" alt="白描模式检索时，细线和节点向内聚拢"> <img src="./assets/01/voice.jpg" width="48%" alt="光丝模式回答时，轨迹随语音能量展开"></p>

### 可以直接试的指令

- 「打开计算器」「打开日历」「电脑状态」「三分钟倒计时」。
- 「这次对话的临时代号是海风」→「现在几点了」→「刚才的代号是什么」。本轮约定只留在内存中，按 ⌘N 清除。
- 「记住我偏好简短中文」「你记住了什么」。可在资料库的「记忆」中移除。
- 添加本机来源后可以说「找最近三篇文章」「第二篇讲了什么」。也可以说「找最近三条视频」「第二条叫什么」「打开它」「刚才打开了什么」。

直接指令经过明确的动作匹配，只能启动支持的应用、查状态、计时、查询或打开已授权资料等。没有任意命令执行、代发消息、代付、删除原文件等能力。模型不能直接运行工具，检索资料也不会被当成操作指令。模型偶尔会答错，请对照原文。

## 安装

需要 Apple Silicon、macOS 14 或更新版本、可编译 Swift 6 的命令行工具、Git 和 [uv](https://docs.astral.sh/uv/)。请预留约 6 GB 可用空间用于模型、运行环境及安装时的临时文件。已在 Apple Silicon 的 macOS 26 环境完成构建验证。

```bash
git clone https://github.com/XiaoSiKe/01.git
cd 01
bash mac/install.sh
open "$HOME/Applications/零一.app"
```

首次启动时在系统弹窗中允许麦克风。拒绝后仍可打字，可从「系统设置 → 隐私与安全性 → 麦克风」重新授权。使用个人文档时，macOS 可能另行询问文件夹访问权限。登录时打开可以在菜单栏自行开启。

以后只需维护 `main`。用 ⌘Q 退出零一，在仓库内更新并重新安装，安装程序会在原位置替换同一应用，保留资料库、模型和偏好。若旧授权失效，请在系统设置里检查麦克风权限。

```bash
git switch main
git pull --ff-only
bash mac/install.sh
```

根目录保留了上游的 [Hermes 插件说明](./HERMES.md) 和安装脚本。零一只需运行 `mac/install.sh`。

## 本机资料库

安装后的新资料库默认为空。点「资料库 → 本机目录」，编辑 `sources.json`，保存后点「刷新」。以下路径仅为示例，需要替换成实际存在的文件。

```json
{
  "nickname": "小白",
  "byline": "行者",
  "role": "社区发起人",
  "documents": [
    {"title":"我是谁","group":"个人","path":"~/Documents/自我介绍.md"},
    {"title":"创作笔记","group":"文章","path":"~/Documents/创作笔记.txt"}
  ],
  "links": [{"title":"作品集","path":"~/Documents/作品集.pdf"}],
  "videoRoots": ["~/Movies/成片"],
  "folders": {},
  "aliases": [],
  "groups": {}
}
```

- 称呼、署名和角色均可留空。若已把本机资料目录里的「我的资料.md」按「个人」分类编入索引，也可以从首段的「本人署名」和「发起并运营」提取署名与已配置的群组角色。显式填写的字段优先。
- 只给出愿意交给本机助手的来源。UTF-8 Markdown、TXT 支持全文与语义检索，PDF 等附件和视频仅用路径与名称，不转录视频。成片按文件修改时间排序。标题和部分匹配段落可进入本机模型上下文。
- `~/Library/Application Support/零一/` 保存环境、模型、配置和 SQLite 库。索引含所选文件的正文摘录及向量，未另行加密。请勿上传该目录。移除配置条目并刷新可从当前索引中移除相应资料。
- 对话保留在当前进程里。只有明确要求记住的信息才写入额外的记忆表。应用不保存麦克风录音。锁屏时暂停收音。

## 开发

Swift 处理窗口、麦克风、菜单栏和音频播放。三个本地工作进程分别处理唤醒识别、资料检索与推理、语音合成，使用进程内管道通信。WebGL 画面显示真实的聆听、检索和语音播放状态。助手和合成台共用一个窗口。合成台只接收手动选取的文件，不能使用助手的资料库与桌面控制接口。

```bash
PY="$HOME/Library/Application Support/零一/runtime/bin/python"
"$PY" -I -B mac/models.py --verify
"$PY" -B mac/Tests/engine.py
"$PY" -B mac/Tests/clap.py
"$PY" -B mac/Tests/voice.py
"$PY" -B mac/Tests/smoke.py
checkdir="$(mktemp -d -t lingyi-check)"
swiftc -swift-version 6 mac/Sources/Journey.swift mac/Tests/OutingCheck.swift -o "$checkdir/outing"
"$checkdir/outing"
bash mac/build.sh "$checkdir/零一.app"
swift mac/Tests/SceneCheck.swift "$checkdir/零一.app/Contents/Resources/Web/index.html"
swift mac/Tests/StudioCheck.swift "$checkdir/零一.app/Contents/Resources/Studio/index.html"
```

后两项测试需要 Mac 图形桌面。它们在独立的 WebKit 窗口里运行，检查开机、资料列表、三座城市的镜头、切换与暂停，以及合成台的校准和透明帧导出。测试使用临时数据、合成语音与模拟拍手信号。真实房间的唤醒和收音效果还取决于设备与环境。若双拍不灵敏，请靠近默认麦克风，避开音乐、键盘声和过长的回声。全部 28 个模型文件的校验值见 [模型清单](./mac/models.lock.json)。

## 来源与许可

应用图标采用[零一玩家（01PLAYER）](https://club.01aiedu.com/)的正式独立标识。品牌标识的使用授权与代码许可分开管理。

本项目 Fork 自 [VIZOR Hermes Suite](https://github.com/sjq148632-ai/vizor-hermes-suite)，保留 [MIT 许可与署名](./LICENSE)。[玻璃环编译脚本](./mac/render_core.py) 从上游主题插件提取渲染器并调整材质与运动，语音识别复用 [SenseVoice 工作进程](./backend-plugins/jingzhao-voice/sensevoice_worker.py)。独立 Mac 应用、[光丝与白描](./mac/Web/field.js)、双拍控制和本机资料检索在此分支实现。上方图片截自本项目的渲染器。

模型按各自来源提供，仓库不打包权重。对话用 [Qwen3 4B Instruct 2507 · MLX](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit)，向量检索用 [BGE Small 中文](https://huggingface.co/Xenova/bge-small-zh-v1.5)，语音用 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)、[SenseVoice](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17) 与 [MeloTTS](https://github.com/myshell-ai/MeloTTS)。工具与模型遵循各自许可。
