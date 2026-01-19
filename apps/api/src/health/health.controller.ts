import { Controller, Get } from '@nestjs/common';
import { HealthCheck } from '@nestjs/terminus';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { HealthResponseDto } from './dto/health-response.dto';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
    constructor(private readonly healthService: HealthService) { }

    @Get()
    @HealthCheck()
    @ApiOperation({ summary: 'Check system health' })
    @ApiResponse({
        status: 200,
        description: 'System is healthy.',
        type: HealthResponseDto
    })
    @ApiResponse({
        status: 503,
        description: 'System is unhealthy.',
        type: HealthResponseDto
    })
    check() {
        return this.healthService.check();
    }
}
