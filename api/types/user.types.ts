export interface UserAddress {
  street: string;
  house_number: string | null;
  city: string;
  state: string | null;
  country: string;
  postal_code: string | null;
}

export interface UserProfile {
  id: string;
  provider: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  dob: string;
  email: string;
  totp_enabled: boolean;
  created_at: string;
  address: UserAddress;
}

export interface AdminUserProfile extends UserProfile {
  enabled: boolean;
  role: string;
  failed_login_attempts: number;
}

export interface RegisterUserRequest {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  dob: string;
  phone: string;
  address: UserAddress;
}

export interface RegisterUserResponse {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  dob: string;
  phone: string;
  created_at: string;
  address: UserAddress;
}