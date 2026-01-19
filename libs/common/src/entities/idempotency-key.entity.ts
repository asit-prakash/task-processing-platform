import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('idempotency_keys')
export class IdempotencyKey {
    @PrimaryColumn()
    key: string;

    @Column({ type: 'uuid' })
    task_id: string;

    @CreateDateColumn()
    created_at: Date;

    @Column({ nullable: true })
    payload_hash: string;
}
