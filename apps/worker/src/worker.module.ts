import { Module } from '@nestjs/common';
import { CommonModule } from '@app/common';
import { TasksModule } from './tasks/tasks.module';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { WorkerHeartbeatService } from './health/worker-heartbeat.service';

@Module({
  imports: [
    CommonModule,
    TasksModule,
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: {
        enabled: process.env.NODE_ENV !== 'test',
      },
    }),
  ],
  providers: [WorkerHeartbeatService],
})
export class WorkerModule { }
