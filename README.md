# Codex Worker

Antigravity 只做决策和验收，执行工作通过 MCP 交给 Codex。Codex 额度用完时，Antigravity 接着执行同一张任务卡。内置时序预测模型的实验准则。

## 包含什么

| 组件 | 作用 |
|---|---|
| 钩子 `hooks.json` + `scripts/guard.mjs` | PreToolUse 守卫。正常模式下拦住 Antigravity 写文件和跑命令 |
| 规则 `rules/AGENTS.md` | 始终生效的分工约束 |
| 技能 `dispatch-codex` | 写任务卡并派发给 Codex |
| 技能 `review-codex` | 验收 Codex 的返回 |
| 技能 `codex-fallback` | 额度用完时的降级流程 |
| 主 agent `ts-orchestrator` | 决策和调度，不改源码 |
| 子 agent `ts-executor` | 降级时按任务卡执行 |

插件**不自带 MCP 服务**。Codex 的 MCP 工具要用你自己的配置，方式见下一节。

## 配置 Codex 的 MCP 服务

两种后端任选一种。参数差别见 `skills/dispatch-codex/references/codex-tool-params.md`。

### 后端 A：codex-mcp-server（推荐）

第三方 npm 包，用 `codex exec` 驱动 Codex CLI。Codex CLI 0.169.0 没有 `mcp-server` 子命令，只能用这个。

```bash
npm install -g codex-mcp-server
```

在 `~/.gemini/config/mcp_config.json` 里加：

```json
{
  "mcpServers": {
    "codex": {
      "command": "npx",
      "args": ["-y", "codex-mcp-server"],
      "timeoutSeconds": 1800
    }
  }
}
```

Windows 上如果 `npx` 起不来，改成绝对路径：

```json
{
  "mcpServers": {
    "codex": {
      "command": "D:\\path\\to\\node.exe",
      "args": ["C:\\Users\\<用户名>\\AppData\\Roaming\\npm\\node_modules\\codex-mcp-server\\dist\\index.js"],
      "timeoutSeconds": 1800
    }
  }
}
```

### 后端 B：官方 codex mcp-server

先运行 `codex --help`，确认子命令里有 `mcp-server`。有的话：

```json
{
  "mcpServers": {
    "codex": {
      "command": "codex",
      "args": ["mcp-server"],
      "timeoutSeconds": 1800
    }
  }
}
```

## 前置条件

1. 本机已安装 Codex CLI，并且已经运行过 `codex login`。
2. Codex 的 MCP 服务已经按上一节配好。
3. 本机有 Node.js。守卫脚本用它运行。

## 安装

在插件目录的上一级运行：

```bash
agy plugin validate --strict ./codex-worker
agy plugin install ./codex-worker
agy plugin list
```

也可以从 GitHub 直接装：

```bash
agy plugin install https://github.com/<owner>/antigravity-codex-worker
```

或者把整个 `codex-worker` 文件夹复制到下面任一位置：

- 全局：`~/.gemini/config/plugins/codex-worker/`
- 仅当前项目：`<项目根目录>/.agents/plugins/codex-worker/`

## 在项目里启用守卫

守卫默认不生效。这样插件装到全局也不会影响你的其他项目。

在时序项目的根目录建一个文件 `.agents/codex-worker.json`：

```json
{ "mode": "normal" }
```

有了这个文件，守卫才在这个项目里生效。Antigravity 第一次派发任务时会自动创建它，你也可以手动建。

## 守卫的行为

| 模式 | 写 `.agents/` 下的文件 | 写其他文件 | 跑命令 |
|---|---|---|---|
| normal | 放行 | 拒绝 | 拒绝 |
| fallback | 放行 | 放行，`runs/` 下已存在的文件要确认 | 不可逆命令拒绝，删除和装依赖要确认 |

降级模式下被直接拒绝的命令：`rm -rf`、`git reset --hard`、`git clean -f`、`git push --force`、`mkfs`、`dd if=`。

需要用户确认的命令：`rm`、`mv`、`git checkout --`、`git restore`、各类 `install`。

切换模式只改 `.agents/codex-worker.json` 里的 `mode`。改成 `fallback` 后，Antigravity 才能自己动手。

## 使用

安装后，在时序项目里直接描述需求，Antigravity 会按规则派发给 Codex。也可以手动调用：

- `/dispatch-codex`：派发任务
- `/review-codex`：验收结果
- `/codex-fallback`：切换到 Antigravity 自己执行

想用决策型 agent，在 agent 选择器里选 `ts-orchestrator`，或在命令行运行 `agy --agent ts-orchestrator`。

## 目录

```
codex-worker/
├── plugin.json
├── hooks.json
├── scripts/guard.mjs
├── rules/AGENTS.md
├── agents/ts-orchestrator.md
├── agents/ts-executor.md
└── skills/
    ├── dispatch-codex/  (含 references/ 检查表、参数说明、记录模板)
    ├── review-codex/
    └── codex-fallback/
```

## 需要注意

- **两种后端的参数不一样**：`codex-mcp-server` 用 `workingDirectory`、`sessionId`、`fullAuto`。官方接口用 `cwd`、`threadId`、`approval-policy`。派发前看工具列表判断。
- **续聊时参数不生效**：`codex-mcp-server` 续聊时 `sandbox`、`fullAuto`、`workingDirectory` 不生效，这是 Codex CLI 的限制。所以关键约束要写进任务卡正文。
- **超时**：`timeoutSeconds` 建议 1800 秒。训练时间更长时自行调大。
- **守卫的正则不是完整的命令解析**：`rm -rf` 这类模式靠正则匹配，绕过写法（例如用变量拼命令）拦不住。它是防误操作的护栏，不是安全边界。
- **守卫只在 Antigravity 一侧生效**：Codex 自己的权限由 `sandbox` 和 `fullAuto` 控制，和这个钩子无关。
- **Codex 的版本差异**：官方 `codex mcp-server` 接口被 OpenAI 标为实验性。`codex-mcp-server` 是第三方包，参数来自它 1.4.10 版的工具定义。升级后都可能变。
