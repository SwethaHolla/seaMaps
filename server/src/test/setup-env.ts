if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
} else {
  process.env.DATABASE_URL ??= 'postgresql://postgres:root@localhost:5432/seamaps_test';
}
process.env.JWT_SECRET ??= 'test-jwt-secret-that-is-at-least-32-characters';
process.env.JWT_EXPIRES_IN ??= '7d';
process.env.GEMINI_API_KEY ??= 'test-gemini-key';
process.env.GEMINI_MODEL ??= 'test-gemini-model';
process.env.CLIENT_URL ??= 'http://localhost:5173';
process.env.LATLNG_API_KEY ??= 'test-latlng-key';
process.env.ASSISTANT_ENABLED ??= 'true';
