# MoonRL 0.5.0 × Swarm it!

本目录是独立适配模块。用本目录的 `moon.work` 引用上两级的主模块，无需先发布。首次运行会由 MoonBit 下载 [moonbitstack/moonrl 0.5.0](https://mooncakes.io/docs/moonbitstack/moonrl%400.5.0/marl) 及其传递依赖。官方包清单的 SHA-256 为 `02c19efd7997d3ee88577ad2833605273770825b5922fa60e27cc84e78f29f8d`。使用当前工具链，可在本目录下查看 `.mooncakes/moonbitstack/moonrl/src/marl/pkg.generated.mbti`。

从完整仓库根目录运行以下命令。使用支持 `moon.work` 的 MoonBit 工具链和 Node.js 22+。首次同步需要联网，不需要手动添加依赖或安装 npm 包。

```sh
cd integrations/moonrl
moon update
moon test . --deny-warn
moon test . --target js --deny-warn
```

默认目标为 Wasm GC，第二条测试使用 JS。两者各运行 2 项测试。如果在测试开始前看到 `module was not found in the registry`，检查 `moon update` 是否成功，以及更新与测试是否共用同一 `MOON_HOME`。在仓库根目录运行的主模块测试不包括这个独立模块。

Run the commands above from the root of a full checkout. The workspace links the local Swarm it! source. Use Node.js 22+ and a MoonBit toolchain with workspace support. A fresh installation needs network access for the registry and dependencies. Both Wasm GC and JS should pass two tests each. These commands match the [Verify job](../../.github/workflows/ci.yml).

[实际可运行示例](adapter_test.mbt) 通过 MoonRL 真实泛型约束调用两个接口，再与仓库原生 step 逐项比较。[接口清单](pkg.generated.mbti) 与 [实现](adapter.mbt) 一并提供。

|接口|约定|
|---|---|
|`ParallelEnv`|固定人数；每次 `reset_all` 用构造种子重置。输入为每台一个动作索引，`step_all` 返回观测矩阵、逐车奖励、全部终止标志和全部截断标志。|
|`MultiEnv`|`num_agents/reset/step` 使用相同矩阵。单一 done 是完成或超时。|
|观测|每行前 14 项与 Swarm it! 的 MLP 特征一致，顺序见 `@learn.feature_names()`。第 15 项为有无当前目标。没有全局地图或其他机器人的私有信息。|
|动作|0 北、1 东、2 南、3 西、4 等待。该离散接口没有显式意图动作。需要发意图时，可用 `policy` 接入返回完整 `@wh.Action` 的控制器。|
|错误|`checked_step` 可抛出 `SimError`。两个 MoonRL trait 不支持抛错，错误时没有新转移，返回空数组并记录 `last_error()`。单一 done 置真以停止调用方循环。切勿把无效输入记入训练样本。|

把现有向量策略接入压测时，在 `@adapter.policy(name, make)` 的 `make(id, seed)` 中构造独立控制器，将其动作映射为 `@wh.act(...)`。传到 `@exp.stress` 后，每局按种子建立新控制器。调用者负责观察维度、动作顺序和评测冻结。其他维度的预训练权重需要对应的编码器，无法自动迁移。

The adapter implements MoonRL's synchronous ParallelEnv and MultiEnv traits. It deliberately leaves the turn-based AecEnv and training algorithms to MoonRL. Only the two environments and local policy bridge above are covered. The root CLI, benchmarks and offline lab do not import MoonRL. Its optional dependency tree is governed by the upstream packages' own licenses.
