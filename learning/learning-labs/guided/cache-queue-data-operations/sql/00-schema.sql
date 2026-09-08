CREATE TABLE products (id integer PRIMARY KEY, price integer NOT NULL CHECK (price >= 0), stock integer NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 0);
INSERT INTO products VALUES (1,1000,10,0);
CREATE TABLE processed_jobs (id text PRIMARY KEY, payload_hash text NOT NULL, processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE job_effects (job_id text PRIMARY KEY REFERENCES processed_jobs(id), product_id integer NOT NULL REFERENCES products(id), quantity integer NOT NULL CHECK(quantity>0));
