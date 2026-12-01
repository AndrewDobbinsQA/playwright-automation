import { expect } from '@playwright/test';
import { TokenResponse } from '../types/auth.types';

export function expectJwtStructure(token: string): void {
  expect(token, 'JWT structure').toMatch(
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
  );
}

export function expectTokenResponse(body: TokenResponse): void {
  expect(body).toMatchObject({
    access_token: expect.any(String),
    token_type: expect.any(String),
    expires_in: expect.any(Number),
  });

  expectJwtStructure(body.access_token);

  expect(body.token_type.toLowerCase()).toBe('bearer');

  expect(Number.isInteger(body.expires_in)).toBe(true);
  expect(body.expires_in).toBeGreaterThan(0);
}