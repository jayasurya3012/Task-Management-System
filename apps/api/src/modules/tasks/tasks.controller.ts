import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { IsString, IsOptional } from 'class-validator';
import { TasksService, TaskQuery } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { TaskStatus } from '../../entities/task.entity';
import { Role } from '../../entities/role.enum';

class CheckSimilarDto {
  @IsString()
  title!: string;

  @IsString()
  @IsOptional()
  description?: string;
}

@Controller('tasks')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  /** Module B: Check for semantically similar tasks before creating */
  @Post('check-similar')
  async checkSimilar(@Body() dto: CheckSimilarDto, @CurrentUser() user: JwtPayload) {
    const candidates = await this.tasksService.checkSimilar(dto.title, dto.description ?? '', user);
    return {
      data: { hasDuplicates: candidates.length > 0, candidates },
      error: null, meta: null,
    };
  }

  /** Module C: Daily standup report — tasks created/updated in last 24h, grouped by status */
  @Get('standup')
  async standup(@CurrentUser() user: JwtPayload) {
    const data = await this.tasksService.getStandupData(user);
    return { data, error: null, meta: { generatedAt: new Date().toISOString() } };
  }

  /** Re-embed all tasks — call once after starting Ollama or seeding data */
  @Post('reindex')
  @Roles(Role.Admin)
  async reindex(@CurrentUser() user: JwtPayload) {
    const count = await this.tasksService.reindexAll(user);
    return { data: { reindexed: count }, error: null, meta: null };
  }

  @Post()
  async create(@Body() dto: CreateTaskDto, @CurrentUser() user: JwtPayload) {
    const task = await this.tasksService.create(dto, user);
    return { data: task, error: null, meta: null };
  }

  @Get()
  async findAll(
    @CurrentUser() user: JwtPayload,
    @Query('status') status?: TaskStatus,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const query: TaskQuery = {
      status,
      category,
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
    };
    const result = await this.tasksService.findAll(user, query);
    return {
      data: result.tasks,
      error: null,
      meta: { total: result.total, page: query.page, limit: query.limit },
    };
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const task = await this.tasksService.findOne(id, user);
    return { data: task, error: null, meta: null };
  }

  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const task = await this.tasksService.update(id, dto, user);
    return { data: task, error: null, meta: null };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.tasksService.remove(id, user);
  }
}
