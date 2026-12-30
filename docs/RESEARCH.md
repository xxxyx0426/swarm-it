# 选题与来源

调研日期为 2026-12-30。使用 [Mooncakes](https://mooncakes.io/) 的模块与 API 页面及 GitHub 公共仓库，关键词包括 MoonBit、multi-agent、moonrl、moon-fleetplan、pogema 和 robotic-warehouse。下表是所查版本的定位，并非穷尽生态或主张首次实现。

|参考项目与许可|已解决的问题|本项目的接入点或侧重|
|---|---|---|
|[MoonFleetPlan 0.1.1](https://mooncakes.io/docs/clbbbb/moon-fleetplan%400.1.1) · [Apache-2.0](https://github.com/clbbbb/moon-fleetplan/blob/main/LICENSE)|已知地图与任务下的多车规划、临时封闭、轨迹验算和回放|局部在线决策会改变后续观测。全图离线规划如接入须单列信息权限|
|[MoonRL](https://mooncakes.io/docs/moonbitstack/moonrl) · [Apache-2.0](https://github.com/moonbitstack/moonrl)|通用 Env、VecEnv、经验缓冲区与多种深度强化学习算法|同一个世界中多个行动者的同步转移、单体奖励和通信时序，未来可另写张量适配器|
|[POGEMA](https://github.com/AIRI-Institute/pogema) · [MIT](https://github.com/AIRI-Institute/pogema/blob/main/LICENSE)|部分可观测多智能体寻路、基准与 Python 生态集成|在 MoonBit 下把动态搬运、传感器失效和延迟意图纳入可追溯实验|
|[RWARE](https://github.com/semitable/robotic-warehouse) · [MIT](https://github.com/semitable/robotic-warehouse/blob/master/LICENSE)|多机器人取送货架与协作学习|抽象为动态取送点，减少物理细节，适于检查不同信息条件的因果顺序|
|[MoonRLLab](https://github.com/liuzhiyug/MoonRLLab) · [Apache-2.0](https://github.com/liuzhiyug/MoonRLLab/blob/master/LICENSE)|离散环境、训练器、GridWorld、Q-learning 与 SARSA|用可训练基线验证多智能体协议，不复刻其算法集合|

一个可复验的需求是，在两种策略耗用随机数次数不同、到达时间也不同的情况下，研究者仍应能确认任务和外部故障相同，并且能找回第一次行动分歧。换策略、切换感知条件、用动作重演运动三步分别检验这一点。环境把尝试冲突和实际非法占位区分开。截断样本必须进入结果。

仅参考公开接口、问题定义与许可证。上述项目的代码、地图、模型、实验数据和图像均未引入，也未验证它们的性能。实现采用标准库与自行编写的合成场景。比赛依据为[十二月赛官网](https://moonbitlang.github.io/Hackathon2026/)及其链接的[赛事章程](https://bxup9uklfcb.feishu.cn/wiki/Dx4Bwd6D1i3GfHkajQCcF7SznEd)。
