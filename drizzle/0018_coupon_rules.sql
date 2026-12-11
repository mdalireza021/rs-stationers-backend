-- The usage limits of coupons, which no constraint can express, and the
-- life of a redemption. Redemptions of one coupon queue on its row, so each
-- counts the ones before it. That needs a statement of this function to see
-- what committed while it waited: read committed (the default) does,
-- repeatable read does not and is refused.
CREATE OR REPLACE FUNCTION coupon_redemption_rules() RETURNS trigger AS $$
DECLARE
  limits record;
  used integer;
  used_by_customer integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.coupon_id <> OLD.coupon_id OR NEW.customer_id <> OLD.customer_id
       OR NEW.order_id <> OLD.order_id THEN
      RAISE EXCEPTION 'redemption % cannot move to another coupon, customer or order', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_redemption_owner';
    END IF;
    IF OLD.status <> 'RESERVED' AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'redemption % is already %', OLD.id, OLD.status
        USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_redemption_transition';
    END IF;
    -- A reservation with a deadline may have given its place away: queue
    -- on the coupon, then see whether it is still in time.
    IF OLD.status = 'RESERVED' AND OLD.expires_at IS NOT NULL THEN
      PERFORM 1 FROM coupons WHERE id = OLD.coupon_id FOR NO KEY UPDATE;
      IF OLD.expires_at <= clock_timestamp()
         AND (NEW.status = 'REDEEMED'
              OR (NEW.status = 'RESERVED'
                  AND NEW.expires_at IS DISTINCT FROM OLD.expires_at)) THEN
        RAISE EXCEPTION 'reservation % has expired', OLD.id
          USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_redemption_transition';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'RESERVED' THEN
    RAISE EXCEPTION 'a redemption starts as RESERVED, not %', NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_redemption_transition';
  END IF;
  IF current_setting('transaction_isolation') = 'repeatable read' THEN
    RAISE EXCEPTION 'coupons cannot be reserved in a repeatable read transaction'
      USING ERRCODE = 'invalid_transaction_state';
  END IF;

  SELECT total_usage_limit, per_customer_usage_limit INTO limits
    FROM coupons WHERE id = NEW.coupon_id FOR NO KEY UPDATE;
  -- No such coupon: the foreign key says so.
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF limits.total_usage_limit IS NULL AND limits.per_customer_usage_limit IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT count(*), count(*) FILTER (WHERE customer_id = NEW.customer_id)
    INTO used, used_by_customer
    FROM coupon_redemptions
   WHERE coupon_id = NEW.coupon_id
     AND (status = 'REDEEMED'
          OR (status = 'RESERVED'
              AND (expires_at IS NULL OR expires_at > clock_timestamp())));

  IF used >= limits.total_usage_limit THEN
    RAISE EXCEPTION 'coupon % has no uses left', NEW.coupon_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_total_usage_limit';
  END IF;
  IF used_by_customer >= limits.per_customer_usage_limit THEN
    RAISE EXCEPTION 'customer % has no uses of coupon % left', NEW.customer_id, NEW.coupon_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'coupon_customer_usage_limit';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER coupon_redemptions_rules
  BEFORE INSERT OR UPDATE ON "coupon_redemptions"
  FOR EACH ROW EXECUTE FUNCTION coupon_redemption_rules();
