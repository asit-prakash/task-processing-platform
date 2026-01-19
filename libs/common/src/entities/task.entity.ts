import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany, Index } from 'typeorm';
import { TaskEvent } from './task-event.entity';

export enum TaskType {
    EMAIL = 'EMAIL',
    SYNC = 'SYNC',
    REPORT = 'REPORT',
}

export enum TaskStatus {
    PENDING = 'PENDING',
    QUEUED = 'QUEUED',
    PROCESSING = 'PROCESSING',
    DONE = 'DONE',
    FAILED = 'FAILED',
    CANCELLED = 'CANCELLED',
}

@Entity('tasks')
@Index(['status', 'created_at'])
@Index(['status', 'priority'])
@Index(['status', 'scheduled_at'])
@Index(['priority'])
export class Task {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({
        type: 'enum',
        enum: TaskType,
    })
    type: TaskType;

    @Column({ type: 'jsonb' })
    payload: any;

    @Column({
        type: 'enum',
        enum: TaskStatus,
        default: TaskStatus.PENDING,
    })
    status: TaskStatus;

    @Column({ type: 'int', default: 0 })
    attempts: number;

    @Column({ type: 'jsonb', nullable: true })
    result: any;

    @Column({ type: 'text', nullable: true })
    error: string;

    @Column({ type: 'int', default: 0 })
    priority: number;

    @Column({ type: 'timestamp', nullable: true })
    scheduled_at: Date;

    @CreateDateColumn()
    created_at: Date;

    @UpdateDateColumn()
    updated_at: Date;

    @OneToMany(() => TaskEvent, (event) => event.task)
    events: TaskEvent[];
}
