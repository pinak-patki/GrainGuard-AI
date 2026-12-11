"""Pydantic schemas for authentication, user profiles, and RBAC responses."""

from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

UserRole = Literal["farmer", "warehouse_admin", "platform_admin"]
PublicSignupRole = Literal["farmer", "warehouse_admin"]


class PublicRegisterRequest(BaseModel):
    """Payload for self-service registration (platform_admin is never permitted)."""

    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=200)
    password: str = Field(..., min_length=6, max_length=128)
    role: PublicSignupRole = "farmer"
    organization_name: Optional[str] = Field(default=None, max_length=160)


class PublicRegisterResponse(BaseModel):
    id: str
    email: str
    role: PublicSignupRole
    message: str


class OrganizationSummary(BaseModel):
    """Organization summary attached to a user profile."""

    id: str
    name: str
    region: Optional[str] = None
    is_active: bool = True


class UserProfileResponse(BaseModel):
    """Authenticated user profile and permitted capabilities."""

    id: str
    email: str
    full_name: str
    phone: Optional[str] = None
    role: UserRole
    organization_id: Optional[str] = None
    organization: Optional[OrganizationSummary] = None
    is_active: bool
    created_at: Optional[datetime] = None
    capabilities: List[str] = Field(default_factory=list)


class UserProfileUpdateRequest(BaseModel):
    """Fields a user is permitted to update on their own profile."""

    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=40)


class RbacCheckResponse(BaseModel):
    """Response confirming role-based route authorization."""

    authorized: bool
    required_roles: List[UserRole]
    current_role: UserRole
    user_id: str
