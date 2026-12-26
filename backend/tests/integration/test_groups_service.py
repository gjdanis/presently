"""Integration tests for GroupsService."""

from typing import Any
from uuid import UUID

import pytest
from services.groups_service import (
    BadRequestError,
    ForbiddenError,
    GroupsService,
    NotFoundError,
)


@pytest.fixture
def groups_service() -> GroupsService:
    """Create a GroupsService instance."""
    return GroupsService()


def test_get_user_groups_empty(
    clean_db: Any, sample_profile: dict[str, Any], groups_service: GroupsService
):
    """Test getting groups for a user with no groups."""
    groups = groups_service.get_user_groups(sample_profile["id"])
    assert groups == []


def test_get_user_groups_with_data(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test getting groups for a user with groups."""
    groups = groups_service.get_user_groups(sample_profile["id"])
    assert len(groups) == 1
    assert str(groups[0].id) == sample_group["id"]
    assert groups[0].name == sample_group["name"]
    assert groups[0].role == "admin"
    assert groups[0].member_count == 1
    assert [(str(m.user_id), m.name) for m in groups[0].members] == [(sample_profile["id"], "Test User")]


def test_get_user_groups_lists_members_in_join_order(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """The groups list includes every member's id and name (no emails), oldest member first."""
    from uuid import uuid4

    cursor = clean_db.cursor()
    later_ids = []
    for offset, name in [(1, "Maya Lopez"), (2, "Leo Park")]:
        user_id = str(uuid4())
        later_ids.append(user_id)
        cursor.execute(
            "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
            (user_id, f"{uuid4()}@example.com", name),
        )
        cursor.execute(
            "INSERT INTO group_memberships (user_id, group_id, role, joined_at) "
            "VALUES (%s, %s, 'member', NOW() + make_interval(mins => %s))",
            (user_id, sample_group["id"], offset),
        )
    clean_db.commit()
    cursor.close()

    group = groups_service.get_user_groups(later_ids[1])[0]

    assert group.member_count == 3
    assert [m.name for m in group.members] == ["Test User", "Maya Lopez", "Leo Park"]
    assert all(set(m.model_dump()) == {"user_id", "name"} for m in group.members)


def test_create_group(
    clean_db: Any, sample_profile: dict[str, Any], groups_service: GroupsService
):
    """Test creating a new group."""
    group = groups_service.create_group(
        user_id=sample_profile["id"],
        name="New Test Group",
        description="A new test group"
    )

    assert group.name == "New Test Group"
    assert group.description == "A new test group"
    assert group.id is not None

    # Verify user is admin
    groups = groups_service.get_user_groups(sample_profile["id"])
    assert len(groups) == 1
    assert groups[0].role == "admin"


def test_get_group_detail(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test getting group details."""
    detail = groups_service.get_group_detail(sample_profile["id"], sample_group["id"])

    assert str(detail.group.id) == sample_group["id"]
    assert detail.group.name == sample_group["name"]
    assert len(detail.members) == 1
    assert str(detail.members[0].user_id) == sample_profile["id"]
    assert detail.members[0].role == "admin"
    # Should have wishlist for the one member (even if empty)
    assert len(detail.wishlists) == 1
    assert detail.wishlists[0].user_id == sample_profile["id"]
    assert detail.wishlists[0].items == []


def test_get_group_detail_with_items(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test getting group details with wishlist items includes groups field."""
    # Create a wishlist item and assign it to the group
    cursor = clean_db.cursor()
    cursor.execute(
        """
        INSERT INTO wishlist_items (id, user_id, name, rank)
        VALUES (gen_random_uuid(), %s, %s, 0)
        RETURNING id
        """,
        (sample_profile["id"], "Test Item")
    )
    item_id = cursor.fetchone()[0]

    cursor.execute(
        "INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)",
        (item_id, sample_group["id"])
    )
    clean_db.commit()
    cursor.close()

    # Get group details
    detail = groups_service.get_group_detail(sample_profile["id"], sample_group["id"])

    # Verify item includes groups field
    assert len(detail.wishlists) == 1
    assert len(detail.wishlists[0].items) == 1
    item = detail.wishlists[0].items[0]
    assert item.name == "Test Item"
    assert len(item.groups) == 1
    assert str(item.groups[0].id) == sample_group["id"]
    assert item.groups[0].name == sample_group["name"]


def test_get_group_detail_forbidden(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test getting group details for a group user is not a member of."""
    from uuid import uuid4

    non_member_id = str(uuid4())

    with pytest.raises(ForbiddenError, match="not a member"):
        groups_service.get_group_detail(non_member_id, sample_group["id"])


def test_update_group(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test updating a group."""
    updated = groups_service.update_group(
        user_id=sample_profile["id"],
        group_id=sample_group["id"],
        name="Updated Name",
        description="Updated description"
    )

    assert updated.name == "Updated Name"
    assert updated.description == "Updated description"


def test_update_group_not_admin(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test updating a group as non-admin."""
    from uuid import uuid4

    # Create another user
    cursor = clean_db.cursor()
    member_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (member_id, "member@example.com", "Member")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (member_id, sample_group["id"], "member")
    )
    clean_db.commit()
    cursor.close()

    with pytest.raises(ForbiddenError, match="Only group admins"):
        groups_service.update_group(
            user_id=member_id,
            group_id=sample_group["id"],
            name="Hacked Name",
            description=None
        )


def test_delete_group(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test deleting a group."""
    groups_service.delete_group(sample_profile["id"], sample_group["id"])

    # Verify group is deleted
    with pytest.raises(ForbiddenError):
        groups_service.get_group_detail(sample_profile["id"], sample_group["id"])


def test_delete_group_not_admin(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test deleting a group as non-admin."""
    from uuid import uuid4

    # Create another user
    cursor = clean_db.cursor()
    member_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (member_id, "member@example.com", "Member")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (member_id, sample_group["id"], "member")
    )
    clean_db.commit()
    cursor.close()

    with pytest.raises(ForbiddenError, match="Only group admins"):
        groups_service.delete_group(member_id, sample_group["id"])


def test_remove_member(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test removing a member from a group."""
    from uuid import uuid4

    # Create another user
    cursor = clean_db.cursor()
    member_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (member_id, "member@example.com", "Member")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (member_id, sample_group["id"], "member")
    )
    clean_db.commit()
    cursor.close()

    # Remove member
    groups_service.remove_member(sample_profile["id"], sample_group["id"], member_id)

    # Verify member is removed
    detail = groups_service.get_group_detail(sample_profile["id"], sample_group["id"])
    assert len(detail.members) == 1
    assert str(detail.members[0].user_id) == sample_profile["id"]


def test_remove_member_self(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """Test admin cannot remove themselves if they're the only admin."""
    with pytest.raises(BadRequestError, match="Cannot remove the only admin"):
        groups_service.remove_member(
            sample_profile["id"],
            sample_group["id"],
            sample_profile["id"]
        )


def test_get_group_wishlist_items_shows_purchased_status_across_groups(
    clean_db: Any, sample_profile: dict[str, Any], groups_service: GroupsService
):
    """Test that repository query shows item as purchased in ALL groups when claimed in ANY group.

    This is a critical test for the repository query fix - it ensures that when an item
    is shared with multiple groups and purchased in one group, it appears as purchased
    in all groups (not just the group where it was claimed).
    """
    from uuid import uuid4
    from repositories.groups_repository import GroupsRepository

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

    # Add user to both groups
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (sample_profile["id"], group1_id, "admin")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (sample_profile["id"], group2_id, "admin")
    )

    # Create a second user who will purchase the item
    buyer_id = str(uuid4())
    cursor.execute(
        "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)",
        (buyer_id, "buyer@example.com", "Buyer User")
    )
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, %s)",
        (buyer_id, group1_id, "member")
    )

    # Create wishlist item and share with BOTH groups
    cursor.execute(
        """
        INSERT INTO wishlist_items (user_id, name, description, price, rank)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING id
        """,
        (sample_profile["id"], "Shared Item", "Item shared with multiple groups", 99.99, 0)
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

    # Buyer purchases item in group1 ONLY
    cursor.execute(
        "INSERT INTO purchases (item_id, purchased_by, group_id) VALUES (%s, %s, %s)",
        (item_id, buyer_id, group1_id)
    )

    clean_db.commit()
    cursor.close()

    # Test repository method directly
    repo = GroupsRepository()

    # Get wishlist items for group1 (where item was purchased)
    group1_items = repo.get_group_wishlist_items(group1_id)
    assert len(group1_items) == 1
    assert str(group1_items[0].id) == item_id
    assert group1_items[0].purchased_by is not None, "Item should show as purchased in group1"
    assert str(group1_items[0].purchased_by) == buyer_id

    # Get wishlist items for group2 (where item was NOT purchased, but should still show as purchased)
    group2_items = repo.get_group_wishlist_items(group2_id)
    assert len(group2_items) == 1
    assert str(group2_items[0].id) == item_id
    assert group2_items[0].purchased_by is not None, "Item should show as purchased in group2 even though it was claimed in group1"
    assert str(group2_items[0].purchased_by) == buyer_id, "Should show the same buyer across all groups"


def test_group_page_claim_visibility_when_an_item_is_shared_with_two_groups(
    clean_db: Any, sample_profile: dict[str, Any], groups_service: GroupsService
):
    """Joe shares an item with Group A (with Robert) and Group B (with Clara); only Joe is in both.
    Robert claims it in Group A.

    - Joe, the owner, sees no claim status in either group
    - Robert sees his own claim in Group A
    - Clara sees it as claimed in Group B (so she doesn't buy a duplicate), but not who claimed it
    """
    from uuid import uuid4

    joe = sample_profile["id"]
    cursor = clean_db.cursor()

    def person(name: str) -> str:
        user_id = str(uuid4())
        cursor.execute(
            "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)", (user_id, f"{uuid4()}@example.com", name)
        )
        return user_id

    def group(name: str, *member_ids: str) -> str:
        cursor.execute("INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id", (name, joe))
        group_id = str(cursor.fetchone()[0])
        for user_id in member_ids:
            cursor.execute(
                "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, 'member')", (user_id, group_id)
            )
        return group_id

    robert = person("Robert")
    clara = person("Clara")
    group_a = group("Group A", joe, robert)
    group_b = group("Group B", joe, clara)

    cursor.execute("INSERT INTO wishlist_items (user_id, name) VALUES (%s, 'Record Player') RETURNING id", (joe,))
    item_id = str(cursor.fetchone()[0])
    for group_id in (group_a, group_b):
        cursor.execute("INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)", (item_id, group_id))
    cursor.execute(
        "INSERT INTO purchases (item_id, purchased_by, group_id) VALUES (%s, %s, %s)", (item_id, robert, group_a)
    )
    clean_db.commit()
    cursor.close()

    def item_as_seen_by(viewer: str, group_id: str):
        detail = groups_service.get_group_detail(viewer, group_id)
        [item] = [i for w in detail.wishlists for i in w.items if str(i.id) == item_id]
        return item

    # Joe (the owner) learns nothing, in either group
    for group_id in (group_a, group_b):
        seen_by_joe = item_as_seen_by(joe, group_id)
        assert seen_by_joe.is_purchased is None
        assert seen_by_joe.purchased_by is None
        assert seen_by_joe.purchased_at is None

    # Robert sees his own claim
    seen_by_robert = item_as_seen_by(robert, group_a)
    assert seen_by_robert.is_purchased is True
    assert str(seen_by_robert.purchased_by) == robert

    # Clara sees that it's taken, but not by whom (Robert isn't in Group B)
    seen_by_clara = item_as_seen_by(clara, group_b)
    assert seen_by_clara.is_purchased is True
    assert seen_by_clara.purchased_by is None


def test_item_shared_with_two_groups_only_shows_groups_the_viewer_is_in(
    clean_db: Any, sample_profile: dict[str, Any], groups_service: GroupsService
):
    """Joe shares a Paper Shredder with "Joe and Celeste" (Joe, Celeste) and "Wong Family" (Joe, Clara).

    Clara isn't in "Joe and Celeste", so she must not see it on the item, or learn that it
    exists, either on the group page or when opening the item. Joe, the owner, sees both.
    """
    from uuid import uuid4

    from services.wishlist_service import WishlistService

    joe = sample_profile["id"]
    cursor = clean_db.cursor()

    def person(name: str) -> str:
        user_id = str(uuid4())
        cursor.execute(
            "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)", (user_id, f"{uuid4()}@example.com", name)
        )
        return user_id

    def group(name: str, *member_ids: str) -> str:
        cursor.execute("INSERT INTO groups (name, created_by) VALUES (%s, %s) RETURNING id", (name, joe))
        group_id = str(cursor.fetchone()[0])
        for user_id in member_ids:
            cursor.execute(
                "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, 'member')", (user_id, group_id)
            )
        return group_id

    celeste = person("Celeste")
    clara = person("Clara")
    joe_and_celeste = group("Joe and Celeste", joe, celeste)
    wong_family = group("Wong Family", joe, clara)

    cursor.execute("INSERT INTO wishlist_items (user_id, name) VALUES (%s, 'Paper Shredder') RETURNING id", (joe,))
    item_id = str(cursor.fetchone()[0])
    for group_id in (joe_and_celeste, wong_family):
        cursor.execute("INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)", (item_id, group_id))
    # A second item, only in the Wong Family, so groups must be matched to the right item
    cursor.execute("INSERT INTO wishlist_items (user_id, name) VALUES (%s, 'Desk Lamp') RETURNING id", (joe,))
    lamp_id = str(cursor.fetchone()[0])
    cursor.execute("INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)", (lamp_id, wong_family))
    clean_db.commit()
    cursor.close()

    def group_ids_on_group_page(viewer: str, group_id: str, of_item: str = item_id) -> set[str]:
        detail = groups_service.get_group_detail(viewer, group_id)
        [item] = [i for w in detail.wishlists for i in w.items if str(i.id) == of_item]
        return {str(g.id) for g in item.groups}

    def group_ids_on_item(viewer: str) -> set[str]:
        return {str(g.id) for g in WishlistService().get_wishlist_item(viewer, item_id).groups}

    # Clara only sees the Wong Family, wherever she looks
    assert group_ids_on_group_page(clara, wong_family) == {wong_family}
    assert group_ids_on_item(clara) == {wong_family}

    # Celeste only sees Joe and Celeste
    assert group_ids_on_group_page(celeste, joe_and_celeste) == {joe_and_celeste}
    assert group_ids_on_item(celeste) == {joe_and_celeste}

    # Joe, the owner, sees both groups
    both = {joe_and_celeste, wong_family}
    assert group_ids_on_group_page(joe, wong_family) == both
    assert group_ids_on_item(joe) == both

    # The lamp only shows its own group, even next to the shredder
    assert group_ids_on_group_page(joe, wong_family, of_item=lamp_id) == {wong_family}
    assert group_ids_on_group_page(clara, wong_family, of_item=lamp_id) == {wong_family}
