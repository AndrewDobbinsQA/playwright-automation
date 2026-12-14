export interface CustomerProfileRecord {
  id: string;
  provider: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  street: string | null;
  house_number: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  totp_enabled: number;
}
