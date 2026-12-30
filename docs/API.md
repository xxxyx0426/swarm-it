# API 与命令行

## 安装与首个实验

从项目根目录使用 `moon run src/cmd/swarm --target native --release --` 加子命令，或编译后用 `swarm`。Windows 本地交付包在 PowerShell 下用 `.\swarm.exe`。本仓库实测工具链是 moon 0.1.20261218、moonc 1.0.0-rc3+59b6157b9、Node.js 24.12.0。CLI 不联网。默认输出 JSON 到标准输出，错误写标准错误并以 2 退出。`--out` 不覆盖已有文件，输入文件单个上限 128 MiB。

```sh
swarm defaults
swarm generate --config examples/config/aisles.json --seed 42 --out warehouse.json
swarm run --config warehouse.json --seed 42 --algorithm coordinated --out trace.json
swarm verify --trace trace.json
swarm audit --trace trace.json
swarm train --algorithm q --episodes 80 --out q.json
swarm train --algorithm mlp --episodes 80 --out mlp.json
swarm think --trace trace.json --agent 0 --tick 10 --net mlp.json
swarm batch --seeds 40,41,42 --algorithms independent,coordinated,q,mlp --model q.json --net mlp.json --format csv
swarm stress-defaults --out limits.json
swarm stress --plan limits.json --axes loss,delay,closures --levels 0,25,50,75,100 --seeds 40,41,42 --algorithms independent,coordinated,q,mlp --model q.json --net mlp.json --out sweep.json
swarm replay --report sweep.json --seed 42 --algorithm mlp --level 100 --out selected.json
swarm audit --trace selected.json
```

`--format json|csv|both` 适用于 batch 和 stress。both 包含 report 和 csv 两个字段。传入 replay 的是单独的 JSON 报告。`--plan` 可编辑四个故障上限和 axes、levels。`--axes`、`--levels` 优先于文件。`--config` 可用 [生成配方](../examples/config/aisles.json)或[显式地图](../examples/config/passing-bay.json)，train 只接受配方。显式地图跨种子复用相同任务，变更环境和策略随机流。使用 generate 落盘后重跑请保留相同 seed。

|输入|取值|
|---|---|
|layout|aisles、crossdock、sortation、open|
|agents / waves / interval / faults|1–32 台，1–16 波，波次间隔 0–4096，封路事件 0–12。最后释放时间必须早于 horizon。|
|rows / starts|长宽 1–64 的矩形，`.` 为可走格，`#` 为墙。左上角 (0,0)，x 向右，y 向下。显式起点 1–64 个，须可走且互异。|
|jobs|1–1024 单，包含 agent、release、pickup、dropoff。按每台车的释放顺序排队，端点静态可达，取送点不同。|
|closures|最多 1024 条，cell 在 [start, until) 禁止进入，已在格内的机器人可以离开。|
|settings|radius 0–8，occlusion 布尔值，noise、loss、dropout 为 0–100 的整数百分比，radio 0–128，delay 0–32，deadlock 2–4096，horizon 1–4096。|
|随机种子|评测 0–2147483647，同一批次不可重复。CLI 每批最多 512 个种子，浏览器 50 个。训练使用 −1 到 −episodes，CLI 1–2000 回合。|

## MoonBit 扩展点

给自己的包加入 `xxxyx0426/swarm-it`、`.../warehouse`、`.../experiment`、`.../scenarios` 的本地导入。参见[可直接运行的包声明](../src/examples/policy/moon.pkg)和[完整示例](../src/examples/policy/main.mbt)。公共签名以各包的 `pkg.generated.mbti` 为准。

|层|调用与数据契约|
|---|---|
|[核心](../src/pkg.generated.mbti)|`Environment[O,A]` 由 reset(seed) 和 step(actions) 组成。`run` 每局调用工厂建立独立策略，可通过 feedback 获得 (id, obs, action, reward, nextObs, end)。状态为 Running、Completed 或 Truncated。|
|[仓库](../src/warehouse/pkg.generated.mbti)|`World::new` 校验并复制场景。`reset`、`observation(id)` 和 `observations` 给出局部数据。`act(direction, intent?)` 参加联合步进，返回观测、逐车奖励和终止。`frame`、`metrics` 仅供评估者读取。|
|[策略与实验](../src/experiment/pkg.generated.mbti)|`custom(name, make)` 的 make(id, seed) 返回单机决策函数。`paired(cases, policies)`、`stress(cases, policies, plan~)` 使用相同顺序的具象场景。规则策略为 independent 和 coordinated。标签须唯一。|
|[学习](../src/learn/pkg.generated.mbti)|`train` 和 `train_mlp` 产生权重与逐回合曲线。`trained(model)` 和 `neural(net)` 冻结评测权重。两者都不在评测时更新。|
|诊断|`record` 保留轨迹。`Trace::verify` 可额外传入自定义 policy。`audit` 重算内置策略。`StressReport::replay(level, seed, algorithm, policy?)` 重新运行指定记录，并核对终态、指标、团队回报。|
|[JS](../src/driver/commands.mbt)|`src/bridge` 的 ESM 导出 `dispatch(text)`，接收带 op 的 JSON 字符串，返回序列化的 `{ok,value}` 或 `{ok,error}`。使用 CLI 的同名字段，传对象和数组，不传路径。|

## 时序与证据

`records[t]` 保存 t 时刻的世界、局部 tiles 和收件箱。第 0 条的动作和奖励为空。`records[t+1].actions[i]` 是机器人 i 读完 t 的观测后给出的动作。结果在后一条记录的 `frame.robots[i].last` 和 `rewards[i]`。界面回报只累加至当前时刻。逐行动作重放验证一致性，无法证明文件来自某个可信作者。

`think` 用指定网络重新计算输入、隐藏层预激活、softsign 激活、五个 Q 值和对照动作。没有内置网络时需提供 `--net`。可用 `recorded` 判断是否仍有该步动作，用 `has_target` 判断是否实际需要决策。终态或空闲时页面隐藏前向结果。Q 策略的实际价值见 `tabular_q`，规则策略没有 Q 输出。网络决策取最大值，缩放展示采用 exp 近似，对 (Q−最大值)×2.5 截至 [−12,0] 后归一化。梯度 × 输入取所显示 MLP 动作价值对输入的一阶局部导数乘输入，不能解释因果。三维连线为计算可视化。

单条轨迹按 32 MiB 估算预算限制，密集通信或极长回合可能超限。此时用 batch 或 stress 汇总指标，单例录制请缩短实验或减小通信范围后重新运行并标为新条件。
