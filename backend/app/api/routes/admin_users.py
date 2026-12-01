import secrets
import string
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import hash_password
from app.models.user import User
from app.models.enums import UserRole
from app.api.deps import require_admin

router = APIRouter(prefix="/api/admin/staff", tags=["admin-users"])


class StaffOut(BaseModel):
    id: int
    name: str
    phone: str
    email: str | None = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class StaffCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    phone: str = Field(min_length=8, max_length=20)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=6)  # blank = generate one


class StaffUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    email: EmailStr | None = None
    clear_email: bool = False
    is_active: bool | None = None


class ResetPasswordIn(BaseModel):
    new_password: str | None = Field(default=None, min_length=6)  # blank = generate one


def _temp_password() -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(10))


def _get_staff(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if not user or user.role != UserRole.admin:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.get("", response_model=list[StaffOut])
def list_staff(db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    return db.query(User).filter(User.role == UserRole.admin).order_by(User.created_at.desc()).all()


@router.post("")
def create_staff(payload: StaffCreateIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    """New admin-role login (web + StockCheck app). If no password is sent
    one is generated and returned ONCE in this response."""
    phone = payload.phone.strip().replace(" ", "")
    if db.query(User).filter(User.phone == phone, User.role == UserRole.admin).first():
        raise HTTPException(status_code=400, detail="An admin with this phone number already exists")
    if payload.email and db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=400, detail="This email is already used by another account")

    password = payload.password or _temp_password()
    user = User(
        name=payload.name.strip(),
        phone=phone,
        email=payload.email,
        password_hash=hash_password(password),
        role=UserRole.admin,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"user": StaffOut.model_validate(user), "password": password, "generated": payload.password is None}


@router.patch("/{user_id}", response_model=StaffOut)
def update_staff(user_id: int, payload: StaffUpdateIn, db: Session = Depends(get_db), me: User = Depends(require_admin)):
    user = _get_staff(db, user_id)
    if payload.is_active is False:
        if user.id == me.id:
            raise HTTPException(status_code=400, detail="You cannot deactivate your own account")
        others = db.query(User).filter(User.role == UserRole.admin, User.is_active.is_(True), User.id != user.id).count()
        if others == 0:
            raise HTTPException(status_code=400, detail="At least one active admin must remain")
    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.clear_email:
        user.email = None
    elif payload.email is not None:
        clash = db.query(User).filter(User.email == payload.email, User.id != user.id).first()
        if clash:
            raise HTTPException(status_code=400, detail="This email is already used by another account")
        user.email = payload.email
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return user


@router.post("/{user_id}/reset-password")
def reset_staff_password(user_id: int, payload: ResetPasswordIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    """Admin sets (or generates) a new password for a staff login. The new
    password is returned once so it can be handed over."""
    user = _get_staff(db, user_id)
    password = payload.new_password or _temp_password()
    user.password_hash = hash_password(password)
    db.commit()
    return {"password": password, "generated": payload.new_password is None}
