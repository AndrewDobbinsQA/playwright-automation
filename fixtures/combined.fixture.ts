import { mergeTests } from '@playwright/test';
import { test as authTest } from './auth.fixture';
import { test as databaseTest } from './database.fixture';

export const test = mergeTests(authTest, databaseTest);

export { expect } from '@playwright/test';
