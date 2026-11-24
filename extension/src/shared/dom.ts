/** 页面 DOM 通用工具（content / tools 共用） */

export interface VueComponentInstance {
  handleInput?: (value?: string) => void;
  $emit?: (event: string, ...args: unknown[]) => void;
  value?: unknown;
  [key: string]: unknown;
}

interface VueHostElement extends Element {
  __vue__?: VueComponentInstance;
  __vueParentComponent?: {
    proxy?: VueComponentInstance;
    ctx?: VueComponentInstance;
  };
}

export function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function waitFor<T>(predicate: () => T | null | false | undefined | '', timeout?: number): Promise<T> {
  const limit = timeout == null ? 10000 : timeout;
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      let value: T | null | false | undefined | '' = null;
      try {
        value = predicate();
      } catch {
        value = null;
      }
      if (value) {
        clearInterval(timer);
        resolve(value);
      } else if (Date.now() - start > limit) {
        clearInterval(timer);
        reject(new Error('等待页面超时'));
      }
    }, 200);
  });
}

export function visibleDialogs(): HTMLElement[] {
  return [...document.querySelectorAll('.el-dialog')].filter((dialog): dialog is HTMLElement => {
    const wrap = dialog.closest('.el-dialog__wrapper');
    return Boolean(wrap && getComputedStyle(wrap).display !== 'none');
  });
}

/** 华荣流程发起弹窗（各流程通用：有基础信息 + 提交/取消） */
export function isWorkflowLaunchDialog(dialog: Element | null | undefined) {
  const text = (dialog && (dialog as HTMLElement).innerText) || '';
  return /基础信息/.test(text) && (/提\s*交/.test(text) || /取\s*消/.test(text) || /提交|取消/.test(text));
}

/**
 * 会挡住换页的应用内表单弹窗。不限定请假，凡是带表单且有取消/关闭/提交的 el-dialog 都算。
 * 助手自己的面板不关。
 */
export function isBlockingFormDialog(dialog: Element | null | undefined) {
  if (!dialog || !dialog.closest) return false;
  if (dialog.closest('#warom-agent-host, #wf-agent-host, .wf-root, .wf-panel')) return false;
  if (isWorkflowLaunchDialog(dialog)) return true;
  const text = String((dialog as HTMLElement).innerText || '');
  const hasForm = Boolean(dialog.querySelector('.el-form, .el-form-item, form, .el-input, .el-select, textarea'));
  const hasCancelOrClose = /取\s*消|关\s*闭/.test(text);
  const hasSubmit = /提\s*交/.test(text);
  if (hasForm && (hasCancelOrClose || hasSubmit)) return true;
  if (hasCancelOrClose && hasSubmit) return true;
  return false;
}

export function isInSidebar(el: Element | null | undefined) {
  return Boolean(
    el
    && el.closest
    && el.closest('.el-aside, .sidebar, .el-menu, .layout-sider, .left-menu, #warom-agent-host, #wf-agent-host'),
  );
}

export function isVisibleEl(el: Element | null | undefined) {
  if (!el) return false;
  const html = el as HTMLElement;
  if ((html as HTMLButtonElement).disabled) return false;
  if (html.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

/** 遮罩/弹层可见性（不看 disabled / offsetParent） */
export function isVisibleOverlay(el: Element | null | undefined) {
  if (!el) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

export function controlText(el: Element | null | undefined) {
  return String((el && ((el as HTMLElement).innerText || el.textContent)) || '').replace(/\s+/g, '');
}

export function normalizeFieldLabel(text: string | null | undefined) {
  return String(text || '').replace(/\s+/g, '').replace(/[:：*＊]/g, '');
}

export function clickDom(el: Element | null | undefined) {
  if (!el) return false;
  const target = el as HTMLElement;
  try {
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
    target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    if (typeof target.click === 'function') target.click();
    return true;
  } catch {
    return false;
  }
}

export function clickWorkflowListRefresh() {
  const buttons = [...document.querySelectorAll('button, a, span, div')];
  const target = buttons.find((el) => {
    const text = controlText(el);
    return text === '刷新列表' || text === '刷新';
  });
  if (!target) return false;
  clickDom(target);
  return true;
}

export function findVueInstance(el: Element | null | undefined): VueComponentInstance | null {
  let node = el as VueHostElement | null;
  for (let i = 0; i < 12 && node; i += 1) {
    if (node.__vue__) return node.__vue__;
    // Vue 3：组件实例挂在 __vueParentComponent.proxy / ctx
    const parent = node.__vueParentComponent;
    if (parent) {
      if (parent.proxy) return parent.proxy;
      if (parent.ctx) return parent.ctx;
    }
    node = node.parentElement;
  }
  return null;
}

export function setNativeValue(el: Element | null | undefined, value?: string) {
  if (!el) return false;
  const input = el as HTMLInputElement | HTMLTextAreaElement;
  const text = String(value);
  try {
    input.focus();
  } catch {
    // 忽略
  }
  const wasReadonly = input.readOnly;
  if (wasReadonly) input.readOnly = false;
  const proto = input.tagName === 'TEXTAREA'
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value');
  if (setter && setter.set) setter.set.call(input, text);
  else input.value = text;
  try {
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      data: text,
      inputType: 'insertText',
    }));
  } catch {
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('blur', { bubbles: true }));
  if (wasReadonly) input.readOnly = true;
  return true;
}

export function readInputValue(el: Element | null | undefined) {
  if (!el) return '';
  const wrap = el.closest('.el-select, .el-cascader, .el-date-editor, .el-input, .el-textarea') || el;
  const tags = [...wrap.querySelectorAll('.el-select__tags-text, .el-tag__content, .el-select__selected-item')]
    .map((node) => String(node.textContent || '').trim())
    .filter(Boolean);
  if (tags.length) return tags.join(',');
  const shown = (wrap.querySelector('.el-input__inner, input, textarea') || el) as HTMLInputElement | HTMLTextAreaElement;
  const fromInput = String(shown.value || shown.getAttribute('value') || '').trim();
  if (fromInput) return fromInput;
  const placeholderish = wrap.querySelector('.el-select__placeholder, .el-range-input');
  if (placeholderish && placeholderish.classList && placeholderish.classList.contains('el-select__placeholder')) {
    return '';
  }
  return String((wrap as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
}

export function valueLooksSet(actual: string | null | undefined, expected?: string | null) {
  if (!actual || !expected) return false;
  const a = String(actual).replace(/\s+/g, '');
  const b = String(expected).replace(/\s+/g, '');
  return a === b || a.includes(b) || b.includes(a);
}

export function tableLoadFailed() {
  const text = (document.body && document.body.innerText) || '';
  return text.includes('加载异常');
}