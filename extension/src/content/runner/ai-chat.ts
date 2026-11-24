import * as Intent from '@/shared/intent';
import type { AiSettings, ChatMessage, ChatPlan, PageRaw } from '@/shared/types';
import { MSG } from '@/shared/types';
import { AGENT_TOOLS } from '@/shared/agent-tools';

export async function loadAiSettings(): Promise<AiSettings | null | undefined> {
  try {
    const settingResponse = await chrome.runtime.sendMessage({ type: MSG.getSettings });
    return settingResponse && settingResponse.settings;
  } catch {
    return null;
  }
}

type ChatHistoryTurn = Pick<ChatMessage, 'role' | 'content'>;

export async function askDeepSeekChat(
  utterance: string,
  history?: ChatHistoryTurn[],
  pageRaw?: PageRaw | null,
): Promise<ChatPlan> {
  const response = await chrome.runtime.sendMessage({
    type: MSG.aiChat,
    utterance,
    history: Array.isArray(history) ? history : [],
    pageSummary: pageRaw || null,
  });
  if (!response || !response.ok) {
    throw new Error((response && response.message) || '对话失败');
  }
  const raw = String(response.content || '').trim();
  try {
    const parsed = Intent.parseModelJson(raw);
    return Intent.sanitizeChatAction(parsed, utterance);
  } catch {
    // 模型偶尔不按 JSON 回：当普通文本回复，再用关键词纠正打开/搜索
    const plain = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return Intent.sanitizeChatAction({
      reply: plain || '模型返回格式异常，请再说一次。',
      actions: [{ type: 'none', query: '' }],
    }, utterance);
  }
}

/** 原生 tool calling 单轮：完整 messages 进，assistant message 出 */
export async function askDeepSeekToolsTurn(
  messages: ChatMessage[],
  tools: typeof AGENT_TOOLS = AGENT_TOOLS,
): Promise<ChatMessage | null> {
  const response = await chrome.runtime.sendMessage({
    type: MSG.aiToolsTurn,
    messages: Array.isArray(messages) ? messages : [],
    tools: Array.isArray(tools) ? tools : [],
  });
  if (!response || !response.ok) {
    throw new Error((response && response.message) || '工具对话失败');
  }
  return (response.message as ChatMessage | null | undefined) || null;
}