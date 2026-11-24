import * as Intent from '@/shared/intent';
import * as FormFill from '@/shared/formfill';
import * as Habits from '@/shared/habits';
import * as TaskPlan from '@/shared/taskplan';
import * as FillLock from '@/shared/fill-lock';
import type {
  ChatAction,
  ChatMessage,
  FillMap,
  PageRaw,
  RunResult,
  ToolResult,
} from '@/shared/types';
import { MSG } from '@/shared/types';

type UtteranceOptions = { history?: ChatMessage[] };

type ExecuteOptions = {
  runId?: number | null;
  history?: ChatMessage[];
  analysis?: PlanAnalysis | null;
  goal?: string;
  openQuery?: string;
};

type PlanAnalysis = {
  reply?: string;
  summary?: Record<string, unknown> | null;
  form?: FillMap;
};

type ReplanResult = {
  reply: string;
  steps: ChatAction[];
  analysis: PlanAnalysis;
};

type HabitsSaveResult = {
  ok?: boolean;
  runId?: unknown;
  steps?: ChatAction[];
};

function asRunId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

import {
  delay,
  visibleDialogs,
} from '@/shared/dom';
import {
  listBlockingDialogs,
  listConfirmClosePrompts,
  ensureDialogsClosedForNavigation,
  resetCloseOnce,
} from '@/shared/dialog-dismiss';
import { openAndFill } from './leave-flow';
import {
  openWorkflowByUtterance,
  aiOpenWorkflow,
  openMenuByUtterance,
  openCandidate,
} from './navigation';
import {
  applyListFilter,
  normalizeFilterKeyword,
  waitForListPageReady,
  clickUiByLabel,
} from './list-filter';
import { approveTodo } from './todo-approve';
import { askDeepSeekChat } from './ai-chat';
import { runNativeToolLoop } from './tool-loop';

export async function executeChatAction(
  action: ChatAction,
  utterance?: string,
  options?: ExecuteOptions,
): Promise<RunResult> {
  const opts = options || {};
  const speech = utterance || '';
  const type = action && action.type ? action.type : 'none';
  const query = (action && action.query) || speech;

  if (type === 'none') {
    return { status: 'chat', message: '', choices: [] };
  }

  // 模型显式关窗：关表单 → 确认关闭，不提交。
  if (type === 'close_dialog') {
    const closed = await ensureDialogsClosedForNavigation();
    if (closed && !listBlockingDialogs().length && !listConfirmClosePrompts().length) {
      return { status: 'closed', message: '已关闭流程弹窗（未提交任何内容）。', choices: [] };
    }
    if (listConfirmClosePrompts().length) {
      return {
        status: 'error',
        message: '已点取消，但确认关闭弹窗还在。请再说一次「关掉弹窗」，或手动点确定。',
        choices: [],
      };
    }
    return {
      status: 'error',
      message: '没能关掉流程弹窗。请手动点取消/关闭后再试，或再说一次「关掉弹窗」。',
      choices: [],
    };
  }

  // 只有明确离开当前表单时才关窗。打开/回填流程本身不在这里关，避免和回填打架。
  const leavesCurrentForm = [
    'open_menu',
    'open_todo',
    'approve_todo',
  ].includes(type);
  if (leavesCurrentForm) {
    const closed = await ensureDialogsClosedForNavigation();
    if (!closed && (listBlockingDialogs().length || listConfirmClosePrompts().length)) {
      return {
        status: 'error',
        message: '表单弹窗还开着，先关掉再进入其他页面。可再说「关掉弹窗」或「打开首页」。',
        choices: [],
      };
    }
  }

  if (type === 'open_and_fill' || type === 'leave.open_fill' || type === 'form.open_fill') {
    return openAndFill(speech, {
      goal: type === 'leave.open_fill' ? 'leave.open_fill' : 'open_and_fill',
      openQuery: query,
      analysis: opts.analysis || null,
    });
  }
  if (type === 'open_workflow') {
    // 优先用纠正后的 action.query；若仍空则回退用户原话，避免模型乱指流程名
    const openQuery = String(query || speech || '').trim() || speech;
    let opened: RunResult = await openWorkflowByUtterance(openQuery);
    if (opened.status === 'none') {
      // 模型 query 仍没命中时，再用用户原话重试一次
      if (openQuery !== speech) {
        opened = await openWorkflowByUtterance(speech);
      }
    }
    if (opened.status === 'none') {
      const aiOpened = await aiOpenWorkflow(speech);
      if (aiOpened) opened = aiOpened;
    }
    return {
      ...opened,
      choices: (opened.choices || opened.matches || []) as RunResult['choices'],
    };
  }
  if (type === 'open_menu') {
    const opened: RunResult = await openMenuByUtterance(query || speech);
    if (opened && opened.status === 'open') await waitForListPageReady(10000);
    return { ...opened, choices: opened.choices || [] };
  }
  if (type === 'approve_todo') {
    return approveTodo(query || speech, opts.analysis);
  }
  if (type === 'open_todo') {
    const opened = await openCandidate({
      type: 'todo',
      id: 'todo:entry',
      title: '我的待办',
    });
    if (opened && opened.status === 'open') {
      // 等列表页就绪，再给下一步通用筛选
      await waitForListPageReady(10000);
    }
    return { ...opened, choices: [] };
  }
  if (type === 'filter_list') {
    return applyListFilter(normalizeFilterKeyword(query, speech), speech);
  }
  if (type === 'click_ui') {
    const clickLabel = String(query || '').replace(/\s+/g, '');
    // 「取消/关闭」已由 intent 归一成 close_dialog；这里不再为普通点击抢先整窗关掉
    const isFooterClose = /^(取消|关闭)$/.test(clickLabel);
    if (
      !isFooterClose
      && listBlockingDialogs().length
      && !FillLock.isFormFillActive()
      && !/草稿|确定|确认|保存|查询|搜索|重置|新建/.test(clickLabel)
    ) {
      // 点击侧栏/页面其它控件前，挡路表单先关
      const closed = await ensureDialogsClosedForNavigation();
      if (!closed && listBlockingDialogs().length) {
        return {
          status: 'error',
          message: '表单弹窗挡着，点不到。请先说「关掉弹窗」。',
          choices: [],
        };
      }
    }
    return clickUiByLabel(query || '', speech);
  }
  if (type === 'panel_minimize') {
    return {
      status: 'panel',
      message: '已最小化流程助手。',
      panelAction: 'minimize',
      choices: [],
    };
  }
  return { status: 'chat', message: '', choices: [] };
}

/** 只采页面原文快照；摘要字段由 DeepSeek 自行设定 */
export function collectPageRaw(): PageRaw {
  const dialogs = visibleDialogs();
  const blocking = listBlockingDialogs();
  const confirms = listConfirmClosePrompts();
  const dialogText = dialogs
    .map((el) => String(el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 1500);
  const visibleText = String(document.body && document.body.innerText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000);
  return {
    title: document.title || '',
    url: location.href || '',
    hash: location.hash || '',
    path: location.pathname || '',
    hasDialog: dialogs.length > 0,
    hasBlockingDialog: blocking.length > 0,
    blockingDialogCount: blocking.length,
    hasConfirmClose: confirms.length > 0,
    dialogText: dialogText || '',
    visibleText,
  };
}

export function stepLooksFailed(result?: RunResult | ToolResult | null) {
  if (!result) return true;
  return result.status === 'error' || result.status === 'none' || result.status === 'disabled';
}

/** tool loop 事后入库：把已执行步骤从 pending 刷成 done/failed */
export async function syncExecutedStepsToHabits(
  runId: number | null | undefined,
  stepResults?: Array<{ action: ChatAction; result: RunResult | ToolResult }>,
) {
  if (!runId || !Habits || !Array.isArray(stepResults) || !stepResults.length) return;
  try {
    await Habits.startTaskRun(runId);
  } catch {
    // 汇报失败不影响页面结果
  }
  for (let i = 0; i < stepResults.length; i += 1) {
    const row = stepResults[i] || {};
    const result = row.result || {};
    const blocked = result.status === 'choose' || result.status === 'login' || TaskPlan.isHardStop(result);
    const failed = blocked || stepLooksFailed(result);
    const isLast = i === stepResults.length - 1 || failed;
    try {
      await Habits.reportStep(
        runId,
        i + 1,
        failed ? 'failed' : 'done',
        result.message || '',
        isLast,
      );
    } catch {
      // ignore
    }
    if (failed) break;
  }
}

export async function replanRemaining(
  utterance: string,
  failedAction?: ChatAction,
  errorMessage?: string,
  history?: ChatMessage[],
  pageRaw?: PageRaw | null,
): Promise<ReplanResult> {
  const failed = failedAction || { type: '', query: '' };
  const response = await chrome.runtime.sendMessage({
    type: MSG.aiChat,
    utterance: [
      `原任务：${utterance}`,
      `刚失败的步骤：${failed.type || ''} ${failed.query || ''}`.trim(),
      `失败原因：${errorMessage || '未知'}`,
      '请只规划还没做完的步骤，不要重复已成功的步骤，不要点击提交。',
      pageRaw && pageRaw.hasBlockingDialog
        ? '当前有挡路流程弹窗：需要换页时先 close_dialog，再 open_menu/open_todo/open_workflow。'
        : '',
      pageRaw && pageRaw.hasConfirmClose
        ? '确认关闭弹窗还在：优先再执行一次 close_dialog。'
        : '',
    ].filter(Boolean).join('\n'),
    history: Array.isArray(history) ? history : [],
    pageSummary: pageRaw || null,
  });
  if (!response || !response.ok) {
    throw new Error((response && response.message) || '重新规划失败');
  }
  const raw = String(response.content || '').trim();
  let parsed;
  try {
    parsed = Intent.parseModelJson(raw);
  } catch {
    parsed = { reply: raw, actions: [] };
  }
  const chat = Intent.sanitizeChatAction(parsed, utterance);
  const summary = chat.summary && typeof chat.summary === 'object' ? chat.summary : null;
  return {
    reply: chat.reply || '',
    steps: TaskPlan.cleanPlanSteps(chat.actions),
    analysis: {
      reply: chat.reply || '',
      summary,
      form: FormFill.fillsFromSummary(summary),
    },
  };
}

export async function executeChatActions(
  actions: ChatAction[],
  utterance?: string,
  options?: ExecuteOptions,
): Promise<RunResult> {
  const opts = options || {};
  const runId = opts.runId;
  const history = Array.isArray(opts.history) ? opts.history : [];
  let analysis: PlanAnalysis | null = opts.analysis || null;
  const list = Array.isArray(actions) && actions.length
    ? actions
    : [{ type: 'none', query: '' }];
  let queue = TaskPlan.cleanPlanSteps(list);
  const stepMessages: string[] = [];
  let last: RunResult = { status: 'chat', message: '', choices: [] };
  let executed = 0;
  let replans = 0;
  let sameRetries = 0;

  if (runId && Habits) {
    Habits.startTaskRun(runId).catch(() => {});
  }

  while (queue.length && executed < TaskPlan.MAX_EXEC_STEPS) {
    const action = queue.shift();
    if (!action) break;
    const seq = action.seq != null ? Number(action.seq) : executed + 1;
    executed += 1;

    if (runId && Habits) {
      Habits.reportStep(runId, seq, 'running', '', false).catch(() => {});
    }

    last = await executeChatAction(action, utterance || '', { analysis });

    const blocked = last.status === 'choose' || last.status === 'login' || TaskPlan.isHardStop(last);
    if (stepLooksFailed(last) && !blocked && TaskPlan.shouldRetrySameStep(last, sameRetries)) {
      sameRetries += 1;
      queue.unshift(action);
      if (last && last.message) stepMessages.push(`重试：${last.message}`);
      continue;
    }
    if (stepLooksFailed(last) && !blocked) {
      sameRetries = 0;
      let replacement: ChatAction[] = [];
      let replanReply = '';
      if (replans < TaskPlan.MAX_REPLANS) {
        try {
          const planned = await replanRemaining(
            utterance || '',
            action,
            last.message || last.status,
            history,
            collectPageRaw(),
          );
          replacement = planned.steps || [];
          replanReply = planned.reply || '';
          if (planned.analysis && (planned.analysis.summary || (planned.analysis.form && Object.keys(planned.analysis.form).length))) {
            analysis = planned.analysis;
          }
        } catch {
          replacement = [];
        }
        if (runId && Habits) {
          const stored = await Habits.replanTask(runId, {
            failedSeq: seq,
            lastError: last.message || last.status,
            pageSummary: collectPageRaw(),
            history,
            steps: replacement,
          });
          if (stored && Array.isArray(stored.steps) && stored.steps.length) {
            replacement = stored.steps;
          }
          if (!replanReply && stored && stored.reply) replanReply = stored.reply;
        }
      }
      const decision = TaskPlan.queueAfterFailure(replacement, replans);
      if (runId && Habits) {
        await Habits.reportStep(runId, seq, 'failed', last.message || '', decision.stop);
      }
      if (last && last.message) stepMessages.push(last.message);
      if (!decision.stop) {
        replans += 1;
        queue = decision.queue;
        stepMessages.push(replanReply ? `重新规划：${replanReply}` : '已按新计划继续。');
        continue;
      }
      break;
    }

    if (last && last.message) stepMessages.push(last.message);

    const stepStatus = blocked ? 'failed' : 'done';
    const isLast = queue.length === 0 || stepStatus === 'failed';
    if (runId && Habits) {
      Habits.reportStep(runId, seq, stepStatus, last.message || '', isLast).catch(() => {});
    }

    sameRetries = 0;
    if (stepStatus === 'failed') break;
    if (queue.length && ['open_todo', 'open_menu', 'open_workflow'].includes(action.type)) {
      await delay(2000);
    }
  }

  if (!stepMessages.length && last.status === 'chat') {
    return last;
  }
  return {
    ...last,
    message: stepMessages.join('\n'),
    stepMessages,
    choices: last.choices || [],
    runId: runId || null,
  };
}

export function formatChatResult(reply: string, exec?: RunResult) {
  const lines = [`助手：${reply || ''}`];
  if (exec && exec.runId) {
    lines.push(`任务 #${exec.runId}`);
  }
  const steps = exec && Array.isArray(exec.stepMessages) && exec.stepMessages.length
    ? exec.stepMessages
    : (exec && exec.message ? [exec.message] : []);
  if (steps.length) {
    lines.push('', '执行：');
    steps.forEach((item, index) => {
      lines.push(`${index + 1}. ${item}`);
    });
  }
  return lines.join('\n');
}

export function filterActionableSteps(actions: ChatAction[]) {
  return (actions || []).filter((item) => item && item.type && item.type !== 'none');
}

/**
 * 对话框主路径：优先 DeepSeek 原生 tool calling；失败再退 JSON actions / Nest。
 */
export async function planAndRunUtterance(utterance: string, options?: UtteranceOptions): Promise<RunResult> {
  resetCloseOnce();
  let reply = '';
  let actions: ChatAction[] = [];
  let runId: number | null = null;
  let plannedVia = 'extension';
  const history = options && Array.isArray(options.history) ? options.history : [];
  const pageRaw = collectPageRaw();
  let pageSummary = pageRaw;
  let chatOk = false;
  let chatError = '';
  let analysis: PlanAnalysis | null = null;

  const horizon = TaskPlan.classifyTaskHorizon(utterance);

  // 长期任务只规划不立刻执行，跳过会动页面的 tool loop
  // 1) 即时任务：原生 function calling（边规划边执行）
  if (!horizon.durable) {
    try {
      const toolRun = await runNativeToolLoop(utterance, { history, analysis: null }, {
        executeChatAction,
        collectPageRaw,
      });
      reply = toolRun.reply || '';
      actions = Array.isArray(toolRun.actions) ? toolRun.actions : [];
      plannedVia = toolRun.plannedVia || 'extension-tools';
      chatOk = true;
      analysis = { reply, form: {} };

      if (Habits && actions.length) {
        try {
          const saved = await Habits.saveTaskPlan(utterance, reply, actions);
          const savedId = saved && saved.ok ? asRunId(saved.runId) : null;
          if (savedId) {
            runId = savedId;
            await syncExecutedStepsToHabits(runId, toolRun.stepResults || []);
          }
        } catch {
          runId = null;
        }
      }

      const last = toolRun.lastResult || {};
      return {
        status: toolRun.status || (actions.length ? 'ok' : 'chat'),
        message: formatChatResult(reply, {
          status: toolRun.status,
          stepMessages: toolRun.stepMessages,
          message: last.message || '',
          runId,
        }),
        reply,
        action: actions[0] || { type: 'none', query: '' },
        actions,
        plannedVia,
        choices: toolRun.choices || [],
        stepMessages: toolRun.stepMessages || [],
        requiredReady: toolRun.requiredReady,
        missing: toolRun.missing || [],
        missingTitles: toolRun.missingTitles || [],
        filled: toolRun.filled || {},
        runId: runId || null,
      };
    } catch (error) {
      chatError = error && (error instanceof Error ? error.message : String(error)) ? String((error instanceof Error ? error.message : String(error))) : '工具对话失败';
      reply = '';
      actions = [];
      chatOk = false;
    }
  }

  // 2) JSON actions 兜底
  try {
    const chat = await askDeepSeekChat(utterance, history, pageRaw);
    reply = chat.reply || '';
    actions = chat.actions && chat.actions.length ? chat.actions : [chat.action];
    analysis = {
      reply,
      summary: chat.summary && typeof chat.summary === 'object' ? chat.summary : null,
      form: FormFill.fillsFromSummary(chat.summary),
    };
    if (chat.summary && typeof chat.summary === 'object') {
      pageSummary = { ...pageSummary, ...chat.summary };
    }
    plannedVia = 'extension';
    chatOk = true;
  } catch (error) {
    const jsonErr = error && (error instanceof Error ? error.message : String(error)) ? String((error instanceof Error ? error.message : String(error))) : '对话失败';
    chatError = chatError ? `${chatError}；JSON：${jsonErr}` : jsonErr;
    if (!chatOk) {
      reply = '';
      actions = [];
    }
  }

  // 3) Nest 规划兜底
  if (!chatOk && Habits) {
    try {
      const planned = await Habits.planTask(utterance, { history, pageSummary });
      if (planned && planned.ok) {
        reply = planned.reply || reply;
        runId = asRunId(planned.runId);
        plannedVia = 'server';
        if (Array.isArray(planned.steps) && planned.steps.length) {
          actions = planned.steps.map((step: ChatAction & { seq?: number }) => ({
            type: step.type,
            query: step.query || '',
            seq: step.seq,
          }));
        } else {
          actions = [];
        }
        chatOk = true;
      }
    } catch (error) {
      if (!reply) {
        const nestMsg = error && (error instanceof Error ? error.message : String(error)) ? String((error instanceof Error ? error.message : String(error))) : '规划失败';
        throw new Error(chatError ? `${chatError}；Nest：${nestMsg}` : nestMsg);
      }
    }
  }

  if (!chatOk && !reply) {
    throw new Error(
      chatError
        || 'DeepSeek 对话失败。请检查扩展选项里的 API Key，并重新加载扩展。',
    );
  }

  let actionable = filterActionableSteps(actions);
  if (horizon.durable) {
    const remembered: ChatAction[] = actionable.length
      ? actionable
      : [{ type: 'open_todo', query: '我的待办' }];
    let savedId: number | null = null;
    if (Habits) {
      try {
        const saved = await Habits.saveTaskPlan(utterance, reply, remembered, horizon);
        if (saved && saved.ok) savedId = asRunId(saved.runId);
      } catch {
        savedId = null;
      }
    }
    const note = savedId
      ? `已记为长期任务 #${savedId}。${horizon.waitNote}。下次打开助手会继续查看。`
      : `这句话要事后再做。${horizon.waitNote}。当前没能写入任务库，请确认工号和 Nest 已启动。`;
    return {
      status: 'chat',
      message: `助手：${reply || '好的。'}\n\n${note}`,
      reply: reply || '好的。',
      action: remembered[0],
      actions: remembered,
      plannedVia,
      choices: [],
      runId: savedId,
    };
  }

  if (!actionable.length) {
    return {
      status: 'chat',
      message: `助手：${reply || '请再说清楚一点。'}`,
      reply: reply || '请再说清楚一点。',
      action: { type: 'none', query: '' },
      actions: [],
      plannedVia,
      choices: [],
      runId: runId || null,
    };
  }

  if (!runId && Habits && actionable.length) {
    const pending = Habits.saveTaskPlan(utterance, reply, actionable).catch(() => null);
    const saved = await Promise.race([
      pending,
      new Promise<HabitsSaveResult | null>((resolve) => setTimeout(() => resolve(null), 400)),
    ]) as HabitsSaveResult | null;
    const raceId = saved && saved.ok ? asRunId(saved.runId) : null;
    if (saved && raceId) {
      runId = raceId;
      if (Array.isArray(saved.steps) && saved.steps.length) {
        actionable = saved.steps.map((step) => ({
          type: step.type,
          query: step.query || '',
          seq: step.seq,
        }));
      }
      plannedVia = 'extension+server';
    }
  }

  const exec = await executeChatActions(actionable, utterance, { runId, history, analysis });
  return {
    ...exec,
    status: exec.status === 'chat' ? 'chat' : exec.status,
    message: formatChatResult(reply, exec),
    reply,
    action: actionable[0] || { type: 'none', query: '' },
    actions: actionable,
    plannedVia,
    choices: exec.choices || [],
    requiredReady: exec.requiredReady,
    missing: exec.missing || [],
    missingTitles: exec.missingTitles || [],
    filled: exec.filled || {},
    runId: exec.runId || runId,
  };
}
