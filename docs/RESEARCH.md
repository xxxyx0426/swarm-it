# 选题与来源

调研日期为 2026-12-30。使用 [Mooncakes](https://mooncakes.io/) 的模块与 API 页面及 GitHub 公共仓库，关键词包括 MoonBit、multi-agent、moonrl、moon-fleetplan、pogema 和 robotic-warehouse。下表是所查版本的定位，并非穷尽生态或主张首次实现。

|参考项目与许可|已解决的问题|本项目的接入点或侧重|
|---|---|---|
|[MoonGridWorld](https://www.gitlink.org.cn/hyzhyz6767/moongridworld) · 页面列有 LICENSE，未核实条款|统一环境、程序化可解地图、多种离散与多智能体任务、Q 学习和 SARSA、轨迹导出|把相同负载下的信息退化、动作拒绝、停滞恢复和逐局复算连到同一套实验过程。仅据公开项目简介与目录作对照|
|[MoonSim 0.1.2](https://mooncakes.io/docs/wcx789ll/moonsim) · Apache-2.0|确定性离散事件、排队与多智能体系统仿真|特化于同步局部决策、可训练策略的冻结评测、故障档位与相同种子的差量|
|[同名 MoonSim 0.3.1](https://mooncakes.io/docs/zlhahaha/moonsim) · Apache-2.0|确定性模拟与模型测试工具|本项目专门记录观测、意图与奖励，以支持机器人决策复盘|
|[MoonFleetPlan 0.1.1](https://mooncakes.io/docs/clbbbb/moon-fleetplan%400.1.1) · [Apache-2.0](https://github.com/clbbbb/moon-fleetplan/blob/main/LICENSE)|已知地图与任务下的多车规划、临时封闭、轨迹验算和回放|局部在线决策会改变后续观测。全图离线规划如接入须单列信息权限|
|[MoonRL 0.5.0](https://mooncakes.io/docs/moonbitstack/moonrl) · [Apache-2.0](https://github.com/moonbitstack/moonrl)|通用训练、经验缓冲区、MultiEnv、ParallelEnv、AecEnv 及多智能体方法|通过[独立适配模块](../integrations/moonrl/README.md)实现两个同步接口。沿用 MoonRL 的训练生态，提供故障计划、真实观测与轨迹审计|
|[POGEMA](https://github.com/AIRI-Institute/pogema) · [MIT](https://github.com/AIRI-Institute/pogema/blob/main/LICENSE)|部分可观测多智能体寻路、基准与 Python 生态集成|在 MoonBit 下把动态搬运、传感器失效和延迟意图纳入可追溯实验|
|[RWARE](https://github.com/semitable/robotic-warehouse) · [MIT](https://github.com/semitable/robotic-warehouse/blob/master/LICENSE)|多机器人取送货架与协作学习|抽象为动态取送点，减少物理细节，适于检查不同信息条件的因果顺序|
|[MoonRLLab](https://github.com/liuzhiyug/MoonRLLab) · [Apache-2.0](https://github.com/liuzhiyug/MoonRLLab/blob/master/LICENSE)|离散环境、训练器、GridWorld、Q-learning 与 SARSA|用可训练基线验证多智能体协议，不复刻其算法集合|

一个可复验的需求是，在两种策略耗用随机数次数不同、到达时间也不同的情况下，研究者仍应能确认任务和外部故障相同，并且能找回第一次行动分歧。换策略、切换感知条件、用动作重演运动三步分别检验这一点。环境把尝试冲突和实际非法占位区分开。截断样本必须进入结果。

Mooncakes 注册表于调研日将 moonbitstack/moonrl 最新版本列为 0.5.0。适配层直接依赖这一版本，编译与测试通过。仓库不内嵌这些参考项目的实现、地图、模型或性能数据，也没有对其性能进行横向排名。依赖的许可处理见[开源说明](../THIRD_PARTY.md)。比赛依据为[十二月赛官网](https://moonbitlang.github.io/Hackathon2026/)及其链接的[赛事章程](https://bxup9uklfcb.feishu.cn/wiki/Dx4Bwd6D1i3GfHkajQCcF7SznEd)。
