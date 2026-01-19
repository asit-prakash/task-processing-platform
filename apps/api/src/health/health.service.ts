import { Injectable, Inject } from '@nestjs/common';
import { HealthCheckService, TypeOrmHealthIndicator, HealthIndicatorResult } from '@nestjs/terminus';
import { REDIS_CLIENT } from '@app/common/redis/redis.module';
import { Redis } from 'ioredis';

// Custom Redis Health Indicator
class RedisHealthIndicator {
    constructor(private readonly redis: Redis) { }

    async isHealthy(key: string): Promise<HealthIndicatorResult> {
        try {
            await this.redis.ping();
            return {
                [key]: { status: 'up' },
            };
        } catch (e) {
            return {
                [key]: { status: 'down', message: e.message },
            };
        }
    }
}

// Custom Worker Health Indicator
class WorkerHealthIndicator {
    constructor(private readonly redis: Redis) { }

    async isHealthy(key: string): Promise<HealthIndicatorResult> {
        try {
            const lastHeartbeat = await this.redis.get('worker:heartbeat');

            if (!lastHeartbeat) {
                return { [key]: { status: 'down', message: 'No heartbeat found' } };
            }

            const diff = Date.now() - parseInt(lastHeartbeat);
            // 30 seconds threshold
            if (diff > 30000) {
                return { [key]: { status: 'down', message: `Heartbeat stale by ${diff}ms` } };
            }

            return {
                [key]: { status: 'up', lastHeartbeat: new Date(parseInt(lastHeartbeat)).toISOString() },
            };
        } catch (e) {
            return {
                [key]: { status: 'down', message: e.message },
            };
        }
    }
}

@Injectable()
export class HealthService {
    private redisHealthIndicator: RedisHealthIndicator;
    private workerHealthIndicator: WorkerHealthIndicator;

    constructor(
        private health: HealthCheckService,
        private db: TypeOrmHealthIndicator,
        @Inject(REDIS_CLIENT) private redis: Redis,
    ) {
        this.redisHealthIndicator = new RedisHealthIndicator(this.redis);
        this.workerHealthIndicator = new WorkerHealthIndicator(this.redis);
    }

    async check() {
        const result = await this.health.check([
            () => this.db.pingCheck('database'),
            () => this.redisHealthIndicator.isHealthy('redis'),
            () => this.workerHealthIndicator.isHealthy('worker'),
        ]);
        const { details, ...rest } = result;
        return rest;
    }
}
