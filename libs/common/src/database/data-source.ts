import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import { join } from 'path';
import { existsSync } from 'fs';

dotenv.config();

const isDocker = existsSync('/.dockerenv');
const isLocalMigration = !isDocker && process.env.npm_lifecycle_event?.includes('migration:');
const dbHost = isLocalMigration && process.env.POSTGRES_HOST === 'postgres'
    ? 'localhost'
    : (process.env.POSTGRES_HOST || 'localhost'); // Fallback to localhost if unset

export const AppDataSource = new DataSource({
    type: 'postgres',
    host: dbHost,
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    username: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'task_db',
    entities: [join(__dirname, '../**/*.entity{.ts,.js}')],
    migrations: [join(__dirname, '../migrations/*{.ts,.js}')],
    synchronize: false,
});
