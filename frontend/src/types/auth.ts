export type UserRole = "farmer" | "warehouse_admin" | "platform_admin";

export interface OrganizationSummary {
  id: string;
  name: string;
  region?: string | null;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  role: UserRole;
  organization_id?: string | null;
  organization?: OrganizationSummary | null;
  is_active: boolean;
  created_at?: string | null;
  capabilities: string[];
}
