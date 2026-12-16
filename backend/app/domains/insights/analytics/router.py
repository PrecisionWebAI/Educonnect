from fastapi import APIRouter, Depends, Query
from sqlmodel import Session

from app.core.db import get_session
from app.domains.auth.dependencies import RequirePermission

from . import service
from .schemas import RosterRead

router = APIRouter()


@router.get("/roster", response_model=RosterRead)
def read_roster(
    year: str | None = Query(
        default=None,
        description="Academic year name, e.g. 2026-27. Defaults to the current one.",
    ),
    session: Session = Depends(get_session),
    current_user=Depends(RequirePermission("analytics.read")),
):
    """The facts every Analytics tab is built from (student x month aggregates)."""
    return service.roster(session, year)
