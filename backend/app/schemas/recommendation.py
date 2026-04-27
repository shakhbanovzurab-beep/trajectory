from pydantic import BaseModel

from app.schemas.vacancy import VacancySchema


class RecommendationItem(BaseModel):
    vacancy: VacancySchema
    match_score: int
    explanation: str
