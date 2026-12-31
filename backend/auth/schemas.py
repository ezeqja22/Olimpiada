from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from typing import Literal, Optional, List
from datetime import datetime

class EducationDetails(BaseModel):
    student_school: Optional[str] = Field(default=None, max_length=160)
    student_grade: Optional[int] = Field(default=None, ge=1, le=12)
    student_city: Optional[str] = Field(default=None, max_length=100)

    @field_validator("student_school", "student_city", mode="before")
    @classmethod
    def clean_education_text(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value


class RegisterRequest(EducationDetails):
    username: str = Field(min_length=2, max_length=50)
    email: EmailStr
    password: str
    email_notifications: bool = False  # Default to False, user opts in
    marketing_emails: bool = False    # Default to False, user opts in
    # Only decides what the form asks for. It never grants a role: every account starts as an ordinary one.
    account_type: Literal["student", "teacher", "parent"] = "student"
    # Required from students; the parent follows via email, not an account.
    parent_email: Optional[EmailStr] = Field(default=None, max_length=254)

    @model_validator(mode="after")
    def only_students_have_student_details(self):
        if self.account_type != "student":
            self.parent_email = self.student_school = self.student_grade = self.student_city = None
        elif not self.parent_email:
            raise ValueError("A student needs a parent's email")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    token: str

class UserOut(EducationDetails):
    id: int
    username: str
    email: EmailStr
    profile_picture: Optional[str] = None
    created_at: Optional[datetime] = None
    role: Optional[str] = "student"
    is_superuser: bool = False

    class Config:
        from_attributes = True

class PublicUser(BaseModel):
    """The only account fields other members may see. Never add email or auth data here."""
    id: int
    username: str
    profile_picture: Optional[str] = None
    created_at: Optional[datetime] = None
    role: Optional[str] = "student"

    class Config:
        from_attributes = True

class FollowUser(PublicUser):
    bio: Optional[str] = None

class UserUpdate(BaseModel):
    bio: Optional[str] = None
    profile_picture: Optional[str] = None

class PasswordVerifyRequest(BaseModel):
    old_password: str

class PasswordChangeRequest(BaseModel):
    old_password: str
    new_password: str

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

class EmailRequest(BaseModel):
    email: EmailStr

class VerifyEmailRequest(EmailRequest):
    verification_code: str = Field(min_length=1, max_length=20)

class VerificationCodeRequest(BaseModel):
    verification_code: str = Field(min_length=1, max_length=20)

class ReportBase(BaseModel):
    category: str = Field(min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=5000)

class CommentReport(ReportBase):
    comment_id: int

class MessageReport(ReportBase):
    message_id: int

class UserReport(ReportBase):
    user_id: int

CompetitionLevel = Literal["school", "regional", "national", "balkan_european", "international"]

class ProblemCreate(BaseModel):
    title: str
    description: str
    tags: Optional[str] = None
    subject: str
    level: Optional[str] = "Any Level"
    competition_level: Optional[CompetitionLevel] = None
    year: Optional[int] = None
    forum_id: Optional[int] = None  # Link to forum if posted in forum

class ProblemDifficultyResponse(BaseModel):
    # No estimate is returned until the sample is sufficiently large.
    score: Optional[int] = Field(default=None, ge=0, le=100)
    success_rate: Optional[int] = Field(default=None, ge=0, le=100)
    provisional: bool = True


class ProblemResponse(BaseModel):
    id: int
    title: str
    description: str
    tags: Optional[str]
    subject: str
    level: Optional[str]
    competition_level: Optional[str] = None
    difficulty: Optional[ProblemDifficultyResponse] = None
    year: Optional[int]
    author_id: int
    forum_id: Optional[int] = None
    comment_count: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    author: Optional[dict] = None

    class Config:
        from_attributes = True

class CommentCreate(BaseModel):
    text: str
    parent_comment_id: Optional[int] = None
    images: Optional[List[str]] = None

class CommentResponse(BaseModel):
    id: int
    text: str
    author_id: int
    problem_id: int
    parent_comment_id: Optional[int] = None
    is_solution: bool = False
    images: Optional[List[str]] = None
    created_at: datetime
    author: Optional[PublicUser] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class ThreadedCommentResponse(CommentResponse):
    replies: Optional[List['ThreadedCommentResponse']] = []

    class Config:
        from_attributes = True

class VoteCreate(BaseModel):
    vote_type: Literal["like", "dislike"]

class VoteResponse(BaseModel):
    id: int
    user_id: Optional[int] = None  # Set only on the reader's own vote
    problem_id: int
    vote_type: str
    created_at: datetime

    class Config:
        from_attributes = True

class VoteStatusResponse(BaseModel):
    user_vote: Optional[str] = None
    like_count: int
    dislike_count: int

class BookmarkResponse(BaseModel):
    id: int
    user_id: int
    problem_id: int
    created_at: datetime
    problem: ProblemResponse

    class Config:
        from_attributes = True

# Notification schemas
class NotificationPreferencesCreate(BaseModel):
    email_likes: bool = True
    email_comments: bool = True
    email_follows: bool = True
    email_marketing: bool = False
    email_forum_invitations: bool = True
    email_forum_join_requests: bool = True
    email_forum_deleted: bool = True
    in_app_likes: bool = True
    in_app_comments: bool = True
    in_app_follows: bool = True
    in_app_forum_deleted: bool = True
    # Removed push notification fields

class NotificationPreferencesResponse(BaseModel):
    id: int
    user_id: int
    email_likes: bool
    email_comments: bool
    email_follows: bool
    email_marketing: bool
    email_forum_invitations: bool
    email_forum_join_requests: bool
    email_forum_deleted: bool
    in_app_likes: bool
    in_app_comments: bool
    in_app_follows: bool
    in_app_forum_deleted: bool
    # Removed push notification fields
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class NotificationResponse(BaseModel):
    id: int
    user_id: int
    type: str
    title: str
    message: str
    data: Optional[dict] = None  # Add the missing data field
    is_read: bool
    created_at: datetime
    actor: Optional[str] = None
    subject: Optional[str] = None
    answer: Optional[str] = None  # pending, accepted, declined or expired, for invitations and requests

    class Config:
        from_attributes = True

class NotificationCreate(BaseModel):
    user_id: int
    type: str
    title: str
    message: str

# Forum Schemas
class ForumBase(BaseModel):
    title: str
    description: Optional[str] = None
    is_private: bool = False
    max_members: Optional[int] = None
    # Badge fields
    subject: Optional[str] = None
    level: Optional[str] = None
    tags: Optional[str] = None  # Comma-separated string of up to 5 tags

class ForumCreate(ForumBase):
    max_members: Optional[int] = Field(default=None, ge=2)

class ForumUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    is_private: Optional[bool] = None
    # Badge fields
    subject: Optional[str] = None
    level: Optional[str] = None
    tags: Optional[str] = None

class Forum(ForumBase):
    id: int
    creator_id: int
    created_at: datetime
    last_activity: datetime
    member_count: int = 0
    is_member: Optional[bool] = None
    user_role: Optional[str] = None
    has_pending_request: Optional[bool] = None
    is_approved: Optional[bool] = True
    message: Optional[str] = None
    # Only in the member's own list of forums
    unread_count: Optional[int] = None
    last_message: Optional["ForumPreview"] = None
    
    class Config:
        from_attributes = True

class ForumPreview(BaseModel):
    """The newest message of a forum, shortened for a list."""
    author: str
    message_type: str
    text: str
    created_at: datetime

Forum.model_rebuild()

class ForumMembershipBase(BaseModel):
    forum_id: int
    user_id: int
    role: str = "member"

class ForumMembershipCreate(ForumMembershipBase):
    pass

class ForumMembership(ForumMembershipBase):
    id: int
    joined_at: datetime
    is_active: bool = True
    is_banned: Optional[bool] = False
    user: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True


class ForumMessageBase(BaseModel):
    content: str
    message_type: str = "text"
    problem_id: Optional[int] = None
    # Attachment fields
    attachment_url: Optional[str] = None
    attachment_type: Optional[str] = None
    attachment_name: Optional[str] = None

class ForumMessageCreate(ForumMessageBase):
    pass

class ForumMessage(ForumMessageBase):
    id: int
    forum_id: int
    author_id: int
    created_at: datetime
    is_edited: bool = False
    edited_at: Optional[datetime] = None
    is_pinned: bool = False
    author: Optional[PublicUser] = None
    reply_count: Optional[int] = None
    
    class Config:
        from_attributes = True

# Forum Invitation Schemas
class ForumInvitationBase(BaseModel):
    forum_id: int
    invitee_id: int

class ForumInvitationCreate(ForumInvitationBase):
    pass

class ForumInvitation(ForumInvitationBase):
    id: int
    inviter_id: int
    status: str
    created_at: datetime
    responded_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    inviter: Optional[PublicUser] = None
    invitee: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True

class ForumInvitationResponse(BaseModel):
    id: int
    forum_id: int
    inviter_id: int
    invitee_id: int
    status: str
    created_at: datetime
    responded_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    forum: Optional[Forum] = None
    inviter: Optional[PublicUser] = None
    invitee: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True

# Forum Join Request Schemas
class ForumJoinRequestBase(BaseModel):
    forum_id: int
    user_id: int

class ForumJoinRequestCreate(ForumJoinRequestBase):
    pass

class ForumJoinRequest(ForumJoinRequestBase):
    id: int
    status: str
    created_at: datetime
    responded_at: Optional[datetime] = None
    response_message: Optional[str] = None
    user: Optional[PublicUser] = None
    forum: Optional[Forum] = None
    
    class Config:
        from_attributes = True

class ForumJoinRequestResponse(BaseModel):
    id: int
    forum_id: int
    user_id: int
    status: str
    created_at: datetime
    responded_at: Optional[datetime] = None
    response_message: Optional[str] = None
    forum: Optional[Forum] = None
    user: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True

class DraftCreate(BaseModel):
    title: str
    description: str
    subject: str
    level: Optional[str] = "Any Level"
    competition_level: Optional[CompetitionLevel] = None
    year: Optional[int] = None
    tags: Optional[str] = None

class DraftUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    subject: Optional[str] = None
    level: Optional[str] = None
    competition_level: Optional[CompetitionLevel] = None
    year: Optional[int] = None
    tags: Optional[str] = None

class DraftResponse(BaseModel):
    id: int
    title: str
    description: str
    subject: str
    level: Optional[str]
    competition_level: Optional[str] = None
    year: Optional[int]
    tags: Optional[str]
    author_id: int
    created_at: datetime
    updated_at: datetime
    author: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True

class UserOnlineStatusResponse(BaseModel):
    user_id: int
    forum_id: int
    last_heartbeat: datetime
    is_online: bool
    
    class Config:
        from_attributes = True

class ForumReplyCreate(BaseModel):
    content: str
    parent_message_id: Optional[int] = None

class ForumReply(BaseModel):
    id: int
    content: str
    author_id: int
    forum_id: int
    parent_message_id: int
    created_at: datetime
    is_deleted: bool = False
    author: Optional[PublicUser] = None
    
    class Config:
        from_attributes = True

