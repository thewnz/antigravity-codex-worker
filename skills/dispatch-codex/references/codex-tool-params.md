# Codex MCP 工具参数

本插件不自带 MCP 服务。Codex 的 MCP 工具由你自己的配置提供，常见的有两种后端。两种的参数不一样，派发前先看系统提示里的工具列表，判断属于哪一种。

判断方法：

- 工具列表里有 `codex-reply`，并且 `codex` 工具有 `cwd`、`approval-policy` 参数：官方 `codex mcp-server`。
- 工具列表里有 `codex`、`review`、`listSessions`，没有 `codex-reply`：`codex-mcp-server` 这个第三方包。

工具在 Antigravity 里的实际名称可能带前缀，以工具列表为准。

## 后端 A：codex-mcp-server（第三方包）

npm 包名 `codex-mcp-server`，用 `codex exec` 非交互模式驱动 Codex CLI。

工具：`codex`、`review`、`ping`、`help`、`listSessions`、`websearch`。

### codex

| 参数 | 必填 | 说明 |
|---|---|---|
| `prompt` | 是 | 任务卡全文 |
| `sessionId` | 否 | 会话 id。带上它就是续聊 |
| `resetSession` | 否 | 处理本次请求前清空会话历史 |
| `workingDirectory` | 否 | 工作根目录，对应 Codex 的 `-C` |
| `sandbox` | 否 | `read-only`、`workspace-write`、`danger-full-access` |
| `fullAuto` | 否 | 沙箱内自动执行，不弹批准提示 |
| `model` | 否 | 指定模型 |
| `reasoningEffort` | 否 | `none`、`minimal`、`low`、`medium`、`high`、`xhigh` |
| `callbackUri` | 否 | 传给 Codex 的回调地址，本项目不用 |

返回值里有 `threadId`。

### 续聊

没有单独的续聊工具。用同一个 `codex` 工具，带上 `sessionId`。

一个限制：续聊时 `sandbox`、`fullAuto`、`workingDirectory` 不生效，这是 Codex CLI 的限制。所以第一次调用就要把工作目录和沙箱设对，续聊时在 prompt 里重申约束。

### review

让 Codex 对仓库做代码审查。参数：`uncommitted`（审查工作区改动）、`base`（对比某个分支）、`commit`（审查某个提交）、`prompt`、`title`、`model`、`workingDirectory`。`uncommitted` 不能和 `prompt` 同时用。

验收时可以用它做一次独立复核。

## 后端 B：官方 codex mcp-server

需要 Codex CLI 提供 `codex mcp-server` 子命令。用 `codex --help` 确认有没有这一项。没有就用后端 A。

工具：`codex`、`codex-reply`。

### codex

| 参数 | 必填 | 说明 |
|---|---|---|
| `prompt` | 是 | 任务卡全文 |
| `cwd` | 否 | 工作目录 |
| `sandbox` | 否 | 本项目固定 `workspace-write` |
| `approval-policy` | 否 | `untrusted`、`on-request`、`never` |
| `model` | 否 | 指定模型 |
| `base-instructions` | 否 | 替换 Codex 默认指令 |
| `config` | 否 | 覆盖配置项 |
| `profile` | 否 | 使用 config.toml 里的 profile |

返回值里有 `threadId`。

### codex-reply

| 参数 | 必填 | 说明 |
|---|---|---|
| `prompt` | 是 | 返修意见或追问 |
| `threadId` | 是 | 上一次 `codex` 返回的 id |

## 沙箱和批准怎么选

本项目固定用 `workspace-write` 沙箱。写入限制在工作区内。

批准策略的差别：

- 后端 A 用 `fullAuto: true`。它在沙箱内自动执行，不弹批准提示。
- 后端 B 用 `approval-policy: never`。Codex 需要批准时会向 MCP 客户端发 `applyPatchApproval` 和 `execCommandApproval` 请求，Antigravity 是否应答官方文档没有说明。`never` 加沙箱可以避开挂起。

两种后端都不要用 `danger-full-access`。

## 其他

- 官方接口被 OpenAI 标为实验性，参数可能变动。接口说明在 `codex-rs/docs/codex_mcp_interface.md`。
- `codex-mcp-server` 是第三方包，版本 1.4.10 的参数来自它发布的工具定义。升级后参数可能变。
