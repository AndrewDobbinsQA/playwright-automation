import { APIRequestContext, APIResponse } from '@playwright/test';
import { RegisterUserRequest } from '../types/user.types';

export class UsersApi {
  constructor(private readonly request: APIRequestContext) {}

  async getCurrentUser(token?: string): Promise<APIResponse> {
    return this.request.get('/users/me', {
      headers: this.getAuthHeaders(token),
    });
  }

  async registerUser(user: RegisterUserRequest): Promise<APIResponse> {
    return this.request.post('/users/register', {
      data: user,
    });
  }

  async getUser(userId: string, token: string): Promise<APIResponse> {
    return this.request.get(`/users/${userId}`, {
      headers: this.getAuthHeaders(token),
    });
  }

  async deleteUser(userId: string, token: string): Promise<APIResponse> {
    return this.request.delete(`/users/${userId}`, {
      headers: this.getAuthHeaders(token),
    });
  }

  private getAuthHeaders(token?: string): Record<string, string> {
    return token === undefined
      ? {}
      : { Authorization: `Bearer ${token}` };
  }
}