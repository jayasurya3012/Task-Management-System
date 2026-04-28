import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OllamaService } from './ollama.service';
import { EmbeddingService } from './embedding.service';
import { RagService } from './rag.service';
import { GuardrailsService } from './guardrails.service';
import { Task } from '../../entities/task.entity';
import { User } from '../../entities/user.entity';
import { Organization } from '../../entities/organization.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Task, User, Organization])],
  providers: [OllamaService, EmbeddingService, RagService, GuardrailsService],
  exports: [OllamaService, EmbeddingService, RagService, GuardrailsService],
})
export class AiModule {}
