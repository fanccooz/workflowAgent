import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ChatHistoryItemDto } from './chat-history.dto';

export class PlanTaskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  waromUserId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  utterance!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  history?: ChatHistoryItemDto[];

  @IsOptional()
  @IsObject()
  pageSummary?: Record<string, unknown>;
}

export class SaveTaskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  waromUserId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  utterance!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reply?: string;

  @IsArray()
  @ArrayMaxSize(20)
  steps!: unknown[];

  @IsOptional()
  @IsBoolean()
  durable?: boolean;

  @IsOptional()
  @IsBoolean()
  recurring?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  waitNote?: string;
}

export class PatchStepDto {
  @IsOptional()
  @IsIn(['pending', 'running', 'done', 'failed', 'skipped'])
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resultMessage?: string;

  @IsOptional()
  @IsBoolean()
  finalizeRun?: boolean;
}

export class ActStepDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  lastError?: string;

  @IsOptional()
  @IsObject()
  pageSummary?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  history?: ChatHistoryItemDto[];
}

export class ReplanTaskDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  failedSeq?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  lastError?: string;

  @IsOptional()
  @IsObject()
  pageSummary?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  history?: ChatHistoryItemDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  steps?: unknown[];
}
