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


def test_get_user_groups_counts_unclaimed_items_like_the_group_page(
    clean_db: Any, sample_profile: dict[str, Any], sample_group: dict[str, Any], groups_service: GroupsService
):
    """unclaimed_count is what the viewer could still claim: other current members' active,
    unclaimed items. The viewer's own items never count, so it reveals nothing about their claims."""
    from uuid import uuid4

    me = sample_profile["id"]
    group_id = sample_group["id"]
    cursor = clean_db.cursor()

    def person(name: str, member: bool = True) -> str:
        user_id = str(uuid4())
        cursor.execute(
            "INSERT INTO profiles (id, email, name) VALUES (%s, %s, %s)", (user_id, f"{uuid4()}@example.com", name)
        )
        if member:
            cursor.execute(
                "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, 'member')", (user_id, group_id)
            )
        return user_id

    def item(owner: str, received: bool = False, groups: tuple[str, ...] = (group_id,)) -> str:
        cursor.execute(
            "INSERT INTO wishlist_items (user_id, name, received_at) VALUES (%s, 'Thing', %s) RETURNING id",
            (owner, "2026-12-01" if received else None),
        )
        item_id = str(cursor.fetchone()[0])
        for g in groups:
            cursor.execute("INSERT INTO item_group_assignments (item_id, group_id) VALUES (%s, %s)", (item_id, g))
        return item_id

    maya = person("Maya")
    leo = person("Leo")
    gone = person("Former Member", member=False)
    cursor.execute("INSERT INTO groups (name, created_by) VALUES ('Other', %s) RETURNING id", (me,))
    other_group = str(cursor.fetchone()[0])
    cursor.execute(
        "INSERT INTO group_memberships (user_id, group_id, role) VALUES (%s, %s, 'member')", (leo, other_group)
    )

    item(maya)  # counts
    item(maya)  # counts
    claimed_here = item(maya)
    cursor.execute(
        "INSERT INTO purchases (item_id, purchased_by, group_id) VALUES (%s, %s, %s)", (claimed_here, leo, group_id)
    )
    claimed_elsewhere = item(maya, groups=(group_id, other_group))  # the group page shows it as claimed
    cursor.execute(
        "INSERT INTO purchases (item_id, purchased_by, group_id) VALUES (%s, %s, %s)", (claimed_elsewhere, leo, other_group)
    )
    item(maya, received=True)  # hidden from the group page
    item(gone)  # owner left the group; hidden from the group page
    item(me)  # the viewer's own item: never counted
    clean_db.commit()
    cursor.close()

    mine = next(g for g in groups_service.get_user_groups(me) if str(g.id) == group_id)
    assert mine.unclaimed_count == 2

    # Maya's view excludes her own items and includes the viewer's unclaimed one
    mayas = groups_service.get_user_groups(maya)[0]
    assert mayas.unclaimed_count == 1
