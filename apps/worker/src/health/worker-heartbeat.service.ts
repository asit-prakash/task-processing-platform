import { Injectable, OnModuleInit, OnModuleDestroy, Inject, Logger } from '@nestjs/common';
import { REDIS_CLIENT } from '@app/common/redis/redis.module';
import { Redis } from 'ioredis';

@Injectable()
export class WorkerHeartbeatService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(WorkerHeartbeatService.name);
    private interval: NodeJS.Timeout;

    constructor(
        @Inject(REDIS_CLIENT) private readonly redis: Redis
    ) { }

    onModuleInit() {
        this.startHeartbeat();
    }

    onModuleDestroy() {
        this.stopHeartbeat();
    }

    private startHeartbeat() {
        this.logger.log('Starting worker heartbeat...');
        // Update immediately
        this.updateHeartbeat();

        // Update every 10 seconds
        this.interval = setInterval(() => {
            this.updateHeartbeat();
        }, 10000);
    }

    private stopHeartbeat() {
        if (this.interval) {
            clearInterval(this.interval);
        }
    }

    private async updateHeartbeat() {
        try {
            const timestamp = Date.now().toString();
            // TTL 30 seconds - if worker dies, key expires or becomes stale
            await this.redis.set('worker:heartbeat', timestamp, 'EX', 30);
        } catch (error) {
            this.logger.error(`Failed to update heartbeat: ${error.message}`);
        }
    }
}
