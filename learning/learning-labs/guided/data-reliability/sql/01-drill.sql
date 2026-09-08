SELECT lab_transfer('transfer-1','alice','bob',30);
SELECT lab_transfer('transfer-1','alice','bob',30);
SELECT id,balance FROM accounts ORDER BY id;
SELECT count(*) AS transfer_1_rows FROM transfers WHERE id='transfer-1';
