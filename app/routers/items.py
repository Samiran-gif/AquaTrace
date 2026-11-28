"""Items CRUD endpoints (in-memory)."""

from fastapi import APIRouter, status

from app.core.store import item_store
from app.schemas.item import ItemCreate, ItemRead, ItemUpdate

router = APIRouter(prefix="/items", tags=["items"])


@router.get("", response_model=list[ItemRead])
def list_items() -> list[dict]:
    return item_store.list()


@router.post("", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
def create_item(payload: ItemCreate) -> dict:
    return item_store.create(payload.name, payload.description)


@router.get("/{item_id}", response_model=ItemRead)
def get_item(item_id: int) -> dict:
    return item_store.get(item_id)


@router.patch("/{item_id}", response_model=ItemRead)
def update_item(item_id: int, payload: ItemUpdate) -> dict:
    changes = payload.model_dump(exclude_unset=True)
    return item_store.update(item_id, changes)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(item_id: int) -> None:
    item_store.delete(item_id)
