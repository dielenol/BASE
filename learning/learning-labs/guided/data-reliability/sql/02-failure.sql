-- Expected nonzero psql exit with ON_ERROR_STOP=1. A separate command verifies unchanged rows.
SELECT lab_transfer('injected-failure','alice','bob',10,true);
