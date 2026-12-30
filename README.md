# Swarm it!

**面向部分可观测环境的多智能体协作鲁棒性评测与决策分析平台** · MoonBit · Apache-2.0 · [English](README.en.md)

同一批搬运任务遇到通信延时、感知失真和通道封锁时，哪种策略还能交付？哪台机器人先陷入停滞？选中一条超时记录，可以复算它所在的回合，对照环境实况、机器人收到的观测与消息、决策、执行结果和奖励。

![实际运行的压力测试和失败案例](docs/media/stress.png)

## 快速开始

离线包用户直接打开 `Swarm-it.html`。使用源码时，安装 [MoonBit](https://www.moonbitlang.com/download/) 与 Node.js 22 或更新版本，在项目根目录运行以下命令。仿真库和 CLI 不需要 npm。原生目标需本机 C 编译工具链。

```sh
moon test
moon run src/examples/policy
moon run src/examples/channel
npm ci
npm run build:web
```

打开 `dist/Swarm-it.html`，推荐使用支持 WebGL 2 的 Chrome 或 Edge。首次加载在本机训练 Q 表和 MLP，随后自动运行。所有页面数据由本地 MoonBit 引擎产生，离线文件无需服务端。

1. 在“环境与传感器”设波次、间隔、感知、无线电与封路。按 1–4 切换仓储全景、路径动作、机器人视野和神经思考。空格播放，方向键单步，点击机器人切换焦点。
2. 打开“故障压测”，选一个或多个故障及上限。选择档位和种子组数，运行四策略。训练权重在整个扫档过程中固定。可导出逐局 CSV 和含权重、场景与统计量的 JSON。
3. 选择“超时未完成”或“停滞未恢复”，点击复盘。系统重算所选回合，定位至首次持续停滞、首次冲突或最后一次动作之前。复盘中可以切策略或点地图临时封路，返回时恢复原实验。
4. 在“神经思考”中区分轨迹实际动作和参考 MLP。模型按 Q 值择优。Softmax 权重只用于展示，梯度乘输入仅作局部敏感度分析。

![同一时间步的实际输入、参考网络和执行结果](docs/media/decision.png)

## 复现实验

```sh
moon run src/cmd/swarm --target native --release -- stress --seeds 40,41,42 --axes noise,delay,closures --levels 0,50,100 --format csv
moon run src/cmd/swarm --target native --release -- replay --report bench/results/aisles-combined.json --level 100 --seed 42 --algorithm coordinated --out failed.json
moon run src/cmd/swarm --target native --release -- audit --trace failed.json
npm run benchmark:check
```

命令行默认比较两个规则策略。四策略训练、冻结、回放和自定义地图见 [API 与命令行](docs/API.md)。`--out` 仅创建新文件。导入 `failed.json` 可以在四个视图里复盘。`benchmark:check` 会重新训练和运行 1,680 个回合，包括重复零档对照，并逐文件比对结果。

|最高组合故障下的平均任务完成率|独立寻路|意图协调|Q 表|MLP|
|---|---:|---:|---:|---:|
|货架通道，8 车 16 单|59.90%|60.42%|65.10%|70.83%|
|单口中转区，10 车 20 单|39.58%|44.17%|17.92%|28.33%|

每格 12 个种子，训练使用货架通道。两个场景同时改变布局、负载和时限，不能据此单独归因于地图或推断通用优劣。见 [实验口径和局限](docs/BENCHMARK.md) 与 [原始数据](bench/results/summary.csv)。

## 接入与验证

- [自定义仓库策略](src/examples/policy/main.mbt) 使用单机局部观测接入 `@exp.stress`。另一个[非仓库信道环境](src/examples/channel/main.mbt)复用通用执行器。
- [MoonRL 0.5.0 可选模块](integrations/moonrl/README.md) 实现 `ParallelEnv` 和 `MultiEnv`。
- [架构图](docs/ARCHITECTURE.md) · [同类项目对照](docs/RESEARCH.md) · [验收与发布边界](docs/ACCEPTANCE.md) · [开源说明](THIRD_PARTY.md) · [版本记录](CHANGELOG.md)。
- `npm test` 运行四目标编译和测试、原生与 JS 对照、独立运动判定和离线打包测试。另用 `python -m pip install playwright==1.66.1`、`python -m playwright install chromium`、`python tests/browser.py` 进行真实浏览器检查。本机已安装 Chrome 时可改用 `python tests/browser.py --channel chrome`。

标准地图由代码生成，样例只使用合成订单和本地训练结果。项目仍是本地候选版本。Mooncakes 源码包仅包含库、命令行、示例和说明，交互前端、独立适配模块与完整实验数据随完整源码提供。
