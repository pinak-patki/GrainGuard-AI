"""Pydantic schemas for the RBAC-grounded GrainGuard AI Assistant (Module 11)."""

from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=2000)
    storage_unit_id: Optional[str] = None
    batch_id: Optional[str] = None
    history: List[ChatMessage] = Field(default_factory=list, max_length=10)


class AssistantSourceSummary(BaseModel):
    authorized_units: int
    authorized_batches: int
    recent_readings_used: int
    simulated_readings_in_context: int
    manual_readings_in_context: int
    open_alerts_in_context: int
    assessments_in_context: int


class AssistantChatResponse(BaseModel):
    answer: str
    provider: str
    model: str
    llm_configured: bool
    context_summary: AssistantSourceSummary
    generated_at: datetime
