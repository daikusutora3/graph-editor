# Documentation

Use the page that matches the task.

| Task                                                           | Reference                                                                          |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Use the app, import a graph, or export a diagram               | [English](../README.md), [日本語](../README.ja.md), [简体中文](../README.zh-CN.md) |
| Diagnose your checkout or start a change                       | [Development](development.md#start-a-change)                                       |
| Find the responsible code and run a focused check              | [Code and test map](development.md#code-boundaries)                                |
| Investigate and test WebMCP integration                        | [WebMCP](webmcp.md)                                                                |
| Choose tokens, surfaces, sizes, and design-system checks       | [Design system](design-system.md)                                                  |
| Build consistent controls and panels                           | [UI components](ui-components.md)                                                  |
| Change editing as TikZ, TikZ import, or its export             | [TikZ view](tikz-view.md)                                                          |
| Change canvas recovery, history, storage conflicts, or routing | [Editor consistency](editor-consistency.md)                                        |
| Rebuild Wasm or check worker fallbacks                         | [Rust/Wasm computation](rust-compute.md)                                           |
| Check responsive UI or static-export headers in a browser      | [Browser audits](../scripts/audit/README.md)                                       |
| Check repository automation boundaries                         | [Repository policy](../AGENTS.md)                                                  |

## Maintaining this documentation

Keep product instructions in the localized READMEs, shared engineering commands
in the development guide, and specialized checks beside their scripts.
Update the relevant page when behavior changes. Keep dated reports, screenshots
and benchmark results outside the source tree. Git history holds earlier versions.
Run `bun run test documentation` to check local Markdown links, repository paths,
command examples and package scripts without accessing the network.

The [code and test map](development.md#code-boundaries) keeps the next check
close to the code it covers. This follows OpenAI's
[harness engineering experience](https://openai.com/index/harness-engineering/)
with focused entry points and automated dependency checks.
[Anthropic's work on long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
motivates the setup diagnostic and reproducible handoffs. Keep instructions
specific to this project. [Gloaguen et al.](https://arxiv.org/abs/2602.11988)
found that adding repository context can increase cost without consistently
improving task success.
