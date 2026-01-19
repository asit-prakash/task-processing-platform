import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TasksService } from './tasks.service';
import { TasksController } from './tasks.controller';
import { Task } from '@app/common/entities/task.entity';
import { TaskEvent } from '@app/common/entities/task-event.entity';
import { IdempotencyKey } from '@app/common/entities/idempotency-key.entity';
import { SharedQueueModule } from '@app/common/queue/shared-queue.module';

import { makeCounterProvider } from '@willsoto/nestjs-prometheus';

@Module({
    imports: [
        TypeOrmModule.forFeature([Task, TaskEvent, IdempotencyKey]),
        SharedQueueModule,
    ],
    controllers: [TasksController],
    providers: [
        TasksService,
        makeCounterProvider({
            name: 'task_enqueued_total',
            help: 'Total number of tasks enqueued',
        }),
    ],
})
export class TasksModule { }
