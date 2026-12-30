# 许可与来源

项目源码、生成地图规则及合成实验输出采用 [Apache-2.0](LICENSE)，见 [NOTICE](NOTICE)。分发时保留许可证与署名。原始代码以本仓库 Git 记录为准，开发使用了 AI 编程辅助。

|组件|角色与处理|
|---|---|
|[MoonBit core](https://github.com/moonbitlang/core) 1.0.0-rc3+59b6157b9|标准库，Apache-2.0。NOTICE 保留 International Digital Economy Academy 署名。|
|[Three.js](https://github.com/mrdoob/three.js) 0.188.0|仓库与网络渲染、OrbitControls。MIT，完整文本在 [third_party/THREE-LICENSE.txt](third_party/THREE-LICENSE.txt)。离线 HTML 嵌入 MIT、Apache-2.0 和 NOTICE。|
|[esbuild](https://github.com/evanw/esbuild) 0.28.2|构建工具，MIT。仅用于构建，没有再分发构建工具。|
|[Playwright for Python](https://github.com/microsoft/playwright-python) 1.66.1|浏览器测试工具，Apache-2.0。浏览器及测试工具需单独安装。|
|[MoonRL](https://github.com/moonbitstack/moonrl) 0.5.0|可选适配模块编译依赖，Apache-2.0。由 MoonBit 包管理器解析，上游及其传递依赖源码未随本仓库或主模块二进制分发。|

[调研对照](docs/RESEARCH.md)中的其他项目只用于对照公开功能，没有复制它们的代码、地图、模型、图标或实验结果。三维几何由本项目的 Three.js 代码生成。实验数据和截图来自本地合成场景，未使用个人论文、非公开数据或其他私有仓库材料。
