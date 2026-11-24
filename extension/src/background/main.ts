import * as DeepSeek from '@/shared/deepseek';
import { loadSettings } from '@/shared/chrome';
import type {
  AiSettings,
  CandidateItem,
  ChatMessage,
  FormField,
  PageRaw,
} from '@/shared/types';
import { MSG } from '@/shared/types';

interface BackgroundRequest {
  type?: string;
  utterance?: string;
  scope?: string;
  candidates?: CandidateItem[];
  history?: ChatMessage[];
  pageSummary?: PageRaw;
  messages?: ChatMessage[];
  tools?: unknown[];
  fields?: FormField[];
  today?: string;
  analysis?: Record<string, unknown>;
  payload?: Record<string, unknown>;
}

chrome.runtime.onMessage.addListener((
  message: BackgroundRequest,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: Record<string, unknown>) => void,
) => {
  if (!message || !message.type) return false;

  if (message.type === MSG.openOptions) {
    chrome.runtime
      .openOptionsPage()
      .then(() => sendResponse({ ok: true }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '打不开设置页' }));
    return true;
  }

  if (message.type === MSG.getSettings) {
    loadSettings()
      .then((settings: AiSettings) =>
        sendResponse({
          ok: true,
          settings: {
            provider: settings.provider,
            baseUrl: settings.baseUrl,
            model: settings.model,
            enabled: settings.enabled,
            hasKey: Boolean(settings.apiKey),
            workflowKeywords: settings.workflowKeywords,
            menuKeywords: settings.menuKeywords,
            todoKeywords: settings.todoKeywords,
          },
        }),
      )
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '读取设置失败' }));
    return true;
  }

  if (message.type === MSG.aiDecide) {
    loadSettings()
      .then((settings) =>
        DeepSeek.decide(settings, message.utterance, message.scope, message.candidates),
      )
      .then((content: string) => sendResponse({ ok: true, content }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '模型调用失败' }));
    return true;
  }

  if (message.type === MSG.aiChat) {
    loadSettings()
      .then((settings) =>
        DeepSeek.chat(settings, message.utterance, message.history, message.pageSummary),
      )
      .then((content: string) => sendResponse({ ok: true, content }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '对话失败' }));
    return true;
  }

  if (message.type === MSG.aiToolsTurn) {
    loadSettings()
      .then((settings) => DeepSeek.toolsTurn(settings, message.messages, message.tools))
      .then((assistantMessage: ChatMessage) => sendResponse({ ok: true, message: assistantMessage }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '工具对话失败' }));
    return true;
  }

  if (message.type === MSG.aiFillForm) {
    loadSettings()
      .then((settings) =>
        DeepSeek.fillForm(
          settings,
          message.utterance,
          message.fields,
          message.today,
          message.analysis,
        ),
      )
      .then((content: string) => sendResponse({ ok: true, content }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '填表推理失败' }));
    return true;
  }

  if (message.type === MSG.aiReflect) {
    loadSettings()
      .then((settings) => DeepSeek.reflect(settings, message.payload))
      .then((content: string) => sendResponse({ ok: true, content }))
      .catch((error: Error) => sendResponse({ ok: false, message: (error instanceof Error ? error.message : String(error)) || '反思失败' }));
    return true;
  }

  return false;
});