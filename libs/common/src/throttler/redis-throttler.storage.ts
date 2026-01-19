import { Injectable, Inject } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
    constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) { }

    async increment(
        key: string,
        ttl: number,
        limit: number,
        blockDuration: number,
        throttlerName: string,
    ): Promise<ThrottlerStorageRecord> {
        const script = `
        local current = redis.call('INCR', KEYS[1])
        if current == 1 then
            redis.call('PEXPIRE', KEYS[1], ARGV[1])
        end
        return { current, redis.call('PTTL', KEYS[1]) }
        `;

        const result = (await this.redis.eval(script, 1, key, ttl)) as [
            number,
            number,
        ];
        const [totalHits, timeToExpire] = result;

        return {
            totalHits,
            timeToExpire: Math.ceil(timeToExpire / 1000),
            isBlocked: totalHits > limit,
            timeToBlockExpire: 0,
        };
    }
}
