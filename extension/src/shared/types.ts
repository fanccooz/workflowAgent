export type ChatRole = 'user' | 'assistant';

export type ChatActionType =
  | 'none'
  | 'open_and_fill'
  | 'leave.open_fill' // 兼容旧规划 / Nest
  | 'form.open_fill' // 兼容旧规划 / Nest
  | 'open_workflow'
  | 'open_menu'
  | 'open_todo'
  | 'approve_todo'
  | 'filter_list'
  | 'click_ui'
  | 'close_dialog'
  | 'panel_minimize';

export interface ChatAction {
  type: ChatActionType;
  query: string;
  seq?: number;
}

export interface ChatPlan {
  reply: string;
  action: ChatAction;
  actions: ChatAction[];
  summary?: Record<string, unknown> | null;
  mode?: 'chat' | 'task' | string;
}

export interface CandidateItem {
  type: 'workflow' | 'menu' | 'todo' | string;
  id: string;
  title: string;
  subtitle?: string;
  code?: string;
  name?: string;
  theme?: string;
  rowIndex?: string | number | null;
  DisableStatus?: number;
}

export interface WorkflowRow {
  name: string;
  code: string;
  theme?: string;
  DisableStatus?: number;
  rowIndex?: string | number | null;
}

export interface AiSettings {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
  workflowKeywords: string;
  menuKeywords: string;
  todoKeywords: string;
  habitEnabled?: boolean;
  habitBackendUrl?: string;
  habitExtensionToken?: string;
  waromUserId?: string;
  hasKey?: boolean;
}

export type FillMap = Record<string, string>;

export interface FormField {
  label: string;
  kind?: string;
  required?: boolean;
  value?: string;
  options?: string[];
}

export interface LeaveSlots {
  startDate: string;
  endDate: string;
  reason: string;
  leaveType: string;
}

export interface PageRaw {
  title?: string;
  url?: string;
  hash?: string;
  path?: string;
  hasDialog?: boolean;
  hasBlockingDialog?: boolean;
  hasConfirmClose?: boolean;
  dialogText?: string;
  visibleText?: string;
  [key: string]: unknown;
}

export interface PageObservation {
  login?: boolean;
  onWorkflowList?: boolean;
  hasRows?: boolean;
  listLoadFailed?: boolean;
  launchDialogOpen?: boolean;
  launchDialogText?: string;
  fieldCount?: number;
  fields?: FormField[];
  hash?: string;
}

export interface ToolCallFunction {
  name: string;
  arguments?: string;
}

export interface ToolCall {
  id: string;
  type?: string;
  function: ToolCallFunction;
}

export interface ChatMessage {
  role: string;
  content?: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolResult {
  ok?: boolean;
  status?: string;
  message?: string;
  choices?: CandidateItem[];
  matches?: WorkflowRow[];
  names?: string[];
  observation?: PageObservation;
  filled?: FillMap;
  fills?: FillMap;
  skipped?: string[];
  notStuck?: string[];
  missing?: string[];
  missingTitles?: string[];
  requiredReady?: boolean;
  ready?: boolean;
  fields?: FormField[];
  slots?: LeaveSlots | Record<string, string>;
  analyzedAfterOpen?: boolean;
  panelAction?: string;
  [key: string]: unknown;
}

export interface TaskHorizon {
  durable: boolean;
  recurring: boolean;
  waitNote: string;
}

export interface HabitSettings {
  habitEnabled: boolean;
  habitBackendUrl: string;
  habitExtensionToken: string;
  waromUserId: string;
}

export interface DeepSeekSettings {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  enabled?: boolean;
  provider?: string;
}

export interface RunResult {
  status: string;
  message?: string;
  choices?: CandidateItem[];
  matches?: WorkflowRow[];
  names?: string[];
  reply?: string;
  action?: ChatAction;
  actions?: ChatAction[];
  stepMessages?: string[];
  stepResults?: Array<{ action: ChatAction; result: ToolResult | RunResult }>;
  lastResult?: ToolResult | RunResult;
  runId?: number | null;
  plannedVia?: string;
  requiredReady?: boolean;
  missing?: string[];
  missingTitles?: string[];
  filled?: FillMap;
  panelAction?: string;
  approved?: boolean;
}

export const MSG = {
  openOptions: 'warom-open-options',
  getSettings: 'warom-get-settings',
  aiDecide: 'warom-ai-decide',
  aiChat: 'warom-ai-chat',
  aiToolsTurn: 'warom-ai-tools-turn',
  aiFillForm: 'warom-ai-fill-form',
  aiReflect: 'warom-ai-reflect',
  run: 'warom-run',
} as const;

export const SITE_PREFIX = 'https://test.warom-lighting.com/v2_debug_ouyang/';
export const LIST_HASH = '#/workflow/workflow-base/agent';
