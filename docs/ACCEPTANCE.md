# 十二月赛季验收清单

按[官网](https://moonbitlang.github.io/Hackathon2026/)和[赛事章程](https://bxup9uklfcb.feishu.cn/wiki/Dx4Bwd6D1i3GfHkajQCcF7SznEd)核对。最终时间节点以当期官方安排及赛事群通知为准。本页是工程检查记录，不能替代选手本人撰写的项目提案。

|检查项|可核验证据与待办|
|---|---|
|真实使用场景|策略作者接入局部控制器，实验人员量化组合故障影响，开发者定位超时回合的观测与执行分歧。|
|MoonBit 主体与原创贡献|核心库、训练、分档、统计、回放、CLI 和 JS 桥均在 src。参考范围见 [RESEARCH](RESEARCH.md)。|
|可运行与复用|双语 README、[API](API.md)、[架构图](ARCHITECTURE.md)、仓库策略与信道示例、可选 MoonRL 模块。|
|测试和 CI|本地 Wasm GC、JS、Wasm、Native 各 79 项通过。独立判定 120 局、8,006 步。浏览器实际操作覆盖四视图、40 个压测回合、复盘与导出。可选适配层 Wasm GC 和 JS 各 2 项通过。[Verify 工作流](../.github/workflows/ci.yml) 覆盖检查、构建和测试。[60e08d6 对应的远程运行](https://github.com/xxxyx0426/swarm-it/actions/runs/52968049309) 五项全部通过，包括独立 MoonRL 任务。该任务先执行 moon update，再运行两条带 --deny-warn 的测试。|
|复现与解释|[实验](BENCHMARK.md) 1,680 局逐文件再生成匹配。轨迹可审计。建议选手能现场解释同格裁决、抽样寻址、阈值恢复、模型冻结与显示值的局限。|
|开源和分发|Apache-2.0，附 NOTICE 与 Three.js MIT 文本。运行 moon package --list 可检查包内容。[公开仓库](https://github.com/xxxyx0426/swarm-it) 已可访问。Mooncakes 尚未发布，需确认命名空间、补齐 moon.mod 中的 repository 字段并验证发布后的独立安装。|
|持续公开开发|可查阅 [main 提交历史](https://github.com/xxxyx0426/swarm-it/commits/main/)和[版本记录](../CHANGELOG.md)。提交时间与首次公开时间应分别核对。后续以实际问题和改进保留 Issue、PR 及测试证据。|
|个人与报名材料|报名初审已通过。最终验收前需对照实际提交的申报书，逐项核对承诺、实现、测试与演示入口。|
|正式交付|最终验收尚待完成。以赛事群通知为准确认截止时间、提交入口和所需材料，保留验收版本的提交号、[对应 CI 结果](https://github.com/xxxyx0426/swarm-it/actions/workflows/ci.yml)及复现步骤。|

开发有 AI 辅助。当前可复现范围为合成仓储和演示信道。未接入真实机器人，未验证生产实时性。第三方策略可捕获进程中的其他数据，框架按接口隔离观测，不提供对恶意代码的安全沙箱。建议仅运行可信用户策略。
