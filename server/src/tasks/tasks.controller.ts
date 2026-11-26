import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ExtensionTokenGuard } from '../auth/extension-token.guard';
import {
  ActStepDto,
  PatchStepDto,
  PlanTaskDto,
  ReplanTaskDto,
  SaveTaskDto,
} from '../common/dto/tasks.dto';
import { TasksService } from './tasks.service';

@Controller('tasks')
@UseGuards(ExtensionTokenGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post('plan')
  plan(@Body() body: PlanTaskDto) {
    return this.tasks.plan(body.waromUserId, body.utterance, {
      history: body.history,
      pageSummary: body.pageSummary,
    });
  }

  @Post('save')
  save(@Body() body: SaveTaskDto) {
    return this.tasks.save(
      body.waromUserId,
      body.utterance,
      String(body.reply || ''),
      body.steps,
      {
        durable: Boolean(body.durable),
        recurring: Boolean(body.recurring),
        waitNote: String(body.waitNote || ''),
      },
    );
  }

  @Get('waiting')
  waiting(@Query('waromUserId') waromUserId?: string) {
    return this.tasks.listWaiting(String(waromUserId || ''));
  }

  @Get(':runId')
  get(@Param('runId') runId: string) {
    return this.tasks.getRun(Number(runId));
  }

  @Post(':runId/finish')
  finish(@Param('runId') runId: string) {
    return this.tasks.finishRun(Number(runId));
  }

  @Post(':runId/touch')
  touch(@Param('runId') runId: string) {
    return this.tasks.touchRun(Number(runId));
  }

  @Post(':runId/start')
  start(@Param('runId') runId: string) {
    return this.tasks.markRunning(Number(runId));
  }

  @Patch(':runId/steps/:seq')
  patchStep(
    @Param('runId') runId: string,
    @Param('seq') seq: string,
    @Body() body: PatchStepDto,
  ) {
    return this.tasks.patchStep(Number(runId), Number(seq), body || {});
  }

  @Post(':runId/steps/:seq/act')
  act(
    @Param('runId') runId: string,
    @Param('seq') seq: string,
    @Body() body: ActStepDto,
  ) {
    return this.tasks.act(Number(runId), Number(seq), body || {});
  }

  @Post(':runId/replan')
  replan(@Param('runId') runId: string, @Body() body: ReplanTaskDto) {
    return this.tasks.replan(Number(runId), body || {});
  }
}
