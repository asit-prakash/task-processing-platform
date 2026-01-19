import { Injectable, NotFoundException, BadRequestException, Inject, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Task, TaskStatus } from '@app/common/entities/task.entity';
import { TaskEvent, TaskEventType } from '@app/common/entities/task-event.entity';
import { TASK_QUEUE_NAME } from '@app/common/queue/constants';
import { CreateTaskDto } from './dto/create-task.dto';
import { GetTasksFilterDto } from './dto/get-tasks-filter.dto';
import { REDIS_CLIENT } from '@app/common/redis/redis.module';
import { Redis } from 'ioredis';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter } from 'prom-client';

@Injectable()
@Injectable()
export class TasksService {
    private readonly logger = new Logger(TasksService.name);

    constructor(
        @InjectRepository(Task)
        private readonly taskRepo: Repository<Task>,
        @InjectRepository(TaskEvent)
        private readonly eventRepo: Repository<TaskEvent>,
        @InjectQueue(TASK_QUEUE_NAME)
        private readonly taskQueue: Queue,
        @Inject(REDIS_CLIENT)
        private readonly redis: Redis,
        private readonly dataSource: DataSource,
        @InjectMetric('task_enqueued_total') public enqueuedCounter: Counter<string>,
    ) { }

    async create(createTaskDto: CreateTaskDto): Promise<Task> {
        const queryRunner = this.dataSource.createQueryRunner();

        try {
            await queryRunner.connect();
            await queryRunner.startTransaction();

            this.logger.log(`CREATING_TASK: ${JSON.stringify(createTaskDto)}`);
            const task = this.taskRepo.create({
                ...createTaskDto,
                status: TaskStatus.PENDING,
            });

            // 1. Save Task (DB generates ID)
            await queryRunner.manager.save(task);

            // 2. Log Event (Atomic with Task creation)
            const event = this.eventRepo.create({
                task_id: task.id,
                event: TaskEventType.CREATED,
            });
            await queryRunner.manager.save(TaskEvent, event);

            await queryRunner.commitTransaction();

            this.logger.log(`CREATED_TASK_ID_${task.id}`);
            return task;
        } catch (error) {
            if (queryRunner.isTransactionActive) {
                await queryRunner.rollbackTransaction();
            }
            this.logger.error(`CREATING_TASK_FAILED: ${error.message}`, error.stack);
            throw error;
        } finally {
            await queryRunner.release();
        }
    }

    async findAll(query: GetTasksFilterDto) {
        try {
            this.logger.log(`FINDING_TASKS: ${JSON.stringify(query)}`);
            const { page = 1, limit = 10, status, type, sortBy = 'created_at' } = query;
            const skip = (page - 1) * limit;

            const qb = this.taskRepo.createQueryBuilder('task');

            if (status) {
                qb.andWhere('task.status = :status', { status });
            }
            if (type) {
                qb.andWhere('task.type = :type', { type });
            }

            if (sortBy === 'priority') {
                qb.orderBy('task.priority', 'DESC');
            } else {
                qb.orderBy('task.created_at', 'DESC');
            }

            qb.skip(skip).take(limit);

            const [items, total] = await qb.getManyAndCount();
            this.logger.log(`FOUND_TASKS_COUNT_${total}`);
            return { items, total, page, limit };
        } catch (error) {
            this.logger.error(`FINDING_TASKS_FAILED: ${error.message}`, error.stack);
            throw error;
        }
    }

    async findOne(id: string): Promise<Task> {
        try {
            this.logger.log(`FINDING_TASK_ID_${id}`);
            // Cache Key
            const cacheKey = `task:${id}`;
            const cached = await this.redis.get(cacheKey);
            if (cached) {
                this.logger.log(`FOUND_TASK_ID_${id}_FROM_CACHE`);
                return JSON.parse(cached);
            }

            const task = await this.taskRepo.findOne({ where: { id } });
            if (!task) {
                this.logger.warn(`TASK_NOT_FOUND_ID_${id}`);
                throw new NotFoundException('Task not found');
            }

            // Cache with TTL 30s
            await this.redis.set(cacheKey, JSON.stringify(task), 'EX', 30);
            this.logger.log(`FOUND_TASK_ID_${id}_FROM_DB`);
            return task;
        } catch (error) {
            this.logger.error(`FINDING_TASK_ID_${id}_FAILED: ${error.message}`, error.stack);
            throw error;
        }
    }

    async enqueue(id: string) {
        // Transactional Enqueue: Ensure DB (Status+Event) and Redis are consistent
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            this.logger.log(`ENQUEUING_TASK_ID_${id}`);

            // 1. Lock the task row to prevent race conditions during this transaction
            const task = await queryRunner.manager.findOne(Task, {
                where: { id },
                lock: { mode: 'pessimistic_write' }
            });

            if (!task) {
                throw new NotFoundException('Task not found');
            }

            if (task.status !== TaskStatus.PENDING) {
                throw new BadRequestException(`Task cannot be enqueued from state ${task.status}`);
            }

            // 2. Update DB Status
            task.status = TaskStatus.QUEUED;
            await queryRunner.manager.save(task);

            // 3. Log Event (in same transaction)
            const event = this.eventRepo.create({
                task_id: id,
                event: TaskEventType.ENQUEUED,
            });
            await queryRunner.manager.save(TaskEvent, event);

            // 4. Add to Redis Queue
            const delay = task.scheduled_at ? new Date(task.scheduled_at).getTime() - Date.now() : 0;
            await this.taskQueue.add('process', { id: task.id }, {
                delay: delay > 0 ? delay : undefined,
                priority: task.priority ? task.priority : undefined,
                jobId: task.id,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: true,
            });

            // 5. Commit Transaction
            await queryRunner.commitTransaction();

            // Cache invalidation can happen after commit (best effort)
            await this.invalidateCache(id);

            this.logger.log(`ENQUEUED_TASK_ID_${id}`);
            this.enqueuedCounter.inc();
            return task;

        } catch (error) {
            // Rollback DB changes if Redis fails or anything else goes wrong
            await queryRunner.rollbackTransaction();
            this.logger.error(`ENQUEUING_TASK_ID_${id}_FAILED: ${error.message}`, error.stack);
            throw error;
        } finally {
            await queryRunner.release();
        }
    }

    async cancel(id: string) {
        const queryRunner = this.dataSource.createQueryRunner();

        try {
            await queryRunner.connect();
            await queryRunner.startTransaction();

            this.logger.log(`CANCELLING_TASK_ID_${id}`);

            // 1. Get current task (for validation/return)
            // We use the transaction manager to ensure we see any uncommitted changes if applicable, 
            // though for cancel strictly it might not matter as much as enqueue.
            const task = await queryRunner.manager.findOne(Task, { where: { id } });

            if (!task) {
                // If not found, we don't need to rollback anything technically, but we should release.
                throw new NotFoundException('Task not found');
            }

            // 2. Atomic Update: PENDING or QUEUED -> CANCELLED
            // Use queryRunner.manager to execute the update within transaction
            const result = await queryRunner.manager
                .createQueryBuilder()
                .update(Task)
                .set({ status: TaskStatus.CANCELLED })
                .where('id = :id', { id })
                .andWhere('status IN (:...statuses)', { statuses: [TaskStatus.PENDING, TaskStatus.QUEUED] })
                .execute();

            if (result.affected === 0) {
                // Determine why it failed
                if (task.status !== TaskStatus.PENDING && task.status !== TaskStatus.QUEUED) {
                    throw new BadRequestException(`Task cannot be cancelled from state ${task.status}`);
                }
                // Should not happen if task existed and status was valid, unless race condition hit.
                throw new BadRequestException('Task could not be cancelled');
            }

            // 3. Log Event (Transactional)
            const event = this.eventRepo.create({
                task_id: id,
                event: TaskEventType.CANCELLED,
            });
            await queryRunner.manager.save(TaskEvent, event);

            await queryRunner.commitTransaction();

            // 4. Invalidate Cache (After commit)
            task.status = TaskStatus.CANCELLED;
            await this.invalidateCache(id);

            this.logger.log(`CANCELLED_TASK_ID_${id}`);
            return task;
        } catch (error) {
            if (queryRunner.isTransactionActive) {
                await queryRunner.rollbackTransaction();
            }
            this.logger.error(`CANCELLING_TASK_ID_${id}_FAILED: ${error.message}`, error.stack);
            throw error;
        } finally {
            await queryRunner.release();
        }
    }

    async getEvents(taskId: string) {
        try {
            this.logger.log(`GETTING_EVENTS_TASK_ID_${taskId}`);
            await this.findOne(taskId);
            return await this.eventRepo.find({
                where: { task_id: taskId },
                order: { created_at: 'ASC' },
            });
        } catch (error) {
            this.logger.error(`GETTING_EVENTS_FAILED_TASK_ID_${taskId}: ${error.message}`, error.stack);
            throw error;
        }
    }

    async getStats() {
        try {
            this.logger.log('GETTING_TASK_STATS');
            const statusCounts = await this.taskRepo
                .createQueryBuilder('task')
                .select('task.status', 'status')
                .addSelect('COUNT(task.id)', 'count')
                .groupBy('task.status')
                .getRawMany();

            const typeCounts = await this.taskRepo
                .createQueryBuilder('task')
                .select('task.type', 'type')
                .addSelect('COUNT(task.id)', 'count')
                .groupBy('task.type')
                .getRawMany();

            return {
                by_status: statusCounts.reduce((acc, curr) => ({ ...acc, [curr.status]: parseInt(curr.count) }), {}),
                by_type: typeCounts.reduce((acc, curr) => ({ ...acc, [curr.type]: parseInt(curr.count) }), {}),
            };
        } catch (error) {
            this.logger.error(`GETTING_STATS_FAILED: ${error.message}`, error.stack);
            throw error;
        }
    }

    async remove(id: string) {
        try {
            this.logger.log(`REMOVING_TASK_ID_${id}`);
            const result = await this.taskRepo.delete(id);
            if (result.affected && result.affected > 0) {
                await this.invalidateCache(id);
            }
            this.logger.log(`REMOVED_TASK_ID_${id}`);
        } catch (error) {
            this.logger.error(`REMOVING_TASK_ID_${id}_FAILED: ${error.message}`, error.stack);
            throw error;
        }
    }

    private async invalidateCache(id: string) {
        try {
            await this.redis.del(`task:${id}`);
        } catch (error) {
            this.logger.error(`INVALIDATING_CACHE_FAILED_TASK_ID_${id}: ${error.message}`, error.stack);
        }
    }
}
