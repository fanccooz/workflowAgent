import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ExtensionTokenGuard } from '../auth/extension-token.guard';
import { RemoveSuggestionDto, SuggestionUserDto } from '../common/dto/suggestions.dto';
import { SuggestionsService } from './suggestions.service';

@Controller('suggestions')
@UseGuards(ExtensionTokenGuard)
export class SuggestionsController {
  constructor(private readonly suggestions: SuggestionsService) {}

  @Get('chat-box')
  chatBox(
    @Query('waromUserId') waromUserId: string,
    @Query('refresh') refresh?: string,
  ) {
    return this.suggestions.getChatBoxSuggestion(
      String(waromUserId || ''),
      refresh === '1' || refresh === 'true',
    );
  }

  @Post('remove')
  remove(@Body() body: RemoveSuggestionDto) {
    return this.suggestions.removeChatBoxSuggestion(body.waromUserId, body.id);
  }

  @Post('clear')
  clear(@Body() body: SuggestionUserDto) {
    return this.suggestions.clearChatBoxSuggestions(body.waromUserId);
  }
}
