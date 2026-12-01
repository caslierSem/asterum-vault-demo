/*
# 订单增加「已发货」状态

发货与取消都不改库存数量。约换中和已发货都继续锁定在途与待入库。
只有完成交易才扣减流出、增加流入。

可重复执行：先删检查约束再重建，函数使用 CREATE OR REPLACE。
*/

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK ((status = ANY (ARRAY['约换中'::text, '已发货'::text, '已完成'::text, '已取消'::text])));

CREATE OR REPLACE FUNCTION public.create_order(p_counterparty text, p_note text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_line jsonb;
  v_card cards%ROWTYPE;
  v_reserved integer;
  v_line_count integer;
  v_distinct_count integer;
  v_quantity integer;
BEGIN
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION '订单至少需要一张卡片';
  END IF;
  SELECT count(*), count(DISTINCT e.value->>'card_id') INTO v_line_count, v_distinct_count
  FROM jsonb_array_elements(p_lines) AS e(value);
  IF v_line_count <> v_distinct_count THEN
    RAISE EXCEPTION '同一张卡片只能在订单中出现一次';
  END IF;
  FOR v_line IN SELECT e.value FROM jsonb_array_elements(p_lines) AS e(value) ORDER BY e.value->>'card_id' LOOP
    IF v_line->>'direction' NOT IN ('流出', '流入') THEN RAISE EXCEPTION '卡片方向无效'; END IF;
    v_quantity := (v_line->>'quantity')::integer;
    IF v_quantity IS NULL OR v_quantity < 1 THEN RAISE EXCEPTION '数量需要是 1 或以上的整数'; END IF;
    SELECT * INTO v_card FROM cards WHERE id = (v_line->>'card_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '有卡片不存在，请刷新后重试'; END IF;
    IF v_line->>'direction' = '流出' THEN
      SELECT COALESCE(sum(ol.quantity), 0) INTO v_reserved FROM order_lines ol
      JOIN orders o ON o.id = ol.order_id
      WHERE ol.card_id = v_card.id AND ol.direction = '流出' AND o.status IN ('约换中', '已发货');
      IF v_card.quantity - v_reserved < v_quantity THEN RAISE EXCEPTION '「%」可用数量不足', v_card.name; END IF;
    END IF;
  END LOOP;
  INSERT INTO orders (counterparty, note) VALUES (btrim(p_counterparty), btrim(p_note)) RETURNING id INTO v_order_id;
  INSERT INTO order_lines (order_id, card_id, card_name, direction, quantity)
  SELECT v_order_id, c.id, c.name, e.value->>'direction', (e.value->>'quantity')::integer
  FROM jsonb_array_elements(p_lines) AS e(value) JOIN cards c ON c.id = (e.value->>'card_id')::uuid;
  RETURN v_order_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ship_order(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '订单不存在'; END IF;
  IF v_status <> '约换中' THEN RAISE EXCEPTION '只有约换中的订单可以发货'; END IF;
  UPDATE orders SET status = '已发货' WHERE id = p_order_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_order(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_line record;
  v_new_quantity integer;
BEGIN
  SELECT status INTO v_status FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '订单不存在'; END IF;
  IF v_status <> '已发货' THEN RAISE EXCEPTION '只有已发货的订单可以完成'; END IF;
  FOR v_line IN SELECT ol.card_id, ol.card_name, ol.direction, ol.quantity FROM order_lines ol WHERE ol.order_id = p_order_id ORDER BY ol.card_id NULLS LAST LOOP
    IF v_line.card_id IS NULL THEN RAISE EXCEPTION '「%」已被删除，无法完成订单', v_line.card_name; END IF;
    IF v_line.direction = '流出' THEN
      UPDATE cards SET quantity = quantity - v_line.quantity WHERE id = v_line.card_id RETURNING quantity INTO v_new_quantity;
      IF v_new_quantity < 0 THEN RAISE EXCEPTION '「%」库存不足，无法完成订单', v_line.card_name; END IF;
    ELSE
      UPDATE cards SET quantity = quantity + v_line.quantity WHERE id = v_line.card_id;
    END IF;
  END LOOP;
  UPDATE orders SET status = '已完成', completed_at = now() WHERE id = p_order_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '订单不存在'; END IF;
  IF v_status NOT IN ('约换中', '已发货') THEN RAISE EXCEPTION '只有约换中或已发货的订单可以取消'; END IF;
  UPDATE orders SET status = '已取消' WHERE id = p_order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.ship_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ship_order(uuid) TO authenticated;
