import { PartialType } from '@nestjs/mapped-types';
import { IsNumber, IsOptional, IsArray, IsUUID } from 'class-validator';
import { CreateTaskDto } from './create-task.dto';

export class UpdateTaskDto extends PartialType(CreateTaskDto) {
  @IsNumber()
  @IsOptional()
  order?: number;

  // Explicitly declared so forbidNonWhitelisted passes it through
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  override coAssigneeIds?: string[];
}
