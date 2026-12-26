# Documentation

Use the page that matches the task; there is no required reading sequence.

| Task                                                           | Reference                                                                          |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Use the app, import a graph, or export a diagram               | [English](../README.md), [日本語](../README.ja.md), [简体中文](../README.zh-CN.md) |
| Diagnose your checkout or start a change                       | [Development](development.md#start-a-change)                                       |
| Find the responsible code and run a focused check              | [Code and test map](development.md#code-boundaries)                                |
| Investigate and test WebMCP integration                        | [WebMCP](webmcp.md)                                                                |
| Choose tokens, surfaces, sizes, and design-system checks       | [Design system](design-system.md)                                                  |
| Build consistent controls and panels                           | [UI components](ui-components.md)                                                  |
| Change editing as TikZ, TikZ import, or its export             | [TikZ view](tikz-view.md)                                                          |
| Change canvas recovery, history, storage conflicts, or routing | [Editor consistency](verification/editor-consistency.md)                           |
| Check responsive UI or static-export headers in a browser      | [Browser audits](../scripts/audit/README.md)                                       |
| Check repository automation boundaries                         | [Repository policy](../AGENTS.md)                                                  |

## Historical records

These record earlier decisions and observations, not current acceptance results
or instructions to repeat every check on every task.

- [Sample card controls design QA](archive/sample-card-controls-design-qa.md)
- [Performance evaluation, October 2026](archive/performance-2026-10-04.md)
- [Redundant-code cleanup, May 2026](archive/redundant-code-cleanup-strategy-2026-05-31.md)

## Maintaining this documentation

Keep product instructions in the localized READMEs, shared engineering commands
in the development guide, and specialized checks beside their scripts. Record
completed investigations in the archive with the limits of their evidence.
Update the relevant page when its commands or behavior change.
`bun run test documentation` checks local Markdown links and command examples
in the current guides without accessing the network.

The [code and test map](development.md#code-boundaries) keeps the next check
close to the code it covers. This follows OpenAI's
[harness engineering experience](https://openai.com/index/harness-engineering/)
with focused entry points and automated dependency checks.
[Anthropic's work on long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
motivates the setup diagnostic and reproducible handoffs. Keep instructions
specific to this project. [Gloaguen et al.](https://arxiv.org/abs/2602.11988)
found that adding repository context can increase cost without consistently
improving task success.

Local agent skills live in `.agents/skills/`, which is currently Git-ignored.
The installed `vercel-react-best-practices` skill covers React/Next.js performance
work; its `SKILL.md` routes to individual rules. Local edits to that installation
are not distributed by a commit and may be replaced by an upstream update.

The organization follows the narrow triggers, task-specific reading, and explicit
completion guidance in OpenAI's
[Rethinking skills and prompts for GPT-6 Astra](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra).
Repository policy remains in [AGENTS.md](../AGENTS.md).
