"""Integration tests for PurchasesService."""

from typing import Any
from uuid import uuid4

import pytest
from services.groups_service import ForbiddenError, NotFoundError
from services.purchases_service import ConflictError, PurchasesService


@pytest.fixture
def purchases_service() -> PurchasesService:
    """Create a PurchasesService instance."""
    return PurchasesService()


@pytest.fixture
def second_profile(clean_db: Any) -> dict[str, Any]:
    """Create a second user profile for testing purchases."""
    user_id = uuid4()
    email = f"buyer-{uuid4()}@example.com"

    cursor = clean_db.cursor()
    cursor.execute(
        """
        INSERT INTO profiles (id, email, name)
        VALUES (%s, %s, %s)
        RETURNING id, email, name, created_at, updated_at
        """,
        (str(user_id), email, "Buyer User")
    )

    result = cursor.fetchone()
    clean_db.commit()
    cursor.close()

    return {
        "id": str(result[0]),
        "email": result[1],
        "name": result[2],
    }


@pytest.fixture
def wishlist_item_for_purchase(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], second_profile: dict[str, Any]
) -> dict[str, Any]:
    """Create a wishlist item that can be purchased."""
    cursor = clean_db.cursor()

    # Add second user to group
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], sample_group["id"], "member")
    )

    # Create wishlist item
    cursor.execute(
        """
        INSERT INTO wishlist_items (user_id, name, description, price, rank)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING id
        """,
        (sample_profile["id"], "Purchasable Item", "An item to purchase", 99.99, 0)
    )

    item_id = str(cursor.fetchone()[0])

    # Assign to group
    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, sample_group["id"])
    )

    clean_db.commit()
    cursor.close()

    return {
        "id": item_id,
        "owner_id": sample_profile["id"],
        "buyer_id": second_profile["id"],
        "group_id": sample_group["id"],
    }


def test_claim_item(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming an item."""
    purchase = purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    assert str(purchase.item_id) == wishlist_item_for_purchase["id"]
    assert str(purchase.purchased_by) == wishlist_item_for_purchase["buyer_id"]
    assert str(purchase.group_id) == wishlist_item_for_purchase["group_id"]
    assert purchase.id is not None


def test_claim_own_item(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test cannot claim own wishlist item."""
    with pytest.raises(ForbiddenError, match="cannot purchase your own"):
        purchases_service.claim_item(
            user_id=wishlist_item_for_purchase["owner_id"],
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_claim_nonexistent_item(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming a non-existent item."""
    fake_item_id = str(uuid4())

    with pytest.raises(NotFoundError, match="not found"):
        purchases_service.claim_item(
            user_id=wishlist_item_for_purchase["buyer_id"],
            item_id=fake_item_id,
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_claim_item_not_group_member(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming item when not a member of the group."""
    stranger_id = str(uuid4())

    # Create stranger profile
    cursor = clean_db.cursor()
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (stranger_id, "stranger@example.com", "Stranger")
    )
    clean_db.commit()
    cursor.close()

    with pytest.raises(ForbiddenError, match="not a member"):
        purchases_service.claim_item(
            user_id=stranger_id,
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_claim_item_not_in_group(
    clean_db: Any, sample_profile: dict[str, Any], second_profile: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming item that's not shared with the group."""
    # Create another group
    cursor = clean_db.cursor()
    cursor.execute(
        "INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id",
        ("Other Group", sample_profile["id"])
    )
    other_group_id = str(cursor.fetchone()[0])

    # Add second user to other group
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], other_group_id, "member")
    )

    # Create item not assigned to other group
    cursor.execute(
        """
        INSERT INTO wishlist_items (user_id, name, rank)
        VALUES (%s, %s, %s)
        RETURNING id
        """,
        (sample_profile["id"], "Private Item", 0)
    )
    item_id = str(cursor.fetchone()[0])

    clean_db.commit()
    cursor.close()

    with pytest.raises(ForbiddenError, match="not shared with this group"):
        purchases_service.claim_item(
            user_id=second_profile["id"],
            item_id=item_id,
            group_id=other_group_id,
        )


def test_claim_already_claimed_by_self(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming an item that user has already claimed."""
    # Claim once
    purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    # Try to claim again
    with pytest.raises(ConflictError, match="already claimed"):
        purchases_service.claim_item(
            user_id=wishlist_item_for_purchase["buyer_id"],
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_claim_already_claimed_by_other(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test claiming an item that someone else has already claimed."""
    # First user claims
    purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    # Create third user
    cursor = clean_db.cursor()
    third_user_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (third_user_id, "third@example.com", "Third User")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (third_user_id, wishlist_item_for_purchase["group_id"], "member")
    )
    clean_db.commit()
    cursor.close()

    # Third user tries to claim
    with pytest.raises(ConflictError, match="already been claimed by another"):
        purchases_service.claim_item(
            user_id=third_user_id,
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_unclaim_item(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test unclaiming an item."""
    # Claim first
    purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    # Unclaim
    purchases_service.unclaim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    # Verify can claim again
    purchase = purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )
    assert purchase.id is not None


def test_unclaim_not_claimed(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test unclaiming an item that hasn't been claimed."""
    with pytest.raises(NotFoundError, match="not found"):
        purchases_service.unclaim_item(
            user_id=wishlist_item_for_purchase["buyer_id"],
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_unclaim_someone_elses_claim(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Test unclaiming an item claimed by someone else."""
    # First user claims
    purchases_service.claim_item(
        user_id=wishlist_item_for_purchase["buyer_id"],
        item_id=wishlist_item_for_purchase["id"],
        group_id=wishlist_item_for_purchase["group_id"],
    )

    # Create third user
    cursor = clean_db.cursor()
    third_user_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (third_user_id, "third@example.com", "Third User")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (third_user_id, wishlist_item_for_purchase["group_id"], "member")
    )
    clean_db.commit()
    cursor.close()

    # Third user tries to unclaim
    with pytest.raises(ForbiddenError, match="only unclaim items you have claimed"):
        purchases_service.unclaim_item(
            user_id=third_user_id,
            item_id=wishlist_item_for_purchase["id"],
            group_id=wishlist_item_for_purchase["group_id"],
        )


def test_cannot_claim_item_already_claimed_in_different_group(
    clean_db: Any, sample_profile: dict[str, Any], second_profile: dict[str, Any], purchases_service: PurchasesService
):
    """Test that an item claimed in one group cannot be claimed in another group.

    This is a critical bug fix: items shared with multiple groups should only
    be claimable once globally, not once per group.
    """
    cursor = clean_db.cursor()

    # Create two groups
    cursor.execute(
        "INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id",
        ("Family Group", sample_profile["id"])
    )
    group1_id = str(cursor.fetchone()[0])

    cursor.execute(
        "INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id",
        ("Friends Group", sample_profile["id"])
    )
    group2_id = str(cursor.fetchone()[0])

    # Add second user to both groups
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], group1_id, "member")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], group2_id, "member")
    )

    # Create third user for group2
    third_user_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (third_user_id, "third@example.com", "Third User")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (third_user_id, group2_id, "member")
    )

    # Create wishlist item and share with BOTH groups
    cursor.execute(
        """
        INSERT INTO wishlist_items (user_id, name, description, price, rank)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING id
        """,
        (sample_profile["id"], "Nintendo Switch", "Shared with multiple groups", 299.99, 0)
    )
    item_id = str(cursor.fetchone()[0])

    # Assign to both groups
    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, group1_id)
    )
    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, group2_id)
    )

    clean_db.commit()
    cursor.close()

    # Second user claims item in group1
    purchases_service.claim_item(
        user_id=second_profile["id"],
        item_id=item_id,
        group_id=group1_id,
    )

    # Third user tries to claim the SAME item in group2
    # This should fail because the item is already claimed (even though it's a different group)
    with pytest.raises(ConflictError, match="already been claimed"):
        purchases_service.claim_item(
            user_id=third_user_id,
            item_id=item_id,
            group_id=group2_id,
        )


def test_can_unclaim_item_from_different_group_context(
    clean_db: Any, sample_profile: dict[str, Any], second_profile: dict[str, Any], purchases_service: PurchasesService
):
    """Test that an item can be unclaimed from any group context, regardless of where it was claimed.

    This tests the fix for the unclaim bug: when an item is shared with multiple groups
    and claimed in one group, it should be unclaimable from any group context.
    """
    cursor = clean_db.cursor()

    # Create two groups
    cursor.execute(
        "INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id",
        ("Family Group", sample_profile["id"])
    )
    group1_id = str(cursor.fetchone()[0])

    cursor.execute(
        "INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id",
        ("Work Friends", sample_profile["id"])
    )
    group2_id = str(cursor.fetchone()[0])

    # Add second user to both groups
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], group1_id, "member")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (second_profile["id"], group2_id, "member")
    )

    # Create wishlist item and share with BOTH groups
    cursor.execute(
        """
        INSERT INTO wishlist_items (user_id, name, description, price, rank)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING id
        """,
        (sample_profile["id"], "Wireless Mouse", "Shared with multiple groups", 49.99, 0)
    )
    item_id = str(cursor.fetchone()[0])

    # Assign to both groups
    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, group1_id)
    )
    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, group2_id)
    )

    clean_db.commit()
    cursor.close()

    # Second user claims item in group1 (Family)
    purchases_service.claim_item(
        user_id=second_profile["id"],
        item_id=item_id,
        group_id=group1_id,
    )

    # Now second user unclaims from group2 (Work) context
    # This should work even though the item was claimed in group1
    purchases_service.unclaim_item(
        user_id=second_profile["id"],
        item_id=item_id,
        group_id=group2_id,  # Different group than where it was claimed!
    )

    # Verify item can be claimed again (in any group)
    purchase = purchases_service.claim_item(
        user_id=second_profile["id"],
        item_id=item_id,
        group_id=group2_id,
    )
    assert purchase.id is not None


# ============================================================================
# Shopping list
# ============================================================================


def _claim(service: PurchasesService, item: dict[str, Any]) -> None:
    service.claim_item(user_id=item["buyer_id"], item_id=item["id"], group_id=item["group_id"])


def _run(db: Any, sql: str, params: tuple[Any, ...]) -> None:
    cursor = db.cursor()
    cursor.execute(sql, params)
    db.commit()
    cursor.close()


def test_shopping_list_contains_my_claims(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """The claimer sees the item with owner, group and price details."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)

    result = purchases_service.get_shopping_list(item["buyer_id"])

    assert len(result.items) == 1
    entry = result.items[0]
    assert str(entry.item_id) == item["id"]
    assert str(entry.group_id) == item["group_id"]
    assert str(entry.owner_id) == item["owner_id"]
    assert entry.owner_name == "Test User"
    assert entry.group_name == "Test Group"
    assert entry.name == "Purchasable Item"
    assert float(entry.price) == 99.99
    assert entry.bought_at is None


def test_shopping_list_is_empty_for_owner_and_non_claimers(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Privacy: the item owner never sees a claim on their item through the shopping list."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)

    assert purchases_service.get_shopping_list(item["owner_id"]).items == []


def test_shopping_list_excludes_item_no_longer_shared_with_group(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """If the owner stops sharing the item with the group, it drops off the list."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)
    _run(clean_db, "DELETE FROM item_group_assignments WHERE item_id = %s AND group_id = %s",
         (item["id"], item["group_id"]))

    assert purchases_service.get_shopping_list(item["buyer_id"]).items == []


def test_shopping_list_excludes_groups_i_left(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """If the claimer leaves the group, they no longer see that group's items."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)
    _run(clean_db, "DELETE FROM group_memberships WHERE user_id = %s AND group_id = %s",
         (item["buyer_id"], item["group_id"]))

    assert purchases_service.get_shopping_list(item["buyer_id"]).items == []


def test_shopping_list_excludes_received_items(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Items the owner has marked as received drop off the list."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)
    _run(clean_db, "UPDATE wishlist_items SET received_at = NOW() WHERE id = %s", (item["id"],))

    assert purchases_service.get_shopping_list(item["buyer_id"]).items == []


def test_set_bought_and_unset(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """The claimer can check an item off and back on; repeating 'bought' keeps the first time."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)

    purchases_service.set_bought(item["buyer_id"], item["id"], True)
    first = purchases_service.get_shopping_list(item["buyer_id"]).items[0].bought_at
    assert first is not None

    purchases_service.set_bought(item["buyer_id"], item["id"], True)
    assert purchases_service.get_shopping_list(item["buyer_id"]).items[0].bought_at == first

    purchases_service.set_bought(item["buyer_id"], item["id"], False)
    assert purchases_service.get_shopping_list(item["buyer_id"]).items[0].bought_at is None


def test_set_bought_requires_my_claim(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Only the claimer can mark an item bought; the owner and unclaimed items get NotFound."""
    item = wishlist_item_for_purchase

    with pytest.raises(NotFoundError, match="haven't claimed"):
        purchases_service.set_bought(item["buyer_id"], item["id"], True)

    _claim(purchases_service, item)
    with pytest.raises(NotFoundError, match="haven't claimed"):
        purchases_service.set_bought(item["owner_id"], item["id"], True)


def test_unclaim_removes_item_from_shopping_list(
    clean_db: Any, wishlist_item_for_purchase: dict[str, Any], purchases_service: PurchasesService
):
    """Unclaiming takes the item (and its bought state) off the list."""
    item = wishlist_item_for_purchase
    _claim(purchases_service, item)
    purchases_service.set_bought(item["buyer_id"], item["id"], True)

    purchases_service.unclaim_item(item["buyer_id"], item["id"], item["group_id"])

    assert purchases_service.get_shopping_list(item["buyer_id"]).items == []
