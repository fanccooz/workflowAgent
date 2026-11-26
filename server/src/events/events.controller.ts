import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ExtensionTokenGuard } from '../auth/extension-token.guard';
import { CreateChatEventDto } from '../common/dto/events.dto';
import { EventsService } from './events.service';

@Controller('events')
@UseGuards(ExtensionTokenGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Post('chat')
  createChat(@Body() body: CreateChatEventDto) {
    const row = this.events.addChatEvent(
      body.waromUserId,
      body.content,
      body.role === 'assistant' ? 'assistant' : 'user',
    );
    return { ok: true, id: row.id };
  }
}
