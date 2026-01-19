import { IsEnum, IsInt, IsOptional, Max, Min, IsString, IsIn } from 'class-validator';
import { Type } from 'class-transformer';
import { TaskStatus, TaskType } from '@app/common/entities/task.entity';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetTasksFilterDto {
    @ApiPropertyOptional({
        description: 'Page number for pagination',
        minimum: 1,
        default: 1,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @ApiPropertyOptional({
        description: 'Number of items per page',
        minimum: 1,
        maximum: 100,
        default: 10,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number = 10;

    @ApiPropertyOptional({
        enum: TaskStatus,
        description: 'Filter by task status',
    })
    @IsOptional()
    @IsEnum(TaskStatus)
    status?: TaskStatus;

    @ApiPropertyOptional({
        enum: TaskType,
        description: 'Filter by task type',
    })
    @IsOptional()
    @IsEnum(TaskType)
    type?: TaskType;

    @ApiPropertyOptional({
        description: 'Sort field',
        enum: ['created_at', 'priority'],
        default: 'created_at',
    })
    @IsOptional()
    @IsString()
    @IsIn(['created_at', 'priority'])
    sortBy?: string = 'created_at';
}
