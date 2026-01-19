import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200);
  });

  describe('/tasks', () => {
    let createdTaskId: string;

    it('POST /tasks (Create) - should create task and return 201', async () => {
      const response = await request(app.getHttpServer())
        .post('/tasks')
        .send({
          type: 'EMAIL',
          payload: { email: 'test@example.com' },
        })
        .expect(201);

      expect(response.body.id).toBeDefined();
      expect(response.body.status).toBe('PENDING');
      createdTaskId = response.body.id;
    });

    it('POST /tasks (Idempotency) - should return existing task', async () => {
      // First call
      const res1 = await request(app.getHttpServer())
        .post('/tasks')
        .set('Idempotency-Key', 'unique-key-1')
        .send({ type: 'EMAIL', payload: { data: 1 } })
        .expect(201);

      // Second call (Replay)
      const res2 = await request(app.getHttpServer())
        .post('/tasks')
        .set('Idempotency-Key', 'unique-key-1')
        .send({ type: 'EMAIL', payload: { data: 1 } })
        .expect(201); // 201 Created (or 200 OK depending on implementation prefs, usually returns resource)

      expect(res1.body.id).toEqual(res2.body.id);
    });

    it('GET /tasks/:id - should return task details', () => {
      return request(app.getHttpServer())
        .get(`/tasks/${createdTaskId}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toEqual(createdTaskId);
          expect(res.body.type).toEqual('EMAIL');
        });
    });

    it('POST /tasks/:id/cancel - should fail for non-existent task', () => {
      const randomUuid = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
      return request(app.getHttpServer())
        .post(`/tasks/${randomUuid}/cancel`)
        .expect(404);
    });

    it('POST /tasks/:id/cancel - should allow cancelling PENDING task', async () => {
      // Create new task for this test
      const res = await request(app.getHttpServer())
        .post('/tasks')
        .send({ type: 'SYNC', payload: {} })
        .expect(201);

      const id = res.body.id;

      await request(app.getHttpServer())
        .post(`/tasks/${id}/cancel`)
        .expect(201); // Action successful

      // Verify state
      await request(app.getHttpServer())
        .get(`/tasks/${id}`)
        .expect(200)
        .expect((r) => expect(r.body.status).toBe('CANCELLED'));

      // Try to cancel AGAIN (State Conflict)
      await request(app.getHttpServer())
        .post(`/tasks/${id}/cancel`)
        .expect(400); // Bad Request: Cannot cancel from CANCELLED state
    });
  });
});
