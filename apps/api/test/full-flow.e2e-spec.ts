import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { WorkerModule } from '../../worker/src/worker.module';
import { TaskStatus } from '@app/common/entities/task.entity';

// Integration test covering both API and Worker
describe('Full System Flow (E2E)', () => {
    let app: INestApplication;
    let workerApp: INestApplication;

    beforeAll(async () => {
        // 1. Start API
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        }).compile();

        app = moduleFixture.createNestApplication();
        await app.init();

        // 2. Start Worker (in same process for test simplicity)
        const workerFixture: TestingModule = await Test.createTestingModule({
            imports: [WorkerModule],
        }).compile();

        workerApp = workerFixture.createNestApplication();
        await workerApp.init();
    });

    afterAll(async () => {
        await app.close();
        await workerApp.close();
    });

    it('should create a task, process it, and mark it as DONE', async () => {
        // 1. Create Task
        const createRes = await request(app.getHttpServer())
            .post('/tasks')
            .send({ type: 'EMAIL', priority: 1, payload: { subject: 'Test' } });

        expect(createRes.status).toBe(201);
        const taskId = createRes.body.id;

        // 1.5 Explicitly Enqueue (since Create is just PENDING)
        const enqueueRes = await request(app.getHttpServer())
            .post(`/tasks/${taskId}/enqueue`)
            .send();
        expect(enqueueRes.status).toBe(201);

        // 2. Poll for Completion (Wait for worker)
        // Worker simulates 1-2s processing time. We poll for up to 10s.
        let status = TaskStatus.PENDING;
        let attempts = 0;
        while (status !== TaskStatus.DONE && status !== TaskStatus.FAILED && attempts < 20) {
            await new Promise((r) => setTimeout(r, 500)); // Wait 500ms
            const getRes = await request(app.getHttpServer()).get(`/tasks/${taskId}`);
            console.log(`Attempt ${attempts}: Status=${getRes.status}, Body=`, getRes.body);
            status = getRes.body.status;
            attempts++;
        }

        expect(status).toBe(TaskStatus.DONE);

        // 3. Verify Result
        const finalRes = await request(app.getHttpServer()).get(`/tasks/${taskId}`);
        expect(finalRes.body.result).toBeDefined();
        expect(finalRes.body.result.output).toContain('Successfully processed EMAIL');
    }, 30000); // Increased timeout for worker processing
});
