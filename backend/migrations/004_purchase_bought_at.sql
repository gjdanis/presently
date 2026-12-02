-- ============================================================================
-- Migration: Add bought_at to purchases
-- ============================================================================
-- Lets the person who claimed an item check it off on their shopping list
-- once they have actually bought it. Only ever shown to the claimer.

ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS bought_at TIMESTAMPTZ;

COMMENT ON COLUMN purchases.bought_at IS 'Set by the claimer when they have bought the item. NULL means not bought yet. Never shown to the item owner.';
