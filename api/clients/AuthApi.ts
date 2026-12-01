import { APIRequestContext, APIResponse } from '@playwright/test';
import { LoginRequest } from '../types/auth.types';

export class AuthApi {
  constructor(private readonly request: APIRequestContext) {}

  async login(credentials: LoginRequest): Promise<APIResponse> {
    return this.request.post('/users/login', {
      data: credentials,
    });
  }

  async loginWithInvalidPayload(
    payload: Record<string, unknown>,
  ): Promise<APIResponse> {
    return this.request.post('/users/login', {
      data: payload,
    });
  }

  async refresh(token?: string): Promise<APIResponse> {
    return this.request.get('/users/refresh', {
      headers: this.getAuthHeaders(token),
    });
  }

  async logout(token?: string): Promise<APIResponse> {
    return this.request.get('/users/logout', {
      headers: this.getAuthHeaders(token),
    });
  }

  private getAuthHeaders(token?: string): Record<string, string> {
    return token === undefined
      ? {}
      : { Authorization: `Bearer ${token}` };
  }
}