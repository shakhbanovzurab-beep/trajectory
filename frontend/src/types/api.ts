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

export type VacancyFormat = "online" | "office" | "hybrid";
export type VacancyStatus = "draft" | "published" | "closed";
export type VacancyVisibility = "own_university" | "cross_university" | "public";

export interface Vacancy {
  id: number;
  employer_id: number;
  university_id: number | null;
  title: string;
  description: string;
  tasks: string;
  requirements: string;
  required_skills: string[];
  paid: boolean;
  payment_terms: string;
  places: number;
  format: VacancyFormat;
  period_label: string;
  start_date: string | null;
  end_date: string | null;
  course_filter: number[];
  visibility: VacancyVisibility;
  status: VacancyStatus;
  published_at: string | null;
  created_at: string;
  employer_name: string;
}

export type ApplicationStatus =
  | "new"
  | "shortlisted"
  | "interview"
  | "offer"
  | "accepted"
  | "rejected"
  | "withdrawn";

export interface ApplicationTimelineEntry {
  ts: string;
  status: ApplicationStatus;
  actor_id: number;
}

export interface Application {
  id: number;
  vacancy_id: number;
  student_id: number;
  cover_letter: string;
  status: ApplicationStatus;
  timeline: ApplicationTimelineEntry[];
  created_at: string;
  updated_at: string;
  student_full_name: string;
  student_username: string | null;
  vacancy_title: string;
}

export interface ScoreComponents {
  skills: number;
  course: number;
  direction: number;
}

export interface VacancyRecommendation {
  vacancy: Vacancy;
  score: number;
  components: ScoreComponents;
}
