import { Type } from 'class-transformer';
import { IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class SuggestionUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  waromUserId!: string;
}

export class RemoveSuggestionDto extends SuggestionUserDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id!: number;
}
