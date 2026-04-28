import {
  IsString,
  IsEnum,
  IsOptional,
  IsUUID,
  IsArray,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { TaskStatus, TaskPriority, TaskCategory } from '../../../entities/task.entity';

export class CreateTaskDto {
  @IsString()
  @MaxLength(500)
  title!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(TaskStatus)
  @IsOptional()
  status?: TaskStatus;

  @IsEnum(TaskCategory)
  @IsOptional()
  category?: TaskCategory;

  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @IsUUID()
  @IsOptional()
  assigneeId?: string;

  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  coAssigneeIds?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @IsDateString()
  @IsOptional()
  dueDate?: string;
}
