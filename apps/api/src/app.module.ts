import { Module } from '@nestjs/common';
import { CommonModule } from '@app/common';
import { TasksModule } from './tasks/tasks.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HealthModule } from './health/health.module';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { TASK_QUEUE_NAME } from '@app/common/queue/constants';
import { REDIS_CLIENT, RedisThrottlerStorage } from '@app/common';
import { Redis } from 'ioredis';

@Module({
  imports: [
    CommonModule,
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: {
        enabled: process.env.NODE_ENV !== 'test',
      },
    }),
    BullBoardModule.forRoot({
      route: '/queues',
      adapter: ExpressAdapter,
    }),
    BullBoardModule.forFeature({
      name: TASK_QUEUE_NAME,
      adapter: BullMQAdapter,
    }),
    TasksModule,
    HealthModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: (config: ConfigService, redis: Redis) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60000,
            limit: process.env.NODE_ENV === 'test' ? 100 : 10,
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
  ],
  controllers: [],

})
export class AppModule { }
