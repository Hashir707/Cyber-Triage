"""
Cyber Triage Tool - Main FastAPI Application
Digital Forensic Intelligence Platform
"""
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
import os
from dotenv import load_dotenv

from database.database import init_db, close_db, get_db
from api.routes import cases, evidence, artifacts, iocs, analysis, timeline, reports, auth

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events"""
    # Startup
    print("🚀 Starting Cyber Triage Tool...")
    await init_db()
    print("✅ Database initialized")

    # Create required directories
    os.makedirs(os.getenv("EVIDENCE_DIR", "./evidence"), exist_ok=True)
    os.makedirs(os.getenv("REPORTS_DIR", "./reports"), exist_ok=True)
    print("✅ Directories ready")
    print("🔍 API running at: http://localhost:8000")
    print("📚 API Docs at:    http://localhost:8000/docs")

    yield

    # Shutdown
    await close_db()
    print("🛑 Server shut down cleanly")


# Create FastAPI app
app = FastAPI(
    title="Cyber Triage Tool",
    description="Digital Forensic Intelligence Platform — Streamlining Forensic Investigations",
    version="1.0.0",
    lifespan=lifespan,
)

# ── CORS Middleware (allows frontend to call backend) ──
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # In production, replace with your domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Serve Frontend Static Files ──
# Serves Cyber_triage/index.html at http://localhost:8000/
if os.path.exists("Cyber_triage"):
    app.mount("/static", StaticFiles(directory="Cyber_triage"), name="static")


# ── Register API Routes ──
app.include_router(auth.router,      prefix="/api/auth",      tags=["Authentication"])
app.include_router(cases.router,     prefix="/api/cases",     tags=["Cases"])
app.include_router(evidence.router,  prefix="/api/evidence",  tags=["Evidence"])
app.include_router(artifacts.router, prefix="/api/artifacts", tags=["Artifacts"])
app.include_router(iocs.router,      prefix="/api/iocs",      tags=["IOCs"])
app.include_router(analysis.router,  prefix="/api/analysis",  tags=["AI/ML Analysis"])
app.include_router(timeline.router,  prefix="/api/timeline",  tags=["Timeline"])
app.include_router(reports.router,   prefix="/api/reports",   tags=["Reports"])


# ── Health Check ──
@app.get("/api/health", tags=["Health"])
async def health_check():
    return {
        "status": "online",
        "service": "Cyber Triage Tool",
        "version": "1.0.0",
    }


# ── Dashboard Stats Endpoint ──
@app.get("/api/dashboard/stats", tags=["Dashboard"])
async def dashboard_stats(db=Depends(get_db)):
    """Get overview statistics for the dashboard"""
    from sqlalchemy import select, func
    from database.models import Case, Artifact, IOC, TimelineEvent

    try:
        cases_count = (await db.execute(select(func.count(Case.id)))).scalar() or 0
        artifacts_count = (await db.execute(select(func.count(Artifact.id)))).scalar() or 0
        iocs_count = (await db.execute(select(func.count(IOC.id)))).scalar() or 0
        events_count = (await db.execute(select(func.count(TimelineEvent.id)))).scalar() or 0

        # Get highest risk case
        high_risk = (await db.execute(
            select(Case).order_by(Case.risk_score.desc()).limit(1)
        )).scalar_one_or_none()

        return {
            "total_cases": cases_count,
            "total_artifacts": artifacts_count,
            "total_iocs": iocs_count,
            "total_events": events_count,
            "highest_risk_score": high_risk.risk_score if high_risk else 0,
            "highest_risk_level": high_risk.risk_level if high_risk else "low",
            "highest_risk_case": high_risk.case_id if high_risk else None,
        }
    except Exception as e:
        return {
            "total_cases": 0,
            "total_artifacts": 0,
            "total_iocs": 0,
            "total_events": 0,
            "highest_risk_score": 0,
            "highest_risk_level": "low",
            "highest_risk_case": None,
        }


# ── Root redirect to frontend ──
@app.get("/")
async def root():
    from fastapi.responses import FileResponse
    if os.path.exists("Cyber_triage/index.html"):
        return FileResponse("Cyber_triage/index.html")
    return {"message": "Cyber Triage API is running. Visit /docs for API documentation."}
