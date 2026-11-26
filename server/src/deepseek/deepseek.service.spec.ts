import { DeepseekService } from './deepseek.service';

describe('DeepseekService.acceptSteps', () => {
  const service = new DeepseekService();

  it('keeps valid steps and drops none', () => {
    const steps = service.acceptSteps([
      { type: 'open_menu', query: '首页' },
      { type: 'none', query: '' },
      { type: 'open_workflow', query: '请假' },
    ]);
    expect(steps).toEqual([
      { type: 'open_menu', query: '首页' },
      { type: 'open_workflow', query: '请假' },
    ]);
  });

  it('normalizes leave/form fill to open_and_fill', () => {
    const steps = service.acceptSteps([
      { type: 'leave.open_fill', query: '请假' },
      { type: 'form.open_fill', query: '留言' },
    ]);
    expect(steps.map((item) => item.type)).toEqual(['open_and_fill', 'open_and_fill']);
  });

  it('drops submit click_ui', () => {
    const steps = service.acceptSteps([
      { type: 'click_ui', query: '提交' },
      { type: 'click_ui', query: '保存草稿' },
      { type: 'click_ui', query: '不提交' },
    ]);
    expect(steps).toEqual([
      { type: 'click_ui', query: '保存草稿' },
      { type: 'click_ui', query: '不提交' },
    ]);
  });

  it('returns empty for non-array input', () => {
    expect(service.acceptSteps(null)).toEqual([]);
    expect(service.acceptSteps({ type: 'open_menu' })).toEqual([]);
  });
});
