import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ChatHistoryItemDto {
  @IsOptional()
  @IsString()
  @IsIn(['user', 'assistant', 'system'])
  role?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  content?: string;
}

export class ChatHistoryListDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  history?: ChatHistoryItemDto[];
}
