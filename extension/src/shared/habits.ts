import type {
  ChatAction,
  ChatMessage,
  ChatRole,
  HabitSettings,
  PageObservation,
  TaskHorizon,
} from '@/shared/types';

interface WaromUserInfo {
  empId?: string;
  employeeId?: string;
  userId?: string;
  id?: string;
  code?: string;
  account?: string;
}

interface WaromWindow extends Window {
  __USER__?: WaromUserInfo;
  userInfo?: WaromUserInfo;
  currentUser?: WaromUserInfo;
  __INITIAL_STATE__?: { user?: WaromUserInfo };
}

interface SuggestionRow {
  id: number;
  content: string;
  waromUserId: string;
  updatedAt: string;
  basedOnEventId: number | null;
}

interface ApiFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

interface PlanTaskOptions {
  history?: ChatMessage[];
  pageSummary?: PageObservation | Record<string, unknown>;
}

interface ReplanTaskBody {
  failedSeq?: number;
  lastError?: string;
  pageSummary?: Record<string, unknown>;
  history?: ChatMessage[];
  steps?: ChatAction[];
}

  function coerceRunId(value: unknown): number | null {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function normalizeUserId(value: string | null | undefined) {
    return String(value || '').trim().slice(0, 64);
  }

  function readWaromUserIdFromPage() {
    const selectors = [
      '.user-name',
      '.username',
      '.el-dropdown .el-dropdown-link',
      '.header-user',
      '[class*="userName"]',
      '[class*="user-info"]',
    ];
    for (let i = 0; i < selectors.length; i += 1) {
      const node = document.querySelector(selectors[i]);
      const text = node && (node.getAttribute('title') || node.textContent || '');
      const cleaned = String(text).replace(/\s+/g, ' ').trim();
      // 常见：张三(10001) / 工号：10001
      const m = cleaned.match(/[（(]?\s*(\d{4,12})\s*[)）]?/) || cleaned.match(/工号[:：]?\s*(\w+)/);
      if (m) return normalizeUserId(m[1]);
      if (/^[\w.-]{3,32}$/.test(cleaned) && !/设置|刷新|提交/.test(cleaned)) {
        return normalizeUserId(cleaned);
      }
    }

    const storageKeys = ['userId', 'empId', 'employeeId', 'staffId', 'waromUserId', 'userCode'];
    for (let s = 0; s < 2; s += 1) {
      const store = s === 0 ? localStorage : sessionStorage;
      for (let k = 0; k < storageKeys.length; k += 1) {
        try {
          const raw = store.getItem(storageKeys[k]);
          if (raw && String(raw).trim()) return normalizeUserId(raw);
        } catch {
          // 忽略
        }
      }
    }

    try {
      const root = window as WaromWindow;
      const candidates = [
        root.__USER__,
        root.userInfo,
        root.currentUser,
        root.__INITIAL_STATE__ && root.__INITIAL_STATE__.user,
      ];
      for (let i = 0; i < candidates.length; i += 1) {
        const u = candidates[i];
        if (!u || typeof u !== 'object') continue;
        const id = u.empId || u.employeeId || u.userId || u.id || u.code || u.account;
        if (id) return normalizeUserId(id);
      }
    } catch {
      // 忽略
    }
    return '';
  }

  async function loadHabitSettings(): Promise<HabitSettings> {
    const defaults: HabitSettings = {
      habitBackendUrl: 'http://localhost:3000',
      habitExtensionToken: 'warom-dev-token',
      waromUserId: '',
      habitEnabled: true,
    };
    try {
      const stored = await chrome.storage.local.get(defaults);
      return { ...defaults, ...stored };
    } catch {
      return defaults;
    }
  }

  async function resolveWaromUserId() {
    const settings = await loadHabitSettings();
    if (settings.waromUserId) return normalizeUserId(settings.waromUserId);
    return readWaromUserIdFromPage();
  }

  async function apiFetch(pathname: string, options?: ApiFetchOptions): Promise<Record<string, unknown>> {
    const settings = await loadHabitSettings();
    if (!settings.habitEnabled) {
      throw new Error('习惯建议语未启用');
    }
    const base = String(settings.habitBackendUrl || '').replace(/\/$/, '');
    if (!base) {
      throw new Error('未配置习惯后端地址');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options && options.headers ? options.headers : {}),
    };
    if (settings.habitExtensionToken) {
      headers['X-Extension-Token'] = settings.habitExtensionToken;
    }
    const response = await fetch(`${base}${pathname}`, {
      method: (options && options.method) || 'GET',
      headers,
      body: options && options.body ? options.body : undefined,
    });
    if (!response.ok) {
      let detail = '';
      try {
        const payload = (await response.json()) as { message?: string; error?: string };
        detail = payload && (payload.message || payload.error) ? String(payload.message || payload.error) : '';
      } catch {
        // 忽略
      }
      throw new Error(detail || `习惯服务 ${response.status}`);
    }
    return response.json() as Promise<Record<string, unknown>>;
  }

  async function reportChat(content: string, role?: ChatRole) {
    const userId = await resolveWaromUserId();
    if (!userId) return { ok: false, skipped: true, reason: 'no-user' };
    if (!String(content || '').trim()) return { ok: false, skipped: true };
    try {
      await apiFetch('/api/events/chat', {
        method: 'POST',
        body: JSON.stringify({
          waromUserId: userId,
          content: String(content).trim().slice(0, 2000),
          role: role === 'assistant' ? 'assistant' : 'user',
        }),
      });
      return { ok: true, userId };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) || '上报失败' };
    }
  }

  async function fetchChatBoxSuggestion(refresh?: boolean) {
    const userId = await resolveWaromUserId();
    if (!userId) return { suggestion: '', skipped: true, reason: 'no-user', message: '未识别到华荣工号，请到设置里填写' };
    try {
      const q = new URLSearchParams({
        waromUserId: userId,
        ...(refresh ? { refresh: '1' } : {}),
      });
      const data = await apiFetch(`/api/suggestions/chat-box?${q.toString()}`);
      const suggestions = normalizeSuggestionRows(data && data.suggestions, data && data.suggestion);
      return {
        suggestions,
        suggestion: suggestions[0] ? suggestions[0].content : '',
        cached: Boolean(data && data.cached),
        source: data && data.source,
        message: data && data.message ? String(data.message) : '',
        userId,
      };
    } catch (error) {
      return { suggestion: '', error: (error instanceof Error ? error.message : String(error)) || '拉取失败', message: (error instanceof Error ? error.message : String(error)) || '拉取失败' };
    }
  }

  function normalizeSuggestionRows(
    raw: unknown,
    fallback?: string | unknown,
  ): SuggestionRow[] {
    const list = Array.isArray(raw) ? raw : [];
    const out: SuggestionRow[] = [];
    list.forEach((item: unknown) => {
      if (item && typeof item === 'object') {
        const row = item as Record<string, unknown>;
        const content = String(row.content || '').trim();
        const id = Number(row.id);
        if (!content || !Number.isInteger(id) || id <= 0) return;
        out.push({
          id,
          content,
          waromUserId: String(row.waromUserId || ''),
          updatedAt: String(row.updatedAt || ''),
          basedOnEventId: row.basedOnEventId == null ? null : Number(row.basedOnEventId),
        });
        return;
      }
      const content = String(item || '').trim();
      if (content) out.push({ id: 0, content, waromUserId: '', updatedAt: '', basedOnEventId: null });
    });
    if (!out.length && fallback) {
      const content = String(fallback || '').trim();
      if (content) out.push({ id: 0, content, waromUserId: '', updatedAt: '', basedOnEventId: null });
    }
    return out.slice(0, 3);
  }

  /** 按主键删除一条。请求体字段与表一致：waromUserId、id。 */
  async function removeChatBoxSuggestion(id: number | string) {
    const userId = await resolveWaromUserId();
    if (!userId) return { ok: false, message: '未识别到华荣工号，请到设置里填写' };
    try {
      const data = await apiFetch('/api/suggestions/remove', {
        method: 'POST',
        body: JSON.stringify({ waromUserId: userId, id: Number(id) }),
      });
      return { ok: true, suggestions: normalizeSuggestionRows(data && data.suggestions) };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) || '删除失败' };
    }
  }

  async function clearChatBoxSuggestions() {
    const userId = await resolveWaromUserId();
    if (!userId) return { ok: false, message: '未识别到华荣工号，请到设置里填写' };
    try {
      await apiFetch('/api/suggestions/clear', {
        method: 'POST',
        body: JSON.stringify({ waromUserId: userId }),
      });
      return { ok: true, suggestions: [] as SuggestionRow[] };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) || '删除失败' };
    }
  }

  /** DeepSeek 拆步并落库（可带对话历史与页面摘要） */
  async function planTask(utterance: string, options?: PlanTaskOptions) {
    const userId = await resolveWaromUserId();
    if (!userId) {
      return { ok: false, skipped: true, reason: 'no-user', message: '未识别到工号，请到设置里填写', runId: null, reply: '', steps: [] };
    }
    const opts = options || {};
    const history = Array.isArray(opts.history)
      ? opts.history
          .filter((item) => item && (item.role === 'user' || item.role === 'assistant'))
          .slice(-40)
          .map((item) => ({
            role: item.role,
            content: String(item.content || '').trim().slice(0, 800),
          }))
          .filter((item) => item.content)
      : [];
    const data = await apiFetch('/api/tasks/plan', {
      method: 'POST',
      body: JSON.stringify({
        waromUserId: userId,
        utterance: String(utterance || '').trim().slice(0, 2000),
        history,
        pageSummary: opts.pageSummary && typeof opts.pageSummary === 'object' ? opts.pageSummary : undefined,
      }),
    });
    return {
      ok: true,
      runId: coerceRunId(data.runId),
      reply: typeof data.reply === 'string' ? data.reply : '',
      steps: Array.isArray(data.steps) ? data.steps : [],
      userId,
    };
  }

  async function startTaskRun(runId: number | string | null | undefined) {
    if (!runId) return { ok: false };
    try {
      await apiFetch(`/api/tasks/${runId}/start`, { method: 'POST', body: '{}' });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) };
    }
  }

  async function reportStep(
    runId: number | string | null | undefined,
    seq?: number | string | null,
    status?: string,
    resultMessage?: string,
    finalizeRun?: boolean,
  ) {
    if (!runId || seq == null) return { ok: false };
    try {
      await apiFetch(`/api/tasks/${runId}/steps/${seq}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resultMessage: String(resultMessage || '').slice(0, 2000),
          finalizeRun: Boolean(finalizeRun),
        }),
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) };
    }
  }

  /** 把扩展已经拆好的步骤入库，执行时以库里的 seq 为准。 */
  async function saveTaskPlan(
    utterance: string,
    reply?: string,
    steps?: ChatAction[],
    options?: Partial<TaskHorizon>,
  ) {
    const userId = await resolveWaromUserId();
    if (!userId) {
      return { ok: false, skipped: true, reason: 'no-user', message: '未识别到工号，请到设置里填写', runId: null, reply: '', steps: [] };
    }
    const list = Array.isArray(steps) ? steps : [];
    const data = await apiFetch('/api/tasks/save', {
      method: 'POST',
      body: JSON.stringify({
        waromUserId: userId,
        utterance: String(utterance || '').trim().slice(0, 2000),
        reply: String(reply || '').slice(0, 2000),
        durable: Boolean(options && options.durable),
        recurring: Boolean(options && options.recurring),
        waitNote: String((options && options.waitNote) || '').slice(0, 200),
        steps: list.map((step) => ({
          type: step && step.type,
          query: String((step && step.query) || '').slice(0, 200),
        })),
      }),
    });
    return {
      ok: true,
      runId: coerceRunId(data.runId),
      reply: typeof data.reply === 'string' ? data.reply : (reply || ''),
      steps: Array.isArray(data.steps) ? data.steps : [],
      userId,
    };
  }

  async function listWaitingTasks() {
    const userId = await resolveWaromUserId();
    if (!userId) return { ok: false, tasks: [] };
    try {
      const data = await apiFetch(`/api/tasks/waiting?waromUserId=${encodeURIComponent(userId)}`);
      return { ok: true, tasks: data && Array.isArray(data.tasks) ? data.tasks : [] };
    } catch (error) {
      return { ok: false, tasks: [], message: (error instanceof Error ? error.message : String(error)) || '读取长期任务失败' };
    }
  }

  async function finishWaitingTask(runId: number | string | null | undefined) {
    if (!runId) return { ok: false };
    try {
      await apiFetch(`/api/tasks/${runId}/finish`, { method: 'POST', body: '{}' });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) };
    }
  }

  async function touchWaitingTask(runId: number | string | null | undefined) {
    if (!runId) return { ok: false };
    try {
      await apiFetch(`/api/tasks/${runId}/touch`, { method: 'POST', body: '{}' });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: (error instanceof Error ? error.message : String(error)) };
    }
  }

  /** 失败后用新步骤替换尚未执行的尾部。steps 为空时由服务端再规划。 */
  async function replanTask(runId: number | string | null | undefined, body?: ReplanTaskBody) {
    if (!runId) return { ok: false, steps: [] };
    const payload = body || {};
    const steps = Array.isArray(payload.steps) ? payload.steps : [];
    try {
      const data = await apiFetch(`/api/tasks/${runId}/replan`, {
        method: 'POST',
        body: JSON.stringify({
          failedSeq: payload.failedSeq,
          lastError: String(payload.lastError || '').slice(0, 1000),
          pageSummary: payload.pageSummary || {},
          history: Array.isArray(payload.history) ? payload.history.slice(-20) : [],
          steps: steps.map((step) => ({
            type: step && step.type,
            query: String((step && step.query) || '').slice(0, 200),
          })),
        }),
      });
      return {
        ok: true,
        reply: data && data.reply ? String(data.reply) : '',
        steps: data && Array.isArray(data.steps) ? data.steps : [],
      };
    } catch (error) {
      return { ok: false, steps: [], message: (error instanceof Error ? error.message : String(error)) || '重新规划失败' };
    }
  }

  /** 步骤失败后再问 DeepSeek */
  async function actOnFailedStep(
    runId: number | string | null | undefined,
    seq?: number | string | null,
    lastError?: string,
    pageSummary?: Record<string, unknown>,
    history?: ChatMessage[],
  ) {
    if (!runId || seq == null) return null;
    try {
      const prior = Array.isArray(history)
        ? history
            .filter((item) => item && (item.role === 'user' || item.role === 'assistant'))
            .slice(-20)
            .map((item) => ({
              role: item.role,
              content: String(item.content || '').trim().slice(0, 800),
            }))
            .filter((item) => item.content)
        : [];
      return await apiFetch(`/api/tasks/${runId}/steps/${seq}/act`, {
        method: 'POST',
        body: JSON.stringify({
          lastError: String(lastError || '').slice(0, 1000),
          pageSummary: pageSummary || {},
          history: prior,
        }),
      });
    } catch (error) {
      return { decision: 'ask_user', message: (error instanceof Error ? error.message : String(error)) || '补救建议失败' };
    }
  }

export {
resolveWaromUserId,
    readWaromUserIdFromPage,
    reportChat,
    fetchChatBoxSuggestion,
    removeChatBoxSuggestion,
    clearChatBoxSuggestions,
    planTask,
    saveTaskPlan,
    listWaitingTasks,
    finishWaitingTask,
    touchWaitingTask,
    replanTask,
    startTaskRun,
    reportStep,
    actOnFailedStep,
    loadHabitSettings,
};