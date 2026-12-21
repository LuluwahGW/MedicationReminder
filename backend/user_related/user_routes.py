from fastapi import APIRouter, Depends, HTTPException , status
from sqlalchemy.orm import Session
from database_utilis_related.models import User, CareGiver, CaregiverInvite, Reminder, Medication
from database_utilis_related.utils import get_db , get_current_user
from .user_schema import UserResponse, UserCreate, UserUpdate
from database_utilis_related.utils import hash_password

router = APIRouter(prefix="/users", tags=["User"])


@router.post("/register", response_model=UserResponse)
def create_user(user: UserCreate, db: Session = Depends(get_db)):

    # Check if email exists
    db_user = db.query(User).filter(User.email == user.email).first()
    if db_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    hashed_password = hash_password(user.password)
    
    new_user = User(
        email=user.email,
        password=hashed_password,
        name=user.name
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@router.patch("/me",response_model=UserResponse) #using /me path due to security reasons + current user for authorization
def update_user(user_update : UserUpdate, db : Session = Depends(get_db),current_user : User = Depends(get_current_user)):
    if user_update.email:
        existing_user = db.query(User).filter(User.email == user_update.email).first()

        if existing_user and existing_user.id != current_user.id:
            raise HTTPException(status_code=400,detail="Email already registered")
        
    for key , value in user_update.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(current_user, key, value)

    db.commit()
    db.refresh(current_user)
    return current_user    

@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(db : Session = Depends(get_db), current_user : User = Depends(get_current_user)):
    # Delete everything that points at the user first (children before parents),
    
    uid = current_user.id
    db.query(Reminder).filter(Reminder.user_id == uid).delete(synchronize_session=False)
    db.query(Medication).filter(Medication.user_id == uid).delete(synchronize_session=False)
    db.query(CaregiverInvite).filter(CaregiverInvite.patient_id == uid).delete(synchronize_session=False)
    #deleting links to any caregiver
    db.query(CareGiver).filter(
        (CareGiver.user_id == uid) |
        (CareGiver.cg_id == uid)
    ).delete(synchronize_session=False)

    db.delete(current_user)
    db.commit()

    return 