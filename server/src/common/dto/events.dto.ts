import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateChatEventDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  waromUserId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;

  @IsOptional()
  @IsIn(['user', 'assistant'])
  role?: 'user' | 'assistant';
}
