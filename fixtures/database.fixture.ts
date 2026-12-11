import { test as base } from '@playwright/test';
import { DatabaseClient } from '../database/clients/DatabaseClient';

interface DatabaseWorkerFixtures {
  databaseClient: DatabaseClient;
}

export const test = base.extend<{}, DatabaseWorkerFixtures>({
  // Worker-scoped database client
  databaseClient: [
    async ({}, use) => {
      const client = new DatabaseClient();

      try {
        await use(client);
      } finally {
        await client.close();
      }
    },
    { scope: 'worker' },
  ],
});

export { expect } from '@playwright/test';
