from fastapi import APIRouter, Depends

from app.services.auth_service import require_pro
from app.api.vacancies import router as vacancies_router
from app.api.stats import router as stats_router
from app.api.analytics import router as analytics_router
from app.api.recommendations import router as recommendations_router
from app.api.parser import router as parser_router
from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.notifications import router as notifications_router
from app.api.inbox import router as inbox_router
from app.api.admin import router as admin_router
from app.api.admin_cloud import router as admin_cloud_router
from app.api.admin_livekit import router as admin_livekit_router
from app.api.admin_reviews import router as admin_reviews_router
from app.api.skill_gap import router as skill_gap_router
from app.api.saved_searches import router as saved_searches_router
from app.api.favorites import router as favorites_router
from app.api.employer import router as employer_router
from app.api.employer_vacancies import router as employer_vacancies_router
from app.api.employer_candidates import router as employer_candidates_router
from app.api.employer_members import router as employer_members_router
from app.api.invitations import router as invitations_router
from app.api.company_reviews import router as company_reviews_router
from app.api.channels import router as channels_router
from app.api.channel_features import router as channel_features_router
from app.api.channel_membership import router as channel_membership_router
from app.api.direct_messages import router as dm_router
from app.api.dm_relations import router as dm_relations_router
from app.api.ws import router as ws_router
from app.api.global_search import router as global_search_router
from app.api.analytics_tracking import router as analytics_tracking_router
from app.api.calendar import router as calendar_router
from app.api.ai_proxy import router as ai_proxy_router
from app.api.employer_chat import router as employer_chat_router
from app.api.employer_files import router as employer_files_router
from app.api.student_portfolio import router as student_portfolio_router
from app.api.sandbox import router as sandbox_router
from app.api.neuro_lawyer import router as neuro_lawyer_router
from app.api.push import router as push_router
from app.api.admin_metrics import router as admin_metrics_router
from app.api.admin_ai_analyst import router as admin_ai_analyst_router
from app.api.admin_hypotheses import router as admin_hypotheses_router
from app.api.admin_email import router as admin_email_router
from app.api.salary import router as salary_router
from app.api.payments import router as payments_router
from app.api.vacancy_interactions import router as interactions_router
from app.api.telegram_webhook import router as telegram_webhook_router
from app.api.health import router as health_router
from app.api.integrations_oauth import router as integrations_oauth_router
from app.api.integrations_webhooks import router as integrations_webhooks_router
from app.api.admin_compliance import router as admin_compliance_router
from app.api.onboarding_construction import router as onboarding_construction_router
from app.api.outcome import router as outcome_router
from app.api.employer_construction_vacancies import router as employer_construction_vacancies_router
from app.api.ml_admin import router as ml_admin_router
from app.api.side_jobs import router as side_jobs_router
from app.api.side_job_cards import router as side_job_cards_router
from app.api.side_job_handshake import router as side_job_handshake_router
from app.api.side_job_applications import router as side_job_applications_router
from app.api.side_job_assignees import router as side_job_assignees_router
from app.api.side_job_submissions import router as side_job_submissions_router
from app.api.side_job_disputes import router as side_job_disputes_router
from app.api.side_job_chat import router as side_job_chat_router
from app.api.audio import router as audio_router
from app.api.side_job_uploads import router as side_job_uploads_router
from app.api.admin_side_jobs import router as admin_side_jobs_router
from app.api.wallet import router as wallet_router
from app.api.reputation import router as reputation_router
from app.api.internships.admin_periods import router as internship_admin_periods_router
from app.api.internships.periods import router as internship_periods_router
from app.api.internships.companies import router as internship_companies_router
from app.api.internships.students import router as internship_students_router
from app.api.internships.applications import router as internship_applications_router
from app.api.internships.agreements import router as internship_agreements_router
from app.api.internships.reviews import router as internship_reviews_router
from app.api.internships.trajectory import router as internship_trajectory_router
from app.api.internships.chat import router as internship_chat_router
from app.api.trajectory import router as trajectory_router

api_router = APIRouter()

api_router.include_router(health_router)
api_router.include_router(audio_router)
api_router.include_router(ws_router)
api_router.include_router(global_search_router)
api_router.include_router(auth_router)
api_router.include_router(vacancies_router)
api_router.include_router(stats_router)
api_router.include_router(analytics_router)
api_router.include_router(recommendations_router)
api_router.include_router(parser_router)
api_router.include_router(chat_router)
api_router.include_router(notifications_router)
api_router.include_router(inbox_router)
api_router.include_router(admin_router)
api_router.include_router(admin_cloud_router)
api_router.include_router(admin_livekit_router)
api_router.include_router(admin_reviews_router)
api_router.include_router(skill_gap_router)
api_router.include_router(saved_searches_router)
api_router.include_router(favorites_router)
api_router.include_router(employer_router)
api_router.include_router(employer_vacancies_router)
api_router.include_router(employer_candidates_router)
api_router.include_router(employer_members_router)
api_router.include_router(invitations_router)
api_router.include_router(company_reviews_router)
api_router.include_router(channels_router, dependencies=[Depends(require_pro)])
api_router.include_router(channel_features_router, dependencies=[Depends(require_pro)])
api_router.include_router(channel_membership_router, dependencies=[Depends(require_pro)])
api_router.include_router(dm_router, dependencies=[Depends(require_pro)])
api_router.include_router(dm_relations_router, dependencies=[Depends(require_pro)])
api_router.include_router(analytics_tracking_router)
api_router.include_router(calendar_router)
api_router.include_router(ai_proxy_router)
api_router.include_router(employer_chat_router)
api_router.include_router(employer_files_router)
api_router.include_router(student_portfolio_router)
api_router.include_router(sandbox_router)
api_router.include_router(neuro_lawyer_router)
api_router.include_router(push_router)
api_router.include_router(admin_metrics_router)
api_router.include_router(admin_ai_analyst_router)
api_router.include_router(admin_hypotheses_router)
api_router.include_router(admin_email_router)
api_router.include_router(salary_router)
api_router.include_router(payments_router)
api_router.include_router(interactions_router)
api_router.include_router(telegram_webhook_router)
api_router.include_router(integrations_oauth_router)
api_router.include_router(integrations_webhooks_router)
api_router.include_router(admin_compliance_router)
api_router.include_router(onboarding_construction_router)
api_router.include_router(outcome_router)
api_router.include_router(employer_construction_vacancies_router)
api_router.include_router(ml_admin_router)
api_router.include_router(side_jobs_router)
api_router.include_router(side_job_cards_router)
api_router.include_router(side_job_handshake_router)
api_router.include_router(side_job_applications_router)
api_router.include_router(side_job_assignees_router)
api_router.include_router(side_job_submissions_router)
api_router.include_router(side_job_disputes_router)
api_router.include_router(side_job_chat_router)
api_router.include_router(side_job_uploads_router)
api_router.include_router(admin_side_jobs_router)
api_router.include_router(wallet_router)
api_router.include_router(reputation_router)
api_router.include_router(internship_admin_periods_router)
api_router.include_router(internship_periods_router)
api_router.include_router(internship_companies_router)
api_router.include_router(internship_students_router)
api_router.include_router(internship_applications_router)
api_router.include_router(internship_agreements_router)
api_router.include_router(internship_reviews_router)
api_router.include_router(internship_trajectory_router)
api_router.include_router(internship_chat_router)
api_router.include_router(trajectory_router)
