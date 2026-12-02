"""Purchases repository - handles all database operations for purchases."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from common.db import execute_delete, execute_insert, execute_query, execute_update
from common.logger import setup_logger
from pydantic import BaseModel

logger = setup_logger(__name__)


# Domain models
class PurchaseEntity(BaseModel):
    """Purchase entity from database."""

    id: UUID
    item_id: UUID
    purchased_by: UUID
    group_id: UUID
    purchased_at: datetime

    class Config:
        from_attributes = True


class ShoppingListEntity(BaseModel):
    """A purchase joined with its item, owner and group, for the claimer's shopping list."""

    item_id: UUID
    group_id: UUID
    group_name: str
    owner_id: UUID
    owner_name: str
    name: str
    description: str | None = None
    url: str | None = None
    price: Decimal | None = None
    photo_url: str | None = None
    purchased_at: datetime
    bought_at: datetime | None = None


class PurchasesRepository:
    """Repository for purchases data access."""

    def get_purchase(self, item_id: str, group_id: str) -> PurchaseEntity | None:
        """Get purchase record for an item in a group."""
        query = """
            SELECT id, item_id, purchased_by, group_id, purchased_at
            FROM purchases
            WHERE item_id = %s AND group_id = %s
        """
        result = execute_query(query, (item_id, group_id), fetch_one=True)
        return PurchaseEntity(**result) if result else None

    def create_purchase(
        self, item_id: str, purchased_by: str, group_id: str
    ) -> PurchaseEntity | None:
        """Create a purchase record."""
        query = """
            INSERT INTO purchases (item_id, purchased_by, group_id)
            VALUES (%s, %s, %s)
            RETURNING id, item_id, purchased_by, group_id, purchased_at
        """
        result = execute_insert(query, (item_id, purchased_by, group_id))
        return PurchaseEntity(**result) if result else None

    def delete_purchase(self, item_id: str, group_id: str, purchased_by: str) -> int:
        """Delete a purchase record. Returns number of rows deleted."""
        query = """
            DELETE FROM purchases
            WHERE item_id = %s AND group_id = %s AND purchased_by = %s
        """
        return execute_delete(query, (item_id, group_id, purchased_by))

    def item_is_assigned_to_group(self, item_id: str, group_id: str) -> bool:
        """Check if item is assigned to group."""
        query = """
            SELECT 1 FROM item_group_assignments
            WHERE item_id = %s AND group_id = %s
        """
        result = execute_query(query, (item_id, group_id), fetch_one=True)
        return result is not None

    def item_is_claimed_anywhere(self, item_id: str) -> bool:
        """Check if item has been claimed in ANY group."""
        query = """
            SELECT 1 FROM purchases
            WHERE item_id = %s
            LIMIT 1
        """
        result = execute_query(query, (item_id,), fetch_one=True)
        return result is not None

    def get_purchase_by_item(self, item_id: str) -> PurchaseEntity | None:
        """Get purchase record for an item (regardless of group)."""
        query = """
            SELECT id, item_id, purchased_by, group_id, purchased_at
            FROM purchases
            WHERE item_id = %s
            LIMIT 1
        """
        result = execute_query(query, (item_id,), fetch_one=True)
        return PurchaseEntity(**result) if result else None

    def delete_purchase_by_item(self, item_id: str, purchased_by: str) -> int:
        """Delete a purchase record by item_id (regardless of group). Returns number of rows deleted."""
        query = """
            DELETE FROM purchases
            WHERE item_id = %s AND purchased_by = %s
        """
        return execute_delete(query, (item_id, purchased_by))

    def get_shopping_list(self, user_id: str) -> list[ShoppingListEntity]:
        """Get every item the user has claimed, with item, owner and group details.

        Only includes claims that are still valid for the user:
        - the user is still a member of the group the claim was made in
        - the item is still shared with that group
        - the owner hasn't marked the item as received
        """
        query = """
            SELECT pur.item_id, pur.group_id, g.name AS group_name,
                   wi.user_id AS owner_id, owner.name AS owner_name,
                   wi.name, wi.description, wi.url, wi.price, wi.photo_url,
                   pur.purchased_at, pur.bought_at
            FROM purchases pur
            JOIN wishlist_items wi ON wi.id = pur.item_id
            JOIN profiles owner ON owner.id = wi.user_id
            JOIN groups g ON g.id = pur.group_id
            JOIN group_memberships gm
              ON gm.group_id = pur.group_id AND gm.user_id = pur.purchased_by
            JOIN item_group_assignments iga
              ON iga.item_id = pur.item_id AND iga.group_id = pur.group_id
            WHERE pur.purchased_by = %s AND wi.received_at IS NULL
            ORDER BY owner.name, pur.purchased_at
        """
        results = execute_query(query, (user_id,))
        return [ShoppingListEntity(**row) for row in results]

    def set_bought(self, item_id: str, purchased_by: str, bought: bool) -> int:
        """Mark the user's claim on an item as bought or not bought.

        Keeps the original bought time if it's already set. Returns rows updated
        (0 when the user has no claim on the item).
        """
        query = """
            UPDATE purchases
            SET bought_at = CASE WHEN %s THEN COALESCE(bought_at, NOW()) ELSE NULL END
            WHERE item_id = %s AND purchased_by = %s
        """
        return execute_update(query, (bought, item_id, purchased_by))
