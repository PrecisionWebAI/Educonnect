"""The Insights group's router: reports."""

from fastapi import APIRouter

from .analytics.router import router as analytics
from .reports.router import router as reports

router = APIRouter()
router.include_router(reports, prefix="/reports", tags=["Reports"])
router.include_router(analytics, prefix="/analytics", tags=["Analytics"])
