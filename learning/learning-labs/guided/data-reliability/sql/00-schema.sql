CREATE TABLE accounts (id text PRIMARY KEY, balance integer NOT NULL CHECK (balance >= 0));
CREATE TABLE transfers (id text PRIMARY KEY, from_id text NOT NULL REFERENCES accounts(id), to_id text NOT NULL REFERENCES accounts(id), amount integer NOT NULL CHECK (amount > 0), CHECK(from_id<>to_id));
INSERT INTO accounts VALUES ('alice',100),('bob',0);
CREATE FUNCTION lab_transfer(request_id text, sender text, recipient text, quantity integer, inject_failure boolean DEFAULT false) RETURNS text LANGUAGE plpgsql AS $$
DECLARE inserted_id text; old_transfer transfers%ROWTYPE; available integer;
BEGIN
  IF quantity<=0 OR sender=recipient THEN RAISE EXCEPTION 'invalid transfer' USING ERRCODE='23514'; END IF;
  PERFORM id FROM accounts WHERE id IN(sender,recipient) ORDER BY id FOR UPDATE;
  INSERT INTO transfers VALUES(request_id,sender,recipient,quantity) ON CONFLICT(id) DO NOTHING RETURNING id INTO inserted_id;
  IF inserted_id IS NULL THEN
    SELECT * INTO old_transfer FROM transfers WHERE id=request_id;
    IF old_transfer.from_id<>sender OR old_transfer.to_id<>recipient OR old_transfer.amount<>quantity THEN RAISE EXCEPTION 'idempotency conflict'; END IF;
    RETURN 'duplicate';
  END IF;
  SELECT balance INTO available FROM accounts WHERE id=sender;
  IF available<quantity THEN RAISE EXCEPTION 'insufficient funds'; END IF;
  UPDATE accounts SET balance=balance-quantity WHERE id=sender;
  IF inject_failure THEN RAISE EXCEPTION 'injected failure after debit'; END IF;
  UPDATE accounts SET balance=balance+quantity WHERE id=recipient;
  RETURN 'posted';
END $$;
