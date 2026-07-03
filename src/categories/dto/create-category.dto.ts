import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Coffee' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name: string;

  @ApiProperty({
    example: 'coffee',
    description: 'URL-friendly identifier (lowercase, hyphenated).',
  })
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase alphanumeric words separated by hyphens',
  })
  @MaxLength(80)
  slug: string;

  @ApiPropertyOptional({ example: 'Whole bean and ground coffee.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
