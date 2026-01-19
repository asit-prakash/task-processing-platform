import { Controller, Get, Post, Body, Param, Query, Delete, UsePipes, ValidationPipe, UseInterceptors, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ThrottlerBehindProxyGuard } from '../guards/throttler-behind-proxy.guard';
import { Throttle } from '@nestjs/throttler';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { GetTasksFilterDto } from './dto/get-tasks-filter.dto';
import { IdempotencyInterceptor } from '@app/common/interceptors/idempotency.interceptor';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBody, ApiExtraModels, refs } from '@nestjs/swagger';

@ApiTags('Tasks')
@ApiExtraModels(GetTasksFilterDto)
@Controller('tasks')
@UseInterceptors(IdempotencyInterceptor)
export class TasksController {
    constructor(private readonly tasksService: TasksService) { }

    @Post()
    @UseGuards(ThrottlerBehindProxyGuard)
    @Throttle({ default: { limit: 10, ttl: 60000 } })
    @UsePipes(new ValidationPipe({ transform: true }))
    @ApiOperation({ summary: 'Create a new task' })
    @ApiResponse({ status: 201, description: 'Task created successfully.' })
    @ApiResponse({ status: 400, description: 'Bad Request.' })
    @ApiResponse({ status: 429, description: 'Too Many Requests.' })
    create(@Body() createTaskDto: CreateTaskDto) {
        return this.tasksService.create(createTaskDto);
    }

    @Get()
    @UsePipes(new ValidationPipe({ transform: true }))
    @ApiOperation({ summary: 'Retrieve tasks with filtering and pagination' })
    @ApiResponse({ status: 200, description: 'List of tasks.' })
    findAll(@Query() query: GetTasksFilterDto) {
        return this.tasksService.findAll(query);
    }

    @Get('stats')
    @ApiOperation({ summary: 'Get task statistics' })
    @ApiResponse({ status: 200, description: 'Task content stats.' })
    getStats() {
        return this.tasksService.getStats();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a task by ID' })
    @ApiParam({ name: 'id', description: 'Task ID (UUID)' })
    @ApiResponse({ status: 200, description: 'The task.' })
    @ApiResponse({ status: 404, description: 'Task not found.' })
    findOne(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.tasksService.findOne(id);
    }

    @Get(':id/events')
    @ApiOperation({ summary: 'Get events for a task' })
    @ApiParam({ name: 'id', description: 'Task ID (UUID)' })
    @ApiResponse({ status: 200, description: 'List of task events.' })
    @ApiResponse({ status: 404, description: 'Task not found.' })
    getEvents(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.tasksService.getEvents(id);
    }

    @Post(':id/enqueue')
    @UseGuards(ThrottlerBehindProxyGuard)
    @Throttle({ default: { limit: 30, ttl: 60000 } })
    @ApiOperation({ summary: 'Enqueue a task manually' })
    @ApiParam({ name: 'id', description: 'Task ID (UUID)' })
    @ApiResponse({ status: 201, description: 'Task enqueued.' })
    @ApiResponse({ status: 400, description: 'Bad Request.' })
    @ApiResponse({ status: 404, description: 'Task not found.' })
    @ApiResponse({ status: 429, description: 'Too Many Requests.' })
    enqueue(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.tasksService.enqueue(id);
    }

    @Post(':id/cancel')
    @ApiOperation({ summary: 'Cancel a task' })
    @ApiParam({ name: 'id', description: 'Task ID (UUID)' })
    @ApiResponse({ status: 200, description: 'Task cancelled.' })
    @ApiResponse({ status: 400, description: 'Bad Request (Task cannot be cancelled).' })
    @ApiResponse({ status: 404, description: 'Task not found.' })
    cancel(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.tasksService.cancel(id);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete a task' })
    @ApiParam({ name: 'id', description: 'Task ID (UUID)' })
    @ApiResponse({ status: 200, description: 'Task deleted.' })
    remove(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.tasksService.remove(id);
    }
}
