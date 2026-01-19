import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Task } from './task.entity';

export enum TaskEventType {
    CREATED = 'CREATED',
    ENQUEUED = 'ENQUEUED',
    STARTED = 'STARTED',
    RETRIED = 'RETRIED',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
    CANCELLED = 'CANCELLED',
}

@Entity('task_events')
@Index(['task_id'])
export class TaskEvent {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ type: 'uuid' })
    task_id: string;

    @ManyToOne(() => Task, (task) => task.events, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'task_id' })
    task: Task;

    @Column({
        type: 'enum',
        enum: TaskEventType,
    })
    event: TaskEventType;

    @Column({ type: 'jsonb', nullable: true })
    meta: any;

    @CreateDateColumn()
    created_at: Date;
}
