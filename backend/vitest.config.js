import { defineConfig } from 'vitest/config';

// envDir: false keeps a real .env out of the test process.
export default defineConfig({ envDir: false, test: { include: ['test/**/*.test.js'] } });
