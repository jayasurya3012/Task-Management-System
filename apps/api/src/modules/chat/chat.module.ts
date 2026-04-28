import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatController } from './chat.controller';
import { ChatMessage } from '../../entities/chat-message.entity';
import { AiModule } from '../ai/ai.module';
import { TasksModule } from '../tasks/tasks.module';

@Module({
  imports: [TypeOrmModule.forFeature([ChatMessage]), AiModule, TasksModule],
  controllers: [ChatController],
})
export class ChatModule {}
