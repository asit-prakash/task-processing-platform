import { ApiProperty } from '@nestjs/swagger';

export class HealthIndicatorStatus {
    @ApiProperty({ example: 'up' })
    status: string;
}

export class WorkerHealthIndicatorStatus extends HealthIndicatorStatus {
    @ApiProperty({ example: '2026-01-20T12:00:00Z', required: false })
    lastHeartbeat?: string;
}

export class HealthInfo {
    @ApiProperty({ type: HealthIndicatorStatus })
    database: HealthIndicatorStatus;

    @ApiProperty({ type: HealthIndicatorStatus })
    redis: HealthIndicatorStatus;

    @ApiProperty({ type: WorkerHealthIndicatorStatus })
    worker: WorkerHealthIndicatorStatus;
}

export class HealthResponseDto {
    @ApiProperty({ example: 'ok' })
    status: string;

    @ApiProperty({
        type: HealthInfo,
        example: {
            database: { status: 'up' },
            redis: { status: 'up' },
            worker: { status: 'up', lastHeartbeat: '2026-01-20T12:00:00Z' }
        }
    })
    info: HealthInfo;

    @ApiProperty({ example: {} })
    error: object;
}
