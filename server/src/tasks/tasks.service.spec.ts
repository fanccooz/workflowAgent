import { BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { DeepseekService } from '../deepseek/deepseek.service';
import { TasksService } from './tasks.service';

describe('TasksService.save', () => {
  const db = {
    createTaskRun: jest.fn(),
    insertTaskSteps: jest.fn(),
    markRunWaiting: jest.fn(),
    getTaskRun: jest.fn(),
  } as unknown as DatabaseService;

  const deepseek = {
    acceptSteps: jest.fn(),
  } as unknown as DeepseekService;

  const service = new TasksService(db, deepseek);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects missing user or utterance', () => {
    expect(() => service.save('', '请假', '', [])).toThrow(BadRequestException);
    expect(() => service.save('u1', '', '', [])).toThrow(BadRequestException);
  });

  it('rejects empty accepted steps', () => {
    (deepseek.acceptSteps as jest.Mock).mockReturnValue([]);
    expect(() => service.save('u1', '请假', '好的', [{ type: 'none' }])).toThrow(BadRequestException);
  });

  it('persists accepted steps', () => {
    (deepseek.acceptSteps as jest.Mock).mockReturnValue([
      { type: 'open_menu', query: '首页' },
    ]);
    (db.createTaskRun as jest.Mock).mockReturnValue({
      id: 9,
      reply: '好的',
      status: 'planned',
    });
    (db.insertTaskSteps as jest.Mock).mockReturnValue([
      { seq: 1, type: 'open_menu', query: '首页', status: 'pending' },
    ]);
    (db.getTaskRun as jest.Mock).mockReturnValue({ status: 'planned' });

    const result = service.save('u1', '打开首页', '好的', [{ type: 'open_menu', query: '首页' }]);
    expect(result.runId).toBe(9);
    expect(result.steps).toHaveLength(1);
    expect(db.createTaskRun).toHaveBeenCalledWith('u1', '打开首页', '好的');
    expect(db.insertTaskSteps).toHaveBeenCalled();
  });

  it('marks durable runs waiting', () => {
    (deepseek.acceptSteps as jest.Mock).mockReturnValue([
      { type: 'open_todo', query: '我的待办' },
    ]);
    (db.createTaskRun as jest.Mock).mockReturnValue({
      id: 3,
      reply: '',
      status: 'planned',
    });
    (db.insertTaskSteps as jest.Mock).mockReturnValue([
      { seq: 1, type: 'open_todo', query: '我的待办', status: 'pending' },
    ]);
    (db.getTaskRun as jest.Mock).mockReturnValue({ status: 'waiting' });

    const result = service.save('u1', '之后再看待办', '', [{ type: 'open_todo', query: '我的待办' }], {
      durable: true,
      recurring: false,
      waitNote: '等通知',
    });
    expect(db.markRunWaiting).toHaveBeenCalledWith(3, '等通知', false);
    expect(result.status).toBe('waiting');
  });
});
