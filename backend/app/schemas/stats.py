from pydantic import BaseModel


class NameValue(BaseModel):
    name: str
    value: int


class SkillStat(BaseModel):
    name: str
    count: int
    avgSalary: int


class SalaryBucket(BaseModel):
    range: str
    count: int


class DailyTrend(BaseModel):
    date: str
    count: int


class DashboardStats(BaseModel):
    totalVacancies: int
    avgSalary: int
    mostDemandedSkill: str
    newThisWeek: int
    directionDistribution: list[NameValue]
    topSkills: list[SkillStat]
    salaryDistribution: list[SalaryBucket]
    dailyTrend: list[DailyTrend]
