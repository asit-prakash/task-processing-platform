import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '@app/common/entities/task.entity';
import { TaskEvent } from '@app/common/entities/task-event.entity';
import { TaskProcessor } from './task.processor';
import { SharedQueueModule } from '@app/common/queue/shared-queue.module';
import { makeHistogramProvider, makeCounterProvider } from '@willsoto/nestjs-prometheus';

@Module({
    imports: [
        TypeOrmModule.forFeature([Task, TaskEvent]),
        SharedQueueModule,
    ],
    providers: [
        TaskProcessor,
        makeHistogramProvider({
            name: 'task_processing_duration_seconds',
            help: 'Duration of task processing in seconds',
            labelNames: ['type', 'status'],
        }),
        makeCounterProvider({
            name: 'task_failures_total',
            help: 'Total number of task failures',
            labelNames: ['type', 'error_type'],
        }),
        makeCounterProvider({
            name: 'task_completed_total',
            help: 'Total number of completed tasks',
            labelNames: ['type'],
        }),
    ],
    exports: [TaskProcessor],
})
export class TasksModule { }
