from pydantic import BaseModel


class SkillNode(BaseModel):
    id: str
    group: str
    val: int


class SkillLink(BaseModel):
    source: str
    target: str
    weight: int


class SkillGraphResponse(BaseModel):
    nodes: list[SkillNode]
    links: list[SkillLink]
