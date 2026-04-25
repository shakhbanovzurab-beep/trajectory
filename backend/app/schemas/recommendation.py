"""DTO для рекомендаций."""

from pydantic import BaseModel

from app.schemas.vacancy import VacancyPublic


class ScoreComponentsPublic(BaseModel):
    skills: float
    course: float
    direction: float


class VacancyRecommendation(BaseModel):
    vacancy: VacancyPublic
    score: float
    components: ScoreComponentsPublic
