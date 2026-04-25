export type UserRole = "student" | "employer" | "admin" | "moderator" | "superadmin";

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface UserPublic {
  id: number;
  email: string;
  username: string | null;
  full_name: string;
  role: UserRole;
  university_id: number | null;
  onboarding_completed: boolean;
  is_email_verified: boolean;
  avatar_url: string;
}

export interface UsernameCheck {
  valid: boolean;
  available: boolean;
}

export interface FileItem {
  key: string;
  size: number;
  last_modified: string;
  url: string;
}

export interface UniversityPublic {
  id: number;
  slug: string;
  name: string;
  city: string;
}

export interface StudentProfile {
  user_id: number;
  faculty: string;
  program: string;
  course: number | null;
  gpa: number | null;
  bio: string;
  goals: string;
  direction: string;
  skills: string[];
  portfolio_links: string[];
  portfolio_files: string[];
  video_url: string;
}

export interface EmployerProfile {
  user_id: number;
  company_name: string;
  inn: string;
  industry: string;
  size: string;
  logo_url: string;
  website: string;
  description: string;
  contact_person: string;
  contact_phone: string;
  verified: boolean;
}
