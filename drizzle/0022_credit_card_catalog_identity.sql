ALTER TABLE "credit_cards" ADD COLUMN "catalog_card_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_cards_user_catalog_unique" ON "credit_cards" USING btree ("user_id","catalog_card_id");--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_catalog_card_id_check" CHECK ("credit_cards"."catalog_card_id" in ('hyundai-z-work-edition2', 'hyundai-smilecard-edition2', 'hyundai-nexon', 'hyundai-naver', 'hyundai-zero-edition2-discount'));--> statement-breakpoint
WITH catalog (catalog_card_id, name) AS (
  VALUES
    ('hyundai-z-work-edition2', 'Z work Edition2'),
    ('hyundai-smilecard-edition2', 'SmileCard Edition2'),
    ('hyundai-nexon', '넥슨 현대카드'),
    ('hyundai-naver', '네이버 현대카드'),
    ('hyundai-zero-edition2-discount', '현대카드 ZERO Edition2(할인형)')
), matches AS (
  SELECT card.id, catalog.catalog_card_id,
    count(*) OVER (PARTITION BY card.user_id, catalog.catalog_card_id) AS match_count
  FROM credit_cards AS card
  JOIN catalog ON lower(btrim(card.name)) = lower(catalog.name)
)
UPDATE credit_cards AS card
SET catalog_card_id = matches.catalog_card_id
FROM matches
WHERE card.id = matches.id AND matches.match_count = 1;
