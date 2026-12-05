#!/usr/bin/env node
// Codex Worker 守卫。
// 读取 PreToolUse 事件，判断当前项目是否启用了本插件的守卫，以及处于正常模式还是降级模式。
// 任何情况下都输出合法 JSON 并以 0 退出，避免钩子崩溃影响正常工作。

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, sep, isAbsolute } from 'node:path';

const MODE_FILE = join('.agents', 'codex-worker.json');

const WRITE_TOOLS = new Set([
  'write_to_file',
  'replace_file_content',
  'multi_replace_file_content',
]);

// 降级模式下直接拒绝：不可逆的删除和破坏性 git 操作。
const DENY_PATTERNS = [
  /rm\s+-[a-z]*r[a-z]*f/i,
  /rm\s+-[a-z]*f[a-z]*r/i,
  /git\s+reset\s+--hard/i,
  /git\s+clean\s+-[a-z]*f/i,
  /git\s+push\s+.*--force/i,
  /git\s+push\s+-f\b/i,
  /mkfs/i,
  /dd\s+if=/i,
  /:\(\)\s*\{.*\}\s*;/,
];

// 降级模式下必须让用户确认。
const ASK_PATTERNS = [
  /\brm\b/i,
  /\bgit\s+checkout\s+--/i,
  /\bgit\s+restore\b/i,
  /\bmv\b/i,
  /pip\s+install/i,
  /uv\s+pip\s+install/i,
  /conda\s+install/i,
  /npm\s+install/i,
  /pnpm\s+add/i,
  /apt(-get)?\s+install/i,
  /brew\s+install/i,
];

function emit(decision, reason) {
  const out = { decision };
  if (reason) out.reason = reason;
  process.stdout.write(JSON.stringify(out));
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function insideDir(filePath, dir) {
  const f = resolve(filePath);
  const d = resolve(dir);
  return f === d || f.startsWith(d + sep);
}

function loadMode(roots) {
  for (const root of roots) {
    const p = join(root, MODE_FILE);
    if (!existsSync(p)) continue;
    try {
      const data = JSON.parse(readFileSync(p, 'utf8'));
      const mode = data && data.mode === 'fallback' ? 'fallback' : 'normal';
      return { enabled: true, mode, root, path: p };
    } catch {
      return { enabled: true, mode: 'normal', root, path: p };
    }
  }
  return { enabled: false, mode: 'normal', root: roots[0] || '', path: '' };
}

function main() {
  let input;
  try {
    input = JSON.parse(readStdin() || '{}');
  } catch {
    emit('allow');
    return;
  }

  const tool = (input.toolCall && input.toolCall.name) || '';
  const args = (input.toolCall && input.toolCall.args) || {};
  const roots = Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
  if (roots.length === 0 && typeof input.cwd === 'string') roots.push(input.cwd);

  const state = loadMode(roots);

  // 项目里没有 .agents/codex-worker.json，说明没有启用守卫，全部放行。
  if (!state.enabled) {
    emit('allow');
    return;
  }

  const root = state.root;
  const agentsDir = join(root, '.agents');
  const runsDir = join(root, 'runs');

  const target =
    args.TargetFile || args.targetFile || args.FilePath || args.filePath || '';
  const absTarget =
    target && !isAbsolute(target) ? join(root, target) : target;

  if (state.mode === 'normal') {
    if (WRITE_TOOLS.has(tool)) {
      if (absTarget && insideDir(absTarget, agentsDir)) {
        emit('allow');
        return;
      }
      emit(
        'deny',
        `当前是正常模式，执行工作交给 Codex。请调用 codex 工具派发任务卡，不要自己改 ${target || '文件'}。` +
          `只允许写 ${agentsDir} 下的记录和模式文件。Codex 额度用完时，读 codex-fallback 技能切换到降级模式。`
      );
      return;
    }
    if (tool === 'run_command') {
      emit(
        'deny',
        '当前是正常模式，不直接运行命令。请把命令写进任务卡的“验收标准”，交给 Codex 执行。' +
          'Codex 额度用完时，读 codex-fallback 技能切换到降级模式。'
      );
      return;
    }
    emit('allow');
    return;
  }

  // 降级模式：允许执行，但守住不可逆操作。
  if (WRITE_TOOLS.has(tool)) {
    if (absTarget && insideDir(absTarget, runsDir) && existsSync(absTarget)) {
      emit(
        'force_ask',
        `目标在 runs/ 目录下且已存在，旧实验产物不允许覆盖。需要用户确认。`
      );
      return;
    }
    emit('allow');
    return;
  }

  if (tool === 'run_command') {
    const cmd = String(args.CommandLine || args.command || '');
    for (const re of DENY_PATTERNS) {
      if (re.test(cmd)) {
        emit('deny', `降级模式下禁止执行不可逆命令：${cmd}`);
        return;
      }
    }
    for (const re of ASK_PATTERNS) {
      if (re.test(cmd)) {
        emit('force_ask', `降级模式下该命令需要用户确认：${cmd}`);
        return;
      }
    }
    emit('allow');
    return;
  }

  emit('allow');
}

try {
  main();
} catch (err) {
  // 兜底：脚本自身出错时放行，不阻断用户工作。
  emit('allow');
}
process.exit(0);
