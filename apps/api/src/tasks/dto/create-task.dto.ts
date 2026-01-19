import { IsEnum, IsInt, IsNotEmpty, IsObject, IsOptional, Max, Min } from 'class-validator';
import { TaskType } from '@app/common/entities/task.entity';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class CreateTaskDto {
    @ApiProperty({
        enum: TaskType,
        description: 'The type of the task',
        example: TaskType.EMAIL,
    })
    @IsEnum(TaskType)
    @IsNotEmpty()
    type: TaskType;

    @ApiProperty({
        description: 'The payload for the task (JSON object)',
        example: { recipient: 'user@example.com', subject: 'Welcome', body: 'Hello!' },
    })
    @IsObject()
    @IsNotEmpty()
    payload: any;

    @ApiProperty({
        description: 'Priority of the task (0-10)',
        example: 5,
        required: false,
        minimum: 0,
        maximum: 10,
    })
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(10)
    priority?: number;

    @ApiProperty({
        description: 'Scheduled time for the task (ISO 8601)',
        example: '2025-01-20T12:00:00Z',
        required: false,
    })
    @IsOptional()
    @Type(() => Date)
    scheduled_at?: Date;
}
