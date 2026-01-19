import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
    ConflictException,
    Logger,
} from '@nestjs/common';
import { Observable, of, tap } from 'rxjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import stringify from 'fast-json-stable-stringify';
import { IdempotencyKey } from '../entities/idempotency-key.entity';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
    private readonly logger = new Logger(IdempotencyInterceptor.name);
    constructor(
        @InjectRepository(IdempotencyKey)
        private readonly idempotencyRepo: Repository<IdempotencyKey>,
    ) { }

    async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
        const request = context.switchToHttp().getRequest();
        const key = request.headers['idempotency-key'];

        if (!key) {
            return next.handle();
        }

        // Compute Hash of Payload to ensure strict idempotency
        const payload = stringify(request.body || {});
        const payloadHash = crypto.createHash('sha256').update(payload).digest('hex');

        // Check if key exists
        const existing = await this.idempotencyRepo.findOne({ where: { key } });

        if (existing) {
            // Strict IDEMPOTENCY Check
            if (existing.payload_hash !== payloadHash) {
                throw new ConflictException(
                    `Idempotency key '${key}' was already used with a different payload.`,
                );
            }

            // 24-Hour Window Check
            const now = new Date();
            const ageInMs = now.getTime() - existing.created_at.getTime();
            const hours24InMs = 24 * 60 * 60 * 1000;

            if (ageInMs > hours24InMs) {
                // Key is expired, client should send new key for upcoming requests
                throw new ConflictException(
                    `Idempotency key '${key}' has expired (older than 24h) and cannot be reused. Please generate a new key.`,
                );
            }

            // Return cached response (Idempotent Replay)
            return of({
                id: existing.task_id,
                idempotent_replay: true,
            });
        }

        return next.handle().pipe(
            tap(async (response) => {
                // If operation successful, save key + hash
                if (response && response.id) {
                    try {
                        const newKey = this.idempotencyRepo.create({
                            key,
                            task_id: response.id,
                            payload_hash: payloadHash,
                        });
                        await this.idempotencyRepo.save(newKey);
                    } catch (e: any) {
                        this.logger.error(`Failed to save idempotency key: ${key}`, JSON.stringify(e || {}));
                    }
                }
            }),
        );
    }
}
