import "server-only";

import * as XLSX from "xlsx";
import * as codepage from "xlsx/dist/cpexcel.full.mjs";

// The ESM build does not load legacy encodings automatically. Register them
// before reading older Korean XLS exports (for example BIFF5 with CP949).
XLSX.set_cptable(codepage);

export { XLSX };
