"""
Meeting Insight Orchestrator - FastAPI backend.
Serves UI at localhost:3001; all Webex and transcript prep calls go through this API.
"""
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import settings, meetings, prompt, cache, test, auth

app = FastAPI(
    title="Meeting Insight Orchestrator API",
    description="Backend for Meeting Insight Orchestrator - meetings, transcripts, settings",
    version="0.1.0",
)

_cors_origins = os.getenv("CORS_ALLOW_ORIGINS", "http://localhost:3000,http://localhost:3001")
allow_origins = [origin.strip() for origin in _cors_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(settings.router, prefix="/api/settings", tags=["settings"])
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(auth.router, prefix="/oauth", tags=["auth-compat"])
app.include_router(test.router, prefix="/api/test", tags=["test"])
app.include_router(meetings.router, prefix="/api/meetings", tags=["meetings"])
app.include_router(prompt.router, prefix="/api/prompt", tags=["prompt"])
app.include_router(cache.router, prefix="/api/cache", tags=["cache"])


@app.get("/api/health")
def health():
    return {"status": "ok"}
