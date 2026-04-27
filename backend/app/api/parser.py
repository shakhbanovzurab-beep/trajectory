import asyncio

from fastapi import APIRouter, Depends

from app.parser.parser import run_parser, parser_status
from app.parser.reclassify import run_reclassify, reclassify_status
from app.services.auth_service import get_admin_user

router = APIRouter(dependencies=[Depends(get_admin_user)])


@router.post("/parser/run")
async def trigger_parser():
    if parser_status["status"] == "running":
        return {"status": "already_running", "detail": "Parser is already running"}
    asyncio.create_task(run_parser())
    return {"status": "started"}


@router.post("/parser/reclassify")
async def trigger_reclassify():
    if reclassify_status["status"] == "running":
        return {"status": "already_running"}
    asyncio.create_task(run_reclassify())
    return {"status": "started"}


@router.get("/parser/reclassify/status")
async def get_reclassify_status():
    return reclassify_status


@router.get("/parser/status")
async def get_parser_status():
    return parser_status


@router.post("/parser/dsj/run")
async def trigger_dsj_parser():
    from app.parser.dsj_parser import run_dsj_parser, dsj_parser_status

    if dsj_parser_status["status"] == "running":
        return {"status": "already_running", "detail": "DSJ parser is already running"}
    asyncio.create_task(run_dsj_parser())
    return {"status": "started"}


@router.get("/parser/dsj/status")
async def get_dsj_parser_status():
    from app.parser.dsj_parser import dsj_parser_status

    return dsj_parser_status
