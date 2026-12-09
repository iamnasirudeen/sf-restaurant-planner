-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "menuHighlights" TEXT,
ALTER COLUMN "address" DROP NOT NULL;

-- Full-text search document, kept current by a trigger so no write path can forget it.
-- Weights: name and cuisines (A) > style and dietary tags (B) > menu highlights (C).
CREATE FUNCTION restaurant_search_doc_update() RETURNS trigger AS $$
BEGIN
  NEW."searchDoc" :=
    setweight(to_tsvector('english', coalesce(NEW."name", '')), 'A') ||
    setweight(to_tsvector('english', replace(array_to_string(NEW."cuisines", ' '), '_', ' ')), 'A') ||
    setweight(to_tsvector('english', replace(array_to_string(NEW."styleTags", ' ') || ' ' || array_to_string(NEW."dietary", ' '), '_', ' ')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW."menuHighlights", '')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER restaurant_search_doc
  BEFORE INSERT OR UPDATE ON "Restaurant"
  FOR EACH ROW EXECUTE FUNCTION restaurant_search_doc_update();

CREATE INDEX "Restaurant_searchDoc_idx" ON "Restaurant" USING GIN ("searchDoc");
