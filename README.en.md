# Swarm it!

[![Verify](https://github.com/xxxyx0426/swarm-it/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/xxxyx0426/swarm-it/actions/workflows/ci.yml)

**Robustness evaluation and decision analysis for partially observable multi-agent systems** · [中文](README.md) · [Apache-2.0](LICENSE)

Change sensor quality, message delay, packet loss and road closures while holding tasks, agent starts, seeds and learned weights fixed. Select a failed trial and reproduce the decision from its actual observation, inbox, action and next state. Warehouse transport is the first application. A small [radio channel](src/examples/channel/main.mbt) demonstrates the generic environment contract.

## Run locally

Use [MoonBit](https://www.moonbitlang.com/download/), a native C toolchain for the CLI, and Node.js 22+ for the web build. The MoonBit core has no third-party package dependencies.

```sh
git clone https://github.com/xxxyx0426/swarm-it.git
cd swarm-it
moon test
moon run src/examples/policy
moon run src/examples/channel
```

From the same directory, run a native stress sweep and build the offline lab. The first npm install requires network access.

```sh
moon run src/cmd/swarm --target native --release -- stress --seeds 40,41,42 --axes noise,delay,closures --levels 0,50,100 --format csv
npm ci
npm run build:web
```

Open `dist/Swarm-it.html` offline with a WebGL 2 browser. The Chinese UI has four views on keys 1–4. Space starts playback. Arrow keys step. Use 故障压测 to select faults and seeds, then run the four controllers. Choose 复盘 on a trial to re-run it and open the decision inspector. Import or export JSON traces using 导入轨迹 or 导出轨迹. The MLP panel distinguishes a replayed forward pass from a reference model on another controller's observations. Softmax weights are for display only.

![Offline report and trial picker](docs/media/stress.png)

## Extend and reproduce

- Start with the [custom controller](src/examples/policy/main.mbt). Each factory receives the agent ID and an independent stream seed. Only local observations go to each controller. Reuse `Environment[O,A]` to add a different world.
- The [optional MoonRL module](integrations/moonrl/README.md) implements the 0.5.0 ParallelEnv and MultiEnv traits. In `integrations/moonrl`, run `moon update` before running both strict test commands in the module guide.
- `npm test` checks four compiler targets, native/JS agreement, an independent movement oracle and the offline bundle. For browser tests install Playwright 1.66.1 and Chromium, then run `python tests/browser.py`.
- `npm run benchmark:check` retrains the two learned controllers once on the aisles recipe and reproduces 1,680 runs over seven sweeps. Zero controls repeat across sweeps. Each cell has 12 paired seeds. At maximum combined exposure, MLP completion was 70.83% on aisles and 28.33% on crossdock. The coordinated baseline reached 60.42% and 44.17%. Workloads and horizons also differ. These descriptive results do not establish general superiority.
- Replay one saved run with `moon run src/cmd/swarm --target native --release -- replay --report bench/results/aisles-combined.json --level 100 --seed 42 --algorithm coordinated --out failed.json` and import it in the lab. Output files must be new.

See [API](docs/API.md), [architecture](docs/ARCHITECTURE.md), [measurement notes](docs/BENCHMARK.md), [results](bench/results/summary.csv), [related software](docs/RESEARCH.md), [third-party notices](THIRD_PARTY.md) and [release checklist](docs/ACCEPTANCE.md).

Version 0.2.0 is available as [public source](https://github.com/xxxyx0426/swarm-it) and has yet to be published on Mooncakes. The repository includes the web app, optional adapter and synthetic benchmark data. MoonBit handles simulation, training, metrics and replay validation. Three.js renders the interactive views.
