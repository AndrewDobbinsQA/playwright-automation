import { expect } from '@playwright/test';
import {
  AdminUserProfile,
  UserAddress,
  UserProfile,
} from '../types/user.types';

export function expectUserAddressStructure(address: UserAddress): void {
  expect(address).toMatchObject({
    street: expect.any(String),
    city: expect.any(String),
    country: expect.any(String),
  });

  expect(address).toHaveProperty('house_number');
  expect(address).toHaveProperty('state');
  expect(address).toHaveProperty('postal_code');

  expect(
    address.house_number === null ||
      typeof address.house_number === 'string',
  ).toBe(true);

  expect(
    address.state === null || typeof address.state === 'string',
  ).toBe(true);

  expect(
    address.postal_code === null ||
      typeof address.postal_code === 'string',
  ).toBe(true);
}

export function expectSensitiveUserAttributesAbsent(
  body: UserProfile,
): void {
  const sensitiveAttributes = [
    'password',
    'totp_secret',
    'totp_verified_at',
  ];

  for (const attribute of sensitiveAttributes) {
    expect(body, `Sensitive attribute: ${attribute}`).not.toHaveProperty(
      attribute,
    );
  }
}

export function expectUserProfileStructure(body: UserProfile): void {
  expect(body).toMatchObject({
    id: expect.any(String),
    first_name: expect.any(String),
    last_name: expect.any(String),
    dob: expect.any(String),
    email: expect.any(String),
    totp_enabled: expect.any(Boolean),
    created_at: expect.any(String),
    address: expect.any(Object),
  });

  expect(body).toHaveProperty('provider');
  expect(body).toHaveProperty('phone');

  expect(
    body.provider === null || typeof body.provider === 'string',
  ).toBe(true);

  expect(
    body.phone === null || typeof body.phone === 'string',
  ).toBe(true);

  expect(body.id.trim()).not.toBe('');
  expect(body.first_name.trim()).not.toBe('');
  expect(body.last_name.trim()).not.toBe('');
  expect(body.email.trim()).not.toBe('');

  expectUserAddressStructure(body.address);
  expectSensitiveUserAttributesAbsent(body);
}

export function expectCustomerProfileStructure(body: UserProfile): void {
  expectUserProfileStructure(body);

  const restrictedAttributes = [
    'enabled',
    'role',
    'failed_login_attempts',
  ];

  for (const attribute of restrictedAttributes) {
    expect(
      body,
      `Administrator-only attribute: ${attribute}`,
    ).not.toHaveProperty(attribute);
  }
}

export function expectAdminUserProfileStructure(
  body: AdminUserProfile,
): void {
  expectUserProfileStructure(body);

  expect(body).toMatchObject({
    enabled: expect.any(Boolean),
    role: expect.any(String),
    failed_login_attempts: expect.any(Number),
  });

  expect(body.role.trim()).not.toBe('');
  expect(Number.isInteger(body.failed_login_attempts)).toBe(true);
  expect(body.failed_login_attempts).toBeGreaterThanOrEqual(0);
}