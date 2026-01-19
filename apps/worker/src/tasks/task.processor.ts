import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task, TaskStatus, TaskType } from '@app/common/entities/task.entity';
import { TaskEvent, TaskEventType } from '@app/common/entities/task-event.entity';
import { TASK_QUEUE_NAME } from '@app/common/queue/constants';
import { DataSource } from 'typeorm';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Histogram, Counter } from 'prom-client';
import { Inject } from '@nestjs/common';
import { REDIS_CLIENT } from '@app/common/redis/redis.module';
import { Redis } from 'ioredis';

@Processor(TASK_QUEUE_NAME, {
    concurrency: 2, // Requirement: Concurrency 2
    maxStalledCount: 3, // Retry stalled jobs up to 3 times
    lockDuration: 30000, // 30s lock duration (processing takes ~5s max)
})
export class TaskProcessor extends WorkerHost {
    private readonly logger = new Logger(TaskProcessor.name);

    constructor(
        @InjectRepository(Task)
        private readonly taskRepo: Repository<Task>,
        @InjectRepository(TaskEvent)
        private readonly eventRepo: Repository<TaskEvent>,
        private readonly dataSource: DataSource,
        @InjectMetric('task_processing_duration_seconds') public durationHistogram: Histogram<string>,
        @InjectMetric('task_failures_total') public failuresCounter: Counter<string>,
        @InjectMetric('task_completed_total') public completedCounter: Counter<string>,
        @Inject(REDIS_CLIENT) private readonly redis: Redis,
    ) {
        super();
    }

    async process(job: Job<any, any, string>): Promise<any> {
        const taskId = job.data.id;
        this.logger.log(`PROCESSING_TASK_ID_${taskId}_ATTEMPT_${job.attemptsMade + 1}`);

        // Atomic State Guard: QUEUED -> PROCESSING
        const result = await this.taskRepo.update(
            { id: taskId, status: TaskStatus.QUEUED },
            { status: TaskStatus.PROCESSING }
        );
        if (result.affected === 0) {
            // Check why it failed
            const current = await this.taskRepo.findOne({ where: { id: taskId } });
            if (!current) {
                this.logger.error(`TASK_NOT_FOUND_ID_${taskId}`);
                throw new Error(`Task ${taskId} not found`);
            }
            if (current.status === TaskStatus.CANCELLED) {
                this.logger.warn(`TASK_CANCELLED_SKIPPING_ID_${taskId}`);
                // Manually record skipped metric since endTimer isn't available/needed for cancelled pre-processing
                // Or start a timer just to close it.
                // this.durationHistogram.startTimer({ type: current.type })({ status: 'cancelled' });
                return;
            }
            this.logger.warn(`TASK_ALREADY_PROCESSED_OR_INVALID_STATE_ID_${taskId}_STATE_${current.status}`);
            return;
        }

        await this.invalidateCache(taskId);

        // Fetch fresh task
        const task = await this.taskRepo.findOne({ where: { id: taskId } });
        if (!task) {
            throw new Error(`Task ${taskId} not found after update`);
        }

        // Start Timer
        const endTimer = this.durationHistogram.startTimer({ type: task.type });

        try {
            // Log Event
            await this.logEvent(taskId, TaskEventType.STARTED);

            // Simulate Processing
            await this.simulateProcessing(task);

            // Simulate Failure
            this.checkFailureRules(task);

            this.logger.log(`PROCESSED_TASK_ID_${taskId}_SUCCESS`);
            this.completedCounter.inc({ type: task.type });
            endTimer({ status: 'success' });

            // Synchronous completion update (more reliable than event)
            const resultValue = { output: `Successfully processed ${task.type}` };
            await this.updateTaskStatus(task, TaskStatus.DONE, TaskEventType.COMPLETED, resultValue);
            await this.invalidateCache(taskId);

            return resultValue;
        } catch (error) {
            endTimer({ status: 'failed' });
            this.failuresCounter.inc({ type: task.type, error_type: error.name });
            throw error;
        }
    }

    @OnWorkerEvent('completed')
    async onCompleted(job: Job) {
        const taskId = job.data.id;
        this.logger.debug(`JOB_COMPLETED_EVENT_ID_${taskId}`);
    }

    @OnWorkerEvent('failed')
    async onFailed(job: Job, error: Error) {
        const taskId = job.data.id;
        const attempts = job.attemptsMade; // BullMQ increments this BEFORE calling onFailed if retry is scheduled?
        // Actually attemptsMade is the number of attempts already made.
        // job.opts.attempts is likely 3.

        this.logger.error(`TASK_FAILED_ID_${taskId}: ${error.message}`, error.stack);

        try {
            const task = await this.taskRepo.findOne({ where: { id: taskId } });
            if (!task) return;

            // Update attempts count
            await this.taskRepo.update(task.id, { attempts });

            // Check if job is finished (exhausted retries)
            // BullMQ wrapper check: hasFailed() is true if exhausted?
            // Usually we check if attempts >= opts.attempts
            const maxAttempts = job.opts.attempts || 3;
            if (attempts >= maxAttempts) {
                await this.updateTaskStatus(task, TaskStatus.FAILED, TaskEventType.FAILED, { error: error.message });
                await this.invalidateCache(taskId);
            } else {
                this.logger.log(`RETRYING_TASK_ID_${taskId}_ATTEMPT_${attempts}`);
                await this.updateTaskStatus(task, TaskStatus.QUEUED, TaskEventType.RETRIED, { error: error.message });
            }
        } catch (dbError) {
            this.logger.error(`FAILED_TO_UPDATE_FAILED_STATUS_ID_${taskId}: ${dbError.message}`);
        }
    }

    private async updateTaskStatus(task: Task, status: TaskStatus, eventType: TaskEventType, meta?: any) {
        task.status = status;
        if (status === TaskStatus.DONE && meta) {
            task.result = meta;
        }
        await this.taskRepo.save(task);

        const event = this.eventRepo.create({
            task_id: task.id,
            event: eventType,
            meta: meta,
        });
        await this.eventRepo.save(event);
    }

    private async simulateProcessing(task: Task) {
        this.logger.log(`START_SIMULATING_ID_${task.id}`);
        let duration = 1000;
        switch (task.type) {
            case TaskType.EMAIL:
                // 1-2 seconds
                duration = 1000 + Math.random() * 1000;
                break;
            case TaskType.SYNC:
                // 2-3 seconds
                duration = 2000 + Math.random() * 1000;
                break;
            case TaskType.REPORT:
                // 3-5 seconds
                duration = 3000 + Math.random() * 2000;
                break;
        }
        await new Promise((resolve) => setTimeout(resolve, duration));
        this.logger.log(`END_SIMULATING_ID_${task.id}`);
    }

    private checkFailureRules(task: Task) {
        const forceFail = task.payload?.force_fail === true;
        const randomFail = Math.random() < 0.2; // 20% chance

        if (forceFail || randomFail) {
            throw new Error('Simulated random failure');
        }
    }

    private async logEvent(taskId: string, eventType: TaskEventType, meta?: any) {
        try {
            const event = this.eventRepo.create({
                task_id: taskId,
                event: eventType,
                meta: meta,
            });
            await this.eventRepo.save(event);
        } catch (error) {
            this.logger.error(`FAILED_TO_LOG_EVENT_ID_${taskId}: ${error.message}`);
        }
    }

    private async invalidateCache(taskId: string) {
        try {
            await this.redis.del(`task:${taskId}`);
        } catch (error) {
            this.logger.error(`FAILED_TO_INVALIDATE_CACHE_ID_${taskId}: ${error.message}`);
        }
    }
}
