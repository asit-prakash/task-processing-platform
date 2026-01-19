// Set environment variables for testing
process.env.DATABASE_HOST = 'localhost';
process.env.DATABASE_PORT = '5432';
process.env.DATABASE_USER = 'postgres';
process.env.DATABASE_PASSWORD = 'postgres';
process.env.DATABASE_NAME = 'task_db';
process.env.REDIS_HOST = 'localhost';
process.env.REDIS_PORT = '6379';

// Ensure we are in test mode
process.env.NODE_ENV = 'test';
