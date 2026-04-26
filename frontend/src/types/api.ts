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
  vacancy_employer_id: number;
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

export interface DirectThread {
  id: number;
  peer_id: number;
  peer_name: string;
  peer_username: string | null;
  application_id: number | null;
  last_message_at: string | null;
  unread_count: number;
  created_at: string;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  by_me: boolean;
}

export interface DirectMessage {
  id: number;
  thread_id: number;
  sender_id: number;
  body: string;
  is_read: boolean;
  read_at: string | null;
  reply_to_id: number | null;
  deleted_at: string | null;
  created_at: string;
  mentions: number[];
  reactions: ReactionSummary[];
}

export interface Channel {
  id: number;
  slug: string;
  name: string;
  description: string;
  admin_only: boolean;
  sort_order: number;
  icon: string;
  unread_count: number;
  muted: boolean;
  members_count: number;
  last_message_preview: string;
  last_message_at: string | null;
}

export interface ChannelMessage {
  id: number;
  channel_id: number;
  sender_id: number;
  sender_name: string;
  sender_username: string | null;
  sender_role: UserRole;
  body: string;
  message_type: string;
  reply_to_id: number | null;
  deleted_at: string | null;
  mentions: number[];
  reactions: ReactionSummary[];
  created_at: string;
}

export interface ChannelMember {
  id: number;
  full_name: string;
  username: string | null;
  role: UserRole;
  is_online: boolean;
}

export interface ChannelBan {
  id: number;
  channel_id: number;
  user_id: number;
  banned_by: number | null;
  reason: string;
  created_at: string;
}

export interface UserSearchResult {
  id: number;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
}

export interface SearchVacancy {
  id: number;
  title: string;
  company: string;
  format: VacancyFormat | null;
  paid: boolean;
  payment_terms: string;
}

export interface SearchSkill {
  name: string;
  count: number;
}

export interface SearchPerson {
  id: number;
  name: string;
  username: string | null;
  avatar_url: string;
  role: UserRole | null;
}

export interface SearchChannel {
  slug: string;
  name: string;
  description: string;
}

export interface SearchChannelMessage {
  type: "channel";
  message_id: number;
  channel_slug: string;
  channel_name: string;
  sender_name: string;
  text: string;
  created_at: string | null;
}

export interface SearchDmMessage {
  type: "dm";
  message_id: number;
  thread_id: number;
  peer_id: number;
  sender_name: string;
  text: string;
  created_at: string | null;
}

export type SearchMessage = SearchChannelMessage | SearchDmMessage;

export interface GlobalSearchResults {
  vacancies: SearchVacancy[];
  skills: SearchSkill[];
  people: SearchPerson[];
  channels: SearchChannel[];
  messages: SearchMessage[];
}
