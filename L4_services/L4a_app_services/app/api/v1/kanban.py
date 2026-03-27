"""Kanban board API endpoints. S2S auth: called from L3 Gateway."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.kanban import (
    BoardResponse,
    StreamResponse,
    StreamCreateRequest,
    TaskResponse,
    TaskCreateRequest,
    TaskUpdateRequest,
)
from app.services.kanban.kanban_service import KanbanService

router = APIRouter(prefix="/kanban", tags=["kanban"])

_KANBAN_SCHEMA_HINT = (
    "Kanban schema or tables may be missing. Run docs/setup/create-kanban-schema.sql "
    "and create-kanban-permissions.sql against the App DB."
)


@router.get("/boards/by-slug/{slug}", response_model=BoardResponse, status_code=status.HTTP_200_OK)
async def get_board_by_slug(
    req: Request,
    slug: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BoardResponse:
    """Get board by slug (e.g. finance-main)."""
    try:
        board = KanbanService.get_board_by_slug(db, slug)
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_KANBAN_SCHEMA_HINT} Error: {e!s}",
        ) from e
    if not board:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Board with slug '{slug}' not found")
    return board


@router.get("/boards/{board_id}/streams", response_model=list[StreamResponse], status_code=status.HTTP_200_OK)
async def list_streams(
    req: Request,
    board_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """List streams for a board."""
    try:
        return KanbanService.get_streams(db, board_id)
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_KANBAN_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.post("/boards/{board_id}/streams", response_model=StreamResponse, status_code=status.HTTP_201_CREATED)
async def create_stream(
    req: Request,
    board_id: UUID,
    body: StreamCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Add a stream to a board."""
    stream = KanbanService.add_stream(db, board_id, body)
    if not stream:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Stream already exists for this key or board not found",
        )
    return stream


@router.delete("/boards/{board_id}/streams/{stream_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_stream(
    req: Request,
    board_id: UUID,
    stream_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Remove a stream from a board. Idempotent: returns 204 even if stream already missing."""
    KanbanService.remove_stream(db, stream_id, board_id)
    return None


@router.get("/boards/{board_id}/tasks", response_model=list[TaskResponse], status_code=status.HTTP_200_OK)
async def list_tasks(
    req: Request,
    board_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """List all tasks for a board."""
    try:
        return KanbanService.get_tasks(db, board_id)
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_KANBAN_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.post("/boards/{board_id}/tasks", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    req: Request,
    board_id: UUID,
    body: TaskCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Create a task (or project/subtask)."""
    return KanbanService.create_task(db, board_id, body)


@router.get("/tasks/{task_id}", response_model=TaskResponse, status_code=status.HTTP_200_OK)
async def get_task(
    req: Request,
    task_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Get a single task by ID."""
    task = KanbanService.get_task(db, task_id)
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task


@router.post(
    "/boards/{board_id}/tasks/{task_id}/generate-recurrence-instances",
    response_model=list[TaskResponse],
    status_code=status.HTTP_200_OK,
)
async def generate_recurrence_instances(
    req: Request,
    board_id: UUID,
    task_id: UUID,
    months_ahead: int = 24,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Create instance rows for a recurring project (template). Returns list of created instance projects."""
    try:
        created = KanbanService.generate_recurrence_instances(db, board_id, task_id, months_ahead=months_ahead)
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_KANBAN_SCHEMA_HINT} Error: {e!s}",
        ) from e
    return created


@router.patch("/tasks/{task_id}", response_model=TaskResponse, status_code=status.HTTP_200_OK)
async def update_task(
    req: Request,
    task_id: UUID,
    body: TaskUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Update a task (e.g. move column, edit fields)."""
    task = KanbanService.update_task(db, task_id, body)
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    request: Request,
    task_id: UUID,
    future_only: bool = Query(False, description="Delete template and future instances only"),
    current_only: bool = Query(False, description="Delete only this occurrence, keep series"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Delete a task. For recurring tasks supports future_only/current_only scopes."""
    try:
        ok = KanbanService.delete_task(
            db,
            task_id,
            future_only=future_only,
            current_only=current_only,
        )
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error while deleting task: {e!s}",
        ) from e
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error deleting task: {e!s}",
        ) from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return None
