import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1768685938607 implements MigrationInterface {
    name = 'Init1768685938607'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."task_events_event_enum" AS ENUM('CREATED', 'ENQUEUED', 'STARTED', 'RETRIED', 'COMPLETED', 'FAILED', 'CANCELLED')`);
        await queryRunner.query(`CREATE TABLE "task_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "task_id" uuid NOT NULL, "event" "public"."task_events_event_enum" NOT NULL, "meta" jsonb, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5ad150da47d65e2346ff40169cd" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."tasks_type_enum" AS ENUM('EMAIL', 'SYNC', 'REPORT')`);
        await queryRunner.query(`CREATE TYPE "public"."tasks_status_enum" AS ENUM('PENDING', 'QUEUED', 'PROCESSING', 'DONE', 'FAILED', 'CANCELLED')`);
        await queryRunner.query(`CREATE TABLE "tasks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "type" "public"."tasks_type_enum" NOT NULL, "payload" jsonb NOT NULL, "status" "public"."tasks_status_enum" NOT NULL DEFAULT 'PENDING', "attempts" integer NOT NULL DEFAULT '0', "result" jsonb, "error" text, "priority" integer NOT NULL DEFAULT '0', "scheduled_at" TIMESTAMP, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_b2955f55f48939ab154579a83d" ON "tasks" ("status", "priority") `);
        await queryRunner.query(`CREATE INDEX "IDX_3475e2168af8b9473748ed713a" ON "tasks" ("status", "created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_dda9e4deb97e6b0f7693c0f163" ON "task_events" ("task_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_bd213ab7fa55f02309c5f23bbc" ON "tasks" ("priority") `);
        await queryRunner.query(`CREATE INDEX "IDX_d076d3ffad8b1eb71a9260a12b" ON "tasks" ("status", "scheduled_at") `);
        await queryRunner.query(`CREATE TABLE "idempotency_keys" ("key" character varying NOT NULL, "task_id" uuid NOT NULL, "payload_hash" character varying, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_0afd83cbf08c9d12089a9bffc5e" PRIMARY KEY ("key"))`);
        await queryRunner.query(`ALTER TABLE "task_events" ADD CONSTRAINT "FK_dda9e4deb97e6b0f7693c0f163d" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "task_events" DROP CONSTRAINT "FK_dda9e4deb97e6b0f7693c0f163d"`);
        await queryRunner.query(`DROP TABLE "idempotency_keys"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d076d3ffad8b1eb71a9260a12b"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_bd213ab7fa55f02309c5f23bbc"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_dda9e4deb97e6b0f7693c0f163"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3475e2168af8b9473748ed713a"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b2955f55f48939ab154579a83d"`);
        await queryRunner.query(`DROP TABLE "tasks"`);
        await queryRunner.query(`DROP TYPE "public"."tasks_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."tasks_type_enum"`);
        await queryRunner.query(`DROP TABLE "task_events"`);
        await queryRunner.query(`DROP TYPE "public"."task_events_event_enum"`);
    }

}
