import ExcelJS from 'exceljs';
import { v4 as uuidv4 } from 'uuid';
import type {
  CleaningOptions,
  CleaningPreview,
  ColumnProfile,
  ComputedMetricsSummary,
  DataProfile,
  EvaluationCheck,
  Finding,
  MLModelResult,
  SQLQueryResult,
  Visualization,
} from '../../src/types/nexus.ts';

export type DataRow = Record<string, unknown>;

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCsvText(csvText: string): { rows: DataRow[]; columns: string[] } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV dataset must contain a header row and at least one data row.');
  }
  const columns = parseCsvLine(lines[0]).map((c, idx) => c || `column_${idx + 1}`);
  const rows: DataRow[] = [];
  for (let i = 1; i < Math.min(lines.length, 25001); i++) {
    const values = parseCsvLine(lines[i]);
    const row: DataRow = {};
    columns.forEach((col, cIdx) => {
      const val = values[cIdx];
      row[col] = val === undefined || val === '' ? null : val;
    });
    rows.push(row);
  }
  return { rows, columns };
}

export async function parseDatasetBuffer(
  buffer: Buffer,
  filename: string
): Promise<{ rows: DataRow[]; columns: string[]; format: 'csv' | 'xlsx' | 'xls' | 'json' }> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(buffer.toString('utf8'));
    const arr: DataRow[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data)
        ? parsed.data
        : [];
    if (arr.length === 0) {
      throw new Error('JSON dataset must contain a non-empty array of objects.');
    }
    const colSet = new Set<string>();
    arr.slice(0, 100).forEach((row) => {
      if (row && typeof row === 'object') {
        Object.keys(row).forEach((k) => colSet.add(k.trim()));
      }
    });
    const columns = Array.from(colSet);
    return { rows: arr.slice(0, 25000), columns, format: 'json' };
  }

  if (lower.endsWith('.csv')) {
    const { rows, columns } = parseCsvText(buffer.toString('utf8'));
    return { rows, columns, format: 'csv' };
  }

  // Excel (.xlsx) parsing via ExcelJS
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount < 2) {
    throw new Error('Uploaded Excel workbook contains no data rows.');
  }

  const headerRow = worksheet.getRow(1);
  const columns: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const text = cell.text?.trim() || `column_${colNumber}`;
    columns[colNumber - 1] = text;
  });
  const cleanColumns = columns.filter(Boolean);
  if (cleanColumns.length === 0) {
    throw new Error('Excel sheet header row is empty.');
  }

  const rows: DataRow[] = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1 || rows.length >= 25000) return;
    const obj: DataRow = {};
    cleanColumns.forEach((col, idx) => {
      const cell = row.getCell(idx + 1);
      const rawVal = cell.value;
      if (rawVal === null || rawVal === undefined || rawVal === '') {
        obj[col] = null;
      } else if (rawVal instanceof Date) {
        obj[col] = rawVal.toISOString().slice(0, 10);
      } else if (typeof rawVal === 'object' && 'result' in rawVal) {
        obj[col] = (rawVal as { result?: unknown }).result ?? null;
      } else if (typeof rawVal === 'object' && 'text' in rawVal) {
        obj[col] = String((rawVal as { text?: unknown }).text ?? '').trim() || null;
      } else {
        const str = String(rawVal).trim();
        obj[col] = str === '' ? null : rawVal;
      }
    });
    rows.push(obj);
  });

  if (rows.length === 0) {
    throw new Error('Dataset appears to be empty (0 data rows found).');
  }

  return { rows, columns: cleanColumns, format: 'xlsx' };
}

function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s === '' || s === 'null' || s === 'na' || s === 'n/a' || s === 'nan' || s === 'none';
  }
  return typeof val === 'number' && Number.isNaN(val);
}

export function parseNumeric(val: unknown): number | null {
  if (isMissing(val)) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/[$,%\s,]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseDateISO(val: unknown): string | null {
  if (isMissing(val)) return null;
  const str = String(val).trim();
  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // MM/DD/YYYY or MM-DD-YYYY
  const usMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (usMatch) {
    const m = Number(usMatch[1]);
    const d = Number(usMatch[2]);
    const y = Number(usMatch[3]);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // Excel serial date check only if strictly formatted date string parses
  if (/[a-zA-Z]/.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return null;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function detectSemanticColumn(
  columns: ColumnProfile[],
  preferredType: 'number' | 'string' | 'date' | 'any',
  patterns: RegExp[],
  exclude: string[] = []
): string | null {
  const candidates = columns.filter(
    (c) => !exclude.includes(c.name) && (preferredType === 'any' || c.inferredType === preferredType)
  );
  for (const regex of patterns) {
    const match = candidates.find((c) => regex.test(c.name.toLowerCase()));
    if (match) return match.name;
  }
  return null;
}

export function profileDataset(datasetId: string, rows: DataRow[], columns: string[]): DataProfile {
  const rowCount = rows.length;
  const columnCount = columns.length;
  let totalMissingCells = 0;

  // Duplicate row detection via canonical JSON serialization
  const seenRows = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of rows) {
    const sig = columns.map((c) => (isMissing(row[c]) ? '' : String(row[c]).trim())).join('||');
    if (seenRows.has(sig)) {
      duplicateRowCount += 1;
    } else {
      seenRows.add(sig);
    }
  }

  const colProfiles: ColumnProfile[] = columns.map((col) => {
    let missingCount = 0;
    let numericHits = 0;
    let dateHits = 0;
    let boolHits = 0;
    const nonNullValues: unknown[] = [];
    const numericValues: number[] = [];
    const freq = new Map<string, number>();

    for (const row of rows) {
      const val = row[col];
      if (isMissing(val)) {
        missingCount += 1;
        continue;
      }
      nonNullValues.push(val);
      const strVal = String(val).trim();
      freq.set(strVal, (freq.get(strVal) ?? 0) + 1);

      const lower = strVal.toLowerCase();
      if (lower === 'true' || lower === 'false') {
        boolHits += 1;
      }
      const dateIso = parseDateISO(val);
      if (dateIso) {
        dateHits += 1;
      }
      const num = parseNumeric(val);
      if (num !== null && !dateIso) {
        numericHits += 1;
        numericValues.push(num);
      }
    }

    totalMissingCells += missingCount;
    const validCount = nonNullValues.length;
    let inferredType: ColumnProfile['inferredType'] = 'string';
    if (validCount > 0) {
      if (dateHits / validCount >= 0.75) {
        inferredType = 'date';
      } else if (numericHits / validCount >= 0.85) {
        inferredType = 'number';
      } else if (boolHits / validCount >= 0.9) {
        inferredType = 'boolean';
      }
    }

    const base: ColumnProfile = {
      name: col,
      inferredType,
      missingCount,
      missingPct: rowCount > 0 ? round2((missingCount / rowCount) * 100) : 0,
      uniqueCount: freq.size,
      sampleValues: Array.from(freq.keys()).slice(0, 4),
    };

    if (inferredType === 'number' && numericValues.length > 0) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const mean = sum / sorted.length;
      const variance =
        sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(sorted.length, 1);
      base.min = round2(sorted[0]);
      base.max = round2(sorted[sorted.length - 1]);
      base.mean = round2(mean);
      base.median = round2(quantile(sorted, 0.5));
      base.std = round2(Math.sqrt(variance));
      base.p25 = round2(quantile(sorted, 0.25));
      base.p75 = round2(quantile(sorted, 0.75));
    } else {
      base.topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count }));
    }

    return base;
  });

  const totalCells = Math.max(rowCount * columnCount, 1);
  const missingCellPct = round2((totalMissingCells / totalCells) * 100);
  const duplicatePenalty = rowCount > 0 ? (duplicateRowCount / rowCount) * 40 : 0;
  const qualityScore = Math.max(0, Math.min(100, round2(100 - missingCellPct * 2.5 - duplicatePenalty)));

  const dateColumn =
    detectSemanticColumn(colProfiles, 'date', [/date/, /month/, /time/, /period/, /order_date/]) ??
    colProfiles.find((c) => c.inferredType === 'date')?.name ??
    null;

  const revenueColumn =
    detectSemanticColumn(colProfiles, 'number', [/revenue/, /sales/, /amount/, /turnover/, /gmv/, /total/]) ??
    colProfiles.find((c) => c.inferredType === 'number')?.name ??
    null;

  const profitColumn = detectSemanticColumn(
    colProfiles,
    'number',
    [/profit/, /net_income/, /margin_usd/, /ebitda/, /earnings/],
    revenueColumn ? [revenueColumn] : []
  );

  const costColumn = detectSemanticColumn(
    colProfiles,
    'number',
    [/cost/, /cogs/, /expense/, /spend/],
    [revenueColumn, profitColumn].filter(Boolean) as string[]
  );

  const unitsColumn = detectSemanticColumn(
    colProfiles,
    'number',
    [/unit/, /qty/, /quantity/, /volume/, /count/, /orders/],
    [revenueColumn, profitColumn, costColumn].filter(Boolean) as string[]
  );

  const productColumn =
    detectSemanticColumn(colProfiles, 'string', [/product/, /item/, /sku/, /service/, /category/, /plan/]) ??
    colProfiles.find((c) => c.inferredType === 'string' && c.uniqueCount > 1 && c.uniqueCount <= rowCount * 0.8)?.name ??
    null;

  const regionColumn =
    detectSemanticColumn(
      colProfiles,
      'string',
      [/region/, /territory/, /country/, /market/, /state/, /city/, /area/, /segment/, /channel/],
      productColumn ? [productColumn] : []
    ) ??
    colProfiles.find(
      (c) =>
        c.inferredType === 'string' &&
        c.name !== productColumn &&
        c.uniqueCount >= 2 &&
        c.uniqueCount <= 25
    )?.name ??
    null;

  return {
    id: uuidv4(),
    datasetId,
    rowCount,
    columnCount,
    totalMissingCells,
    missingCellPct,
    duplicateRowCount,
    qualityScore,
    columns: colProfiles,
    detectedSemanticColumns: {
      dateColumn,
      productColumn,
      regionColumn,
      revenueColumn,
      profitColumn,
      costColumn,
      unitsColumn,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function runCleaningPipeline(
  datasetId: string,
  rows: DataRow[],
  columns: string[],
  profile: DataProfile,
  options: CleaningOptions
): { preview: CleaningPreview; cleanedRows: DataRow[] } {
  const sampleChanges: CleaningPreview['sampleChanges'] = [];
  let duplicatesRemoved = 0;
  let nullsImputed = 0;
  let datesStandardized = 0;
  let whitespaceTrimmed = 0;

  const colMap = new Map(profile.columns.map((c) => [c.name, c]));
  const seen = new Set<string>();
  const cleanedRows: DataRow[] = [];

  rows.forEach((rawRow, idx) => {
    const sig = columns.map((c) => (isMissing(rawRow[c]) ? '' : String(rawRow[c]).trim())).join('||');
    if (options.dropDuplicates && seen.has(sig)) {
      duplicatesRemoved += 1;
      if (sampleChanges.length < 15) {
        sampleChanges.push({
          rowIndex: idx + 1,
          column: '*',
          before: 'Exact duplicate row',
          after: 'Removed',
          reason: 'Duplicate detection',
        });
      }
      return;
    }
    seen.add(sig);

    const nextRow: DataRow = {};
    for (const col of columns) {
      let val = rawRow[col];
      const colInfo = colMap.get(col);

      if (options.trimWhitespace && typeof val === 'string' && val !== val.trim()) {
        const trimmed = val.trim();
        whitespaceTrimmed += 1;
        if (sampleChanges.length < 15) {
          sampleChanges.push({
            rowIndex: idx + 1,
            column: col,
            before: `"${val}"`,
            after: `"${trimmed}"`,
            reason: 'Whitespace trimmed',
          });
        }
        val = trimmed;
      }

      if (isMissing(val)) {
        if (colInfo?.inferredType === 'number' && options.fillNumericNulls !== 'none') {
          const replacement =
            options.fillNumericNulls === 'median'
              ? colInfo.median ?? 0
              : options.fillNumericNulls === 'mean'
                ? colInfo.mean ?? 0
                : 0;
          nullsImputed += 1;
          if (sampleChanges.length < 15) {
            sampleChanges.push({
              rowIndex: idx + 1,
              column: col,
              before: 'NULL',
              after: String(replacement),
              reason: `Imputed with column ${options.fillNumericNulls}`,
            });
          }
          val = replacement;
        } else if (colInfo?.inferredType === 'string' && options.fillCategoricalNulls === 'unknown') {
          nullsImputed += 1;
          if (sampleChanges.length < 15) {
            sampleChanges.push({
              rowIndex: idx + 1,
              column: col,
              before: 'NULL',
              after: 'Unknown',
              reason: 'Filled missing category',
            });
          }
          val = 'Unknown';
        }
      } else if (options.standardizeDates && colInfo?.inferredType === 'date') {
        const iso = parseDateISO(val);
        if (iso && iso !== String(val).trim()) {
          datesStandardized += 1;
          if (sampleChanges.length < 15) {
            sampleChanges.push({
              rowIndex: idx + 1,
              column: col,
              before: String(val),
              after: iso,
              reason: 'Standardized to ISO YYYY-MM-DD',
            });
          }
          val = iso;
        }
      }

      nextRow[col] = val;
    }

    cleanedRows.push(nextRow);
  });

  return {
    cleanedRows,
    preview: {
      datasetId,
      originalRowCount: rows.length,
      cleanedRowCount: cleanedRows.length,
      duplicatesRemoved,
      nullsImputed,
      datesStandardized,
      whitespaceTrimmed,
      sampleChanges,
    },
  };
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return 0;
  return round2(num / Math.sqrt(denX * denY));
}

function nextMonthLabel(ym: string, offset: number): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return `Forecast +${offset}`;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1 + offset;
  const d = new Date(Date.UTC(year, month, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function runFullDeterministicAnalysis(
  analysisRunId: string,
  rows: DataRow[],
  profile: DataProfile
): {
  metricsSummary: ComputedMetricsSummary;
  visualizations: Visualization[];
  mlModel: MLModelResult;
  evaluations: EvaluationCheck[];
  deterministicFindings: Finding[];
  deterministicSummary: string;
  deterministicRecommendations: string[];
} {
  const {
    dateColumn,
    productColumn,
    regionColumn,
    revenueColumn,
    profitColumn,
    costColumn,
    unitsColumn,
  } = profile.detectedSemanticColumns;

  let totalRevenue = 0;
  let totalProfit = 0;
  let totalCost = 0;
  let totalUnits = 0;
  let validRevenueRows = 0;

  const productAgg = new Map<string, { revenue: number; profit: number; units: number }>();
  const monthAgg = new Map<string, { revenue: number; profit: number; orders: number }>();
  const regionAgg = new Map<string, { revenue: number; profit: number; orders: number }>();
  const revenueValues: Array<{ rowIndex: number; label: string; value: number }> = [];

  rows.forEach((row, idx) => {
    const rev = revenueColumn ? parseNumeric(row[revenueColumn]) : null;
    const cost = costColumn ? parseNumeric(row[costColumn]) : null;
    let prof = profitColumn ? parseNumeric(row[profitColumn]) : null;
    if (prof === null && rev !== null && cost !== null) {
      prof = rev - cost;
    }
    const units = unitsColumn ? parseNumeric(row[unitsColumn]) : 1;

    if (rev !== null) {
      totalRevenue += rev;
      validRevenueRows += 1;
      const prodLabel = productColumn && !isMissing(row[productColumn]) ? String(row[productColumn]).trim() : `Row ${idx + 1}`;
      revenueValues.push({ rowIndex: idx + 1, label: prodLabel, value: rev });
    }
    if (prof !== null) totalProfit += prof;
    if (cost !== null) totalCost += cost;
    if (units !== null) totalUnits += units;

    if (productColumn) {
      const prod = isMissing(row[productColumn]) ? 'Unassigned' : String(row[productColumn]).trim();
      const cur = productAgg.get(prod) ?? { revenue: 0, profit: 0, units: 0 };
      cur.revenue += rev ?? 0;
      cur.profit += prof ?? 0;
      cur.units += units ?? 1;
      productAgg.set(prod, cur);
    }

    if (dateColumn) {
      const iso = parseDateISO(row[dateColumn]);
      if (iso) {
        const ym = iso.slice(0, 7);
        const cur = monthAgg.get(ym) ?? { revenue: 0, profit: 0, orders: 0 };
        cur.revenue += rev ?? 0;
        cur.profit += prof ?? 0;
        cur.orders += 1;
        monthAgg.set(ym, cur);
      }
    }

    if (regionColumn) {
      const reg = isMissing(row[regionColumn]) ? 'Unassigned' : String(row[regionColumn]).trim();
      const cur = regionAgg.get(reg) ?? { revenue: 0, profit: 0, orders: 0 };
      cur.revenue += rev ?? 0;
      cur.profit += prof ?? 0;
      cur.orders += 1;
      regionAgg.set(reg, cur);
    }
  });

  totalRevenue = round2(totalRevenue);
  totalProfit = round2(totalProfit);
  totalCost = round2(totalCost);
  totalUnits = round2(totalUnits);
  const profitMarginPct = totalRevenue > 0 ? round2((totalProfit / totalRevenue) * 100) : 0;
  const averageOrderValue = validRevenueRows > 0 ? round2(totalRevenue / validRevenueRows) : 0;

  const topProducts = Array.from(productAgg.entries())
    .map(([product, stats]) => ({
      product,
      revenue: round2(stats.revenue),
      profit: round2(stats.profit),
      units: round2(stats.units),
      marginPct: stats.revenue > 0 ? round2((stats.profit / stats.revenue) * 100) : 0,
      sharePct: totalRevenue > 0 ? round2((stats.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const sortedMonths = Array.from(monthAgg.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const monthlyTrends = sortedMonths.map(([month, stats], idx) => {
    const prev = idx > 0 ? sortedMonths[idx - 1][1].revenue : null;
    const momChangePct = prev && prev > 0 ? round2(((stats.revenue - prev) / prev) * 100) : null;
    return {
      month,
      revenue: round2(stats.revenue),
      profit: round2(stats.profit),
      orders: stats.orders,
      momChangePct,
    };
  });

  const regionalPerformance = Array.from(regionAgg.entries())
    .map(([region, stats]) => ({
      region,
      revenue: round2(stats.revenue),
      profit: round2(stats.profit),
      orders: stats.orders,
      marginPct: stats.revenue > 0 ? round2((stats.profit / stats.revenue) * 100) : 0,
      sharePct: totalRevenue > 0 ? round2((stats.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // IQR Outlier detection on primary revenue column
  const sortedRevVals = revenueValues.map((r) => r.value).sort((a, b) => a - b);
  const q1 = quantile(sortedRevVals, 0.25);
  const q3 = quantile(sortedRevVals, 0.75);
  const iqr = q3 - q1;
  const highThreshold = round2(q3 + 1.5 * iqr);
  const outliers = revenueValues
    .filter((item) => iqr > 0 && item.value > highThreshold)
    .sort((a, b) => b.value - a.value)
    .slice(0, 12)
    .map((item) => ({
      rowIndex: item.rowIndex,
      label: item.label,
      metric: revenueColumn ?? 'value',
      value: round2(item.value),
      thresholdHigh: highThreshold,
    }));

  const metricsSummary: ComputedMetricsSummary = {
    totalRevenue,
    totalProfit,
    totalCost,
    totalUnits,
    profitMarginPct,
    averageOrderValue,
    missingCellsCount: profile.totalMissingCells,
    missingCellPct: profile.missingCellPct,
    duplicateRowsCount: profile.duplicateRowCount,
    outlierCount: outliers.length,
    topProducts: topProducts.slice(0, 10),
    monthlyTrends,
    regionalPerformance,
    outliers,
  };

  // OLS Linear Regression Trend Forecast over monthly revenue
  const n = monthlyTrends.length;
  let slope = 0;
  let intercept = averageOrderValue;
  let r2 = 0;
  let rmse = 0;
  let mae = 0;
  let monthlyGrowthRatePct = 0;
  const forecast: MLModelResult['forecast'] = [];

  if (n >= 2) {
    const xs = monthlyTrends.map((_, i) => i);
    const ys = monthlyTrends.map((m) => m.revenue);
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += (xs[i] - meanX) * (ys[i] - meanY);
      den += (xs[i] - meanX) ** 2;
    }
    slope = den > 0 ? num / den : 0;
    intercept = meanY - slope * meanX;

    let ssRes = 0;
    let ssTot = 0;
    let absErr = 0;
    for (let i = 0; i < n; i++) {
      const pred = intercept + slope * xs[i];
      const err = ys[i] - pred;
      ssRes += err * err;
      ssTot += (ys[i] - meanY) ** 2;
      absErr += Math.abs(err);
    }
    r2 = ssTot > 0 ? Math.max(0, round2(1 - ssRes / ssTot)) : 0;
    rmse = round2(Math.sqrt(ssRes / n));
    mae = round2(absErr / n);
    monthlyGrowthRatePct = meanY > 0 ? round2((slope / meanY) * 100) : 0;

    const lastMonth = monthlyTrends[n - 1].month;
    for (let step = 1; step <= 3; step++) {
      const predicted = Math.max(0, round2(intercept + slope * (n - 1 + step)));
      const band = round2(Math.max(rmse * 1.25, predicted * 0.08));
      forecast.push({
        period: nextMonthLabel(lastMonth, step),
        predictedRevenue: predicted,
        lowerBound: Math.max(0, round2(predicted - band)),
        upperBound: round2(predicted + band),
      });
    }
  }

  // Pairwise Pearson correlations for numeric columns
  const numericCols = profile.columns.filter((c) => c.inferredType === 'number').slice(0, 6);
  const featureCorrelations: MLModelResult['featureCorrelations'] = [];
  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i + 1; j < numericCols.length; j++) {
      const colA = numericCols[i].name;
      const colB = numericCols[j].name;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const row of rows) {
        const a = parseNumeric(row[colA]);
        const b = parseNumeric(row[colB]);
        if (a !== null && b !== null) {
          xs.push(a);
          ys.push(b);
        }
      }
      featureCorrelations.push({
        featureA: colA,
        featureB: colB,
        pearsonR: pearsonCorrelation(xs, ys),
      });
    }
  }

  const mlModel: MLModelResult = {
    id: uuidv4(),
    analysisRunId,
    algorithm: 'Ordinary Least Squares (OLS) Time-Series Trend Regression',
    targetMetric: revenueColumn ?? 'Revenue',
    metrics: {
      r2,
      rmse,
      mae,
      monthlyGrowthRatePct,
      slopePerPeriod: round2(slope),
    },
    forecast,
    featureCorrelations: featureCorrelations.sort((a, b) => Math.abs(b.pearsonR) - Math.abs(a.pearsonR)),
  };

  // Visualizations
  const visualizations: Visualization[] = [];

  if (monthlyTrends.length > 0) {
    visualizations.push({
      id: uuidv4(),
      analysisRunId,
      title: 'Monthly Revenue & Profit Trend',
      subtitle: 'Chronological performance across reporting periods',
      chartType: 'composed',
      xKey: 'month',
      series: [
        { key: 'revenue', label: 'Revenue', color: '#1D4ED8', format: 'currency' },
        { key: 'profit', label: 'Profit', color: '#16A34A', format: 'currency' },
      ],
      data: monthlyTrends.map((m) => ({
        month: m.month,
        revenue: m.revenue,
        profit: m.profit,
        orders: m.orders,
      })),
    });
  }

  if (topProducts.length > 0) {
    visualizations.push({
      id: uuidv4(),
      analysisRunId,
      title: 'Top 5 Products by Revenue & Profit',
      subtitle: 'Highest-contributing products ranked by total revenue',
      chartType: 'bar',
      xKey: 'product',
      series: [
        { key: 'revenue', label: 'Revenue', color: '#1D4ED8', format: 'currency' },
        { key: 'profit', label: 'Profit', color: '#0F766E', format: 'currency' },
      ],
      data: topProducts.slice(0, 5).map((p) => ({
        product: p.product,
        revenue: p.revenue,
        profit: p.profit,
        marginPct: p.marginPct,
      })),
    });
  }

  if (regionalPerformance.length > 0) {
    visualizations.push({
      id: uuidv4(),
      analysisRunId,
      title: 'Regional Performance Breakdown',
      subtitle: 'Revenue and net profit distribution by region',
      chartType: 'bar',
      xKey: 'region',
      series: [
        { key: 'revenue', label: 'Revenue', color: '#334155', format: 'currency' },
        { key: 'profit', label: 'Profit', color: '#1D4ED8', format: 'currency' },
      ],
      data: regionalPerformance.map((r) => ({
        region: r.region,
        revenue: r.revenue,
        profit: r.profit,
        marginPct: r.marginPct,
      })),
    });
  }

  if (monthlyTrends.length >= 2 && forecast.length > 0) {
    visualizations.push({
      id: uuidv4(),
      analysisRunId,
      title: 'Revenue Trajectory & 3-Month Forecast',
      subtitle: `OLS linear trend projection (R² = ${r2.toFixed(2)})`,
      chartType: 'line',
      xKey: 'period',
      series: [
        { key: 'actual', label: 'Actual Revenue', color: '#1D4ED8', format: 'currency' },
        { key: 'forecast', label: 'Forecast Revenue', color: '#D97706', format: 'currency' },
      ],
      data: [
        ...monthlyTrends.slice(-6).map((m) => ({ period: m.month, actual: m.revenue })),
        ...forecast.map((f) => ({ period: f.period, forecast: f.predictedRevenue })),
      ],
    });
  }

  // Quality Control Evaluation Checks
  const sumRegional = round2(regionalPerformance.reduce((a, b) => a + b.revenue, 0));
  const sumMonthly = round2(monthlyTrends.reduce((a, b) => a + b.revenue, 0));
  const regionalDiff = Math.abs(sumRegional - totalRevenue);
  const monthlyDiff = Math.abs(sumMonthly - totalRevenue);

  const evaluations: EvaluationCheck[] = [
    {
      id: uuidv4(),
      analysisRunId,
      metricName: 'Regional Revenue Reconciliation',
      status: regionalPerformance.length === 0 ? 'warning' : regionalDiff <= 1 ? 'passed' : 'failed',
      expectedValue: `$${totalRevenue.toLocaleString()}`,
      actualValue: `$${sumRegional.toLocaleString()}`,
      notes:
        regionalPerformance.length === 0
          ? 'No regional column detected in dataset.'
          : regionalDiff <= 1
            ? 'Regional totals match aggregate revenue within rounding tolerance.'
            : `Variance of $${regionalDiff.toFixed(2)} detected due to missing region tags.`,
    },
    {
      id: uuidv4(),
      analysisRunId,
      metricName: 'Monthly Time-Series Reconciliation',
      status: monthlyTrends.length === 0 ? 'warning' : monthlyDiff <= 1 ? 'passed' : 'warning',
      expectedValue: `$${totalRevenue.toLocaleString()}`,
      actualValue: `$${sumMonthly.toLocaleString()}`,
      notes:
        monthlyTrends.length === 0
          ? 'No date column detected for chronological aggregation.'
          : monthlyDiff <= 1
            ? 'All dated rows reconciled against total revenue.'
            : `$${monthlyDiff.toFixed(2)} in rows lacked valid dates and were excluded from monthly trend series.`,
    },
    {
      id: uuidv4(),
      analysisRunId,
      metricName: 'Missing Value Integrity Audit',
      status: profile.missingCellPct <= 5 ? 'passed' : 'warning',
      expectedValue: '< 5.0% missing cells',
      actualValue: `${profile.totalMissingCells} cells (${profile.missingCellPct}%)`,
      notes:
        profile.totalMissingCells === 0
          ? 'Zero missing values detected across all columns.'
          : `Detected ${profile.totalMissingCells} missing values across ${profile.columns.filter((c) => c.missingCount > 0).length} column(s).`,
    },
    {
      id: uuidv4(),
      analysisRunId,
      metricName: 'Duplicate Record Screening',
      status: profile.duplicateRowCount === 0 ? 'passed' : 'warning',
      expectedValue: '0 duplicate rows',
      actualValue: `${profile.duplicateRowCount} duplicate rows`,
      notes:
        profile.duplicateRowCount === 0
          ? 'All records are unique.'
          : `Flagged ${profile.duplicateRowCount} exact duplicate rows; recommend deduplication via Data Cleaner.`,
    },
    {
      id: uuidv4(),
      analysisRunId,
      metricName: 'Forecast Model Fit Validation',
      status: n < 3 ? 'warning' : r2 >= 0.4 ? 'passed' : 'warning',
      expectedValue: 'R² >= 0.40',
      actualValue: `R² = ${r2.toFixed(2)} (RMSE $${rmse.toLocaleString()})`,
      notes:
        n < 3
          ? 'Fewer than 3 time periods available; trend forecast is directional.'
          : r2 >= 0.4
            ? 'Linear trend captures primary directional signal.'
            : 'High period-to-period volatility; consider seasonal decomposition.',
    },
  ];

  // Evidence-backed deterministic findings (used in Deterministic Fallback mode & as grounding input for Gemini)
  const top5 = topProducts.slice(0, 5);
  const topProd = top5[0];
  const topRegion = regionalPerformance[0];
  const lowestRegion = regionalPerformance[regionalPerformance.length - 1];
  const peakMonth = [...monthlyTrends].sort((a, b) => b.revenue - a.revenue)[0];
  const troughMonth = [...monthlyTrends].sort((a, b) => a.revenue - b.revenue)[0];

  const deterministicFindings: Finding[] = [
    {
      id: uuidv4(),
      analysisRunId,
      category: 'revenue',
      title: `Total revenue reached $${totalRevenue.toLocaleString()} with ${profitMarginPct}% net margin`,
      description: `Across ${profile.rowCount.toLocaleString()} records (${totalUnits.toLocaleString()} total units), cumulative profit totaled $${totalProfit.toLocaleString()} at an average order value of $${averageOrderValue.toLocaleString()}.`,
      severity: profitMarginPct >= 20 ? 'positive' : 'neutral',
      evidence: {
        totalRevenue: `$${totalRevenue.toLocaleString()}`,
        totalProfit: `$${totalProfit.toLocaleString()}`,
        profitMargin: `${profitMarginPct}%`,
        averageOrderValue: `$${averageOrderValue.toLocaleString()}`,
      },
    },
  ];

  if (topProd) {
    const top5Share = round2(top5.reduce((acc, p) => acc + p.sharePct, 0));
    deterministicFindings.push({
      id: uuidv4(),
      analysisRunId,
      category: 'products',
      title: `${topProd.product} leads product revenue at $${topProd.revenue.toLocaleString()} (${topProd.sharePct}% share)`,
      description: `The top 5 products (${top5.map((p) => p.product).join(', ')}) collectively generated ${top5Share}% of total revenue. ${topProd.product} delivered $${topProd.profit.toLocaleString()} in profit (${topProd.marginPct}% margin).`,
      severity: 'positive',
      evidence: {
        topProduct: topProd.product,
        topProductRevenue: `$${topProd.revenue.toLocaleString()}`,
        top5CombinedShare: `${top5Share}%`,
        topProductMargin: `${topProd.marginPct}%`,
      },
    });
  }

  if (peakMonth && troughMonth) {
    deterministicFindings.push({
      id: uuidv4(),
      analysisRunId,
      category: 'revenue',
      title: `Monthly revenue peaked in ${peakMonth.month} ($${peakMonth.revenue.toLocaleString()})`,
      description: `Revenue ranged from a low of $${troughMonth.revenue.toLocaleString()} in ${troughMonth.month} to a peak of $${peakMonth.revenue.toLocaleString()} in ${peakMonth.month}. Linear trend slope is ${slope >= 0 ? '+' : ''}$${round2(slope).toLocaleString()} per month (${monthlyGrowthRatePct >= 0 ? '+' : ''}${monthlyGrowthRatePct}% avg monthly drift).`,
      severity: slope >= 0 ? 'positive' : 'warning',
      evidence: {
        peakMonth: `${peakMonth.month} ($${peakMonth.revenue.toLocaleString()})`,
        lowestMonth: `${troughMonth.month} ($${troughMonth.revenue.toLocaleString()})`,
        monthlySlope: `$${round2(slope).toLocaleString()}/mo`,
        periodsAnalyzed: monthlyTrends.length,
      },
    });
  }

  if (topRegion && lowestRegion && topRegion.region !== lowestRegion.region) {
    deterministicFindings.push({
      id: uuidv4(),
      analysisRunId,
      category: 'regional',
      title: `${topRegion.region} outperforms all regions with ${topRegion.sharePct}% of revenue`,
      description: `${topRegion.region} recorded $${topRegion.revenue.toLocaleString()} in revenue ($${topRegion.profit.toLocaleString()} profit, ${topRegion.marginPct}% margin), whereas ${lowestRegion.region} lagged at $${lowestRegion.revenue.toLocaleString()} (${lowestRegion.sharePct}% share).`,
      severity: 'neutral',
      evidence: {
        leadingRegion: `${topRegion.region} ($${topRegion.revenue.toLocaleString()})`,
        trailingRegion: `${lowestRegion.region} ($${lowestRegion.revenue.toLocaleString()})`,
        regionalSpread: `$${round2(topRegion.revenue - lowestRegion.revenue).toLocaleString()}`,
      },
    });
  }

  deterministicFindings.push({
    id: uuidv4(),
    analysisRunId,
    category: 'data_quality',
    title: `Data quality audit: ${profile.totalMissingCells} missing values and ${profile.duplicateRowCount} duplicate rows`,
    description: `Dataset completeness is ${round2(100 - profile.missingCellPct)}% (quality score ${profile.qualityScore}/100). ${
      outliers.length > 0
        ? `Additionally, IQR screening flagged ${outliers.length} high-value revenue outlier(s) exceeding $${highThreshold.toLocaleString()}.`
        : 'No statistical outliers exceeded the upper IQR fence.'
    }`,
    severity: profile.totalMissingCells > 0 || profile.duplicateRowCount > 0 ? 'warning' : 'positive',
    evidence: {
      missingCells: profile.totalMissingCells,
      duplicateRows: profile.duplicateRowCount,
      outliersFlagged: outliers.length,
      qualityScore: `${profile.qualityScore}/100`,
    },
  });

  if (forecast.length > 0) {
    const nextQTotal = round2(forecast.reduce((a, b) => a + b.predictedRevenue, 0));
    deterministicFindings.push({
      id: uuidv4(),
      analysisRunId,
      category: 'forecast',
      title: `Projected next 3 months revenue: $${nextQTotal.toLocaleString()}`,
      description: `OLS time-series regression projects ${forecast.map((f) => `${f.period}: $${f.predictedRevenue.toLocaleString()}`).join(', ')} with model fit R² = ${r2.toFixed(2)} and RMSE = $${rmse.toLocaleString()}.`,
      severity: 'neutral',
      evidence: {
        next3MonthsProjected: `$${nextQTotal.toLocaleString()}`,
        modelR2: r2.toFixed(2),
        rmse: `$${rmse.toLocaleString()}`,
      },
    });
  }

  const deterministicSummary = `Analysis of ${profile.rowCount.toLocaleString()} records confirms $${totalRevenue.toLocaleString()} in total revenue and $${totalProfit.toLocaleString()} in net profit (${profitMarginPct}% margin). ${
    topProd ? `${topProd.product} is the #1 product (${topProd.sharePct}% revenue share). ` : ''
  }${
    topRegion ? `${topRegion.region} leads regional performance (${topRegion.sharePct}% share). ` : ''
  }Data validation surfaced ${profile.totalMissingCells} missing values and ${profile.duplicateRowCount} duplicate records requiring remediation prior to automated executive publishing.`;

  const deterministicRecommendations = [
    topProd
      ? `Prioritize inventory and promotional budget behind ${topProd.product} and top 5 SKUs, which drive ${round2(top5.reduce((a, p) => a + p.sharePct, 0))}% of revenue.`
      : 'Focus commercial investment on highest-margin product categories identified in the breakdown.',
    lowestRegion
      ? `Launch targeted demand generation in ${lowestRegion.region} (currently ${lowestRegion.sharePct}% share) by replicating channel mix from ${topRegion?.region ?? 'top region'}.`
      : 'Benchmark regional pricing and sales conversion across territories.',
    profile.totalMissingCells > 0 || profile.duplicateRowCount > 0
      ? `Apply the Data Cleaner pipeline to resolve ${profile.totalMissingCells} missing values and remove ${profile.duplicateRowCount} duplicate records before recurring BI refreshes.`
      : 'Maintain automated schema and completeness checks on incoming file drops.',
    outliers.length > 0
      ? `Review the ${outliers.length} high-value transactions exceeding $${highThreshold.toLocaleString()} to separate enterprise bulk orders from data-entry errors.`
      : 'Monitor monthly margin variance against the OLS forecast baseline.',
  ];

  return {
    metricsSummary,
    visualizations,
    mlModel,
    evaluations,
    deterministicFindings,
    deterministicSummary,
    deterministicRecommendations,
  };
}

export function buildReportMarkdown(params: {
  title: string;
  datasetName: string;
  mode: string;
  provider: string;
  executiveSummary: string;
  metrics: ComputedMetricsSummary;
  findings: Finding[];
  evaluations: EvaluationCheck[];
  recommendations: string[];
}): string {
  const {
    title,
    datasetName,
    mode,
    provider,
    executiveSummary,
    metrics,
    findings,
    evaluations,
    recommendations,
  } = params;

  const lines: string[] = [
    `# ${title}`,
    ``,
    `**Dataset:** ${datasetName}  `,
    `**Execution Mode:** ${mode}  `,
    `**Analytical Synthesis:** ${provider}  `,
    `**Generated:** ${new Date().toISOString()}`,
    ``,
    `## Executive Summary`,
    ``,
    executiveSummary,
    ``,
    `## Core Financial & Quality Metrics`,
    ``,
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Total Revenue | $${metrics.totalRevenue.toLocaleString()} |`,
    `| Total Profit | $${metrics.totalProfit.toLocaleString()} |`,
    `| Profit Margin | ${metrics.profitMarginPct}% |`,
    `| Average Order Value | $${metrics.averageOrderValue.toLocaleString()} |`,
    `| Total Units | ${metrics.totalUnits.toLocaleString()} |`,
    `| Missing Cells | ${metrics.missingCellsCount} (${metrics.missingCellPct}%) |`,
    `| Duplicate Rows | ${metrics.duplicateRowsCount} |`,
    `| Statistical Outliers | ${metrics.outlierCount} |`,
    ``,
  ];

  if (metrics.topProducts.length > 0) {
    lines.push(`## Top 5 Products`, ``, `| Product | Revenue | Profit | Margin | Share |`, `| --- | ---: | ---: | ---: | ---: |`);
    metrics.topProducts.slice(0, 5).forEach((p) => {
      lines.push(
        `| ${p.product} | $${p.revenue.toLocaleString()} | $${p.profit.toLocaleString()} | ${p.marginPct}% | ${p.sharePct}% |`
      );
    });
    lines.push(``);
  }

  if (metrics.regionalPerformance.length > 0) {
    lines.push(`## Regional Performance`, ``, `| Region | Revenue | Profit | Orders | Margin | Share |`, `| --- | ---: | ---: | ---: | ---: | ---: |`);
    metrics.regionalPerformance.forEach((r) => {
      lines.push(
        `| ${r.region} | $${r.revenue.toLocaleString()} | $${r.profit.toLocaleString()} | ${r.orders} | ${r.marginPct}% | ${r.sharePct}% |`
      );
    });
    lines.push(``);
  }

  lines.push(`## Evidence-Backed Findings`, ``);
  findings.forEach((f, idx) => {
    const ev = Object.entries(f.evidence)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ');
    lines.push(`${idx + 1}. **${f.title}**  `, `   ${f.description}  `, `   *Evidence:* ${ev}`, ``);
  });

  lines.push(`## Quality Control Verification`, ``, `| Check | Status | Expected | Actual |`, `| --- | --- | --- | --- |`);
  evaluations.forEach((e) => {
    lines.push(`| ${e.metricName} | ${e.status.toUpperCase()} | ${e.expectedValue} | ${e.actualValue} |`);
  });
  lines.push(``);

  lines.push(`## Strategic Recommendations`, ``);
  recommendations.forEach((rec, i) => {
    lines.push(`${i + 1}. ${rec}`);
  });

  return lines.join('\n');
}

// Safe in-process read-only SQL query executor for SELECT / WHERE / GROUP BY / ORDER BY / LIMIT
export function executeSafeReadOnlySQL(
  sql: string,
  tables: Record<string, DataRow[]>,
  maxRows = 250
): SQLQueryResult {
  const started = Date.now();
  const normalized = sql.trim().replace(/;+$/, '');

  const selectMatch = normalized.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_"-]+)([\s\S]*)$/i);
  if (!selectMatch) {
    throw new Error('Could not parse SELECT ... FROM <table> statement.');
  }

  const selectClause = selectMatch[1].trim();
  const rawTable = selectMatch[2].replace(/"/g, '').toLowerCase();
  const remainder = selectMatch[3].trim();

  const tableKey = Object.keys(tables).find((k) => k.toLowerCase() === rawTable);
  if (!tableKey) {
    throw new Error(`Table "${rawTable}" not found. Available tables: ${Object.keys(tables).join(', ')}`);
  }

  let workingRows = [...tables[tableKey]];

  // Parse optional WHERE, GROUP BY, ORDER BY, LIMIT
  const whereMatch = remainder.match(/\bWHERE\s+([\s\S]+?)(?=\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|$)/i);
  const groupMatch = remainder.match(/\bGROUP\s+BY\s+([\s\S]+?)(?=\bORDER\s+BY\b|\bLIMIT\b|$)/i);
  const orderMatch = remainder.match(/\bORDER\s+BY\s+([\s\S]+?)(?=\bLIMIT\b|$)/i);
  const limitMatch = remainder.match(/\bLIMIT\s+(\d+)/i);

  if (whereMatch) {
    const condStr = whereMatch[1].trim();
    const parts = condStr.split(/\s+AND\s+/i);
    for (const part of parts) {
      const m = part.trim().match(/^([a-zA-Z0-9_]+)\s*(=|!=|<>|>=|<=|>|<|LIKE)\s*(['"]?)(.+?)\3$/i);
      if (!m) {
        throw new Error(`Unsupported WHERE condition: "${part.trim()}". Use column = 'value' or numeric comparisons.`);
      }
      const [, col, op, , rawVal] = m;
      const numTarget = parseNumeric(rawVal);
      workingRows = workingRows.filter((row) => {
        const key = Object.keys(row).find((k) => k.toLowerCase() === col.toLowerCase());
        const cell = key ? row[key] : null;
        if (op.toUpperCase() === 'LIKE') {
          const regex = new RegExp(`^${rawVal.replace(/%/g, '.*')}$`, 'i');
          return cell !== null && regex.test(String(cell));
        }
        const cellNum = parseNumeric(cell);
        if (cellNum !== null && numTarget !== null && ['>', '<', '>=', '<='].includes(op)) {
          if (op === '>') return cellNum > numTarget;
          if (op === '<') return cellNum < numTarget;
          if (op === '>=') return cellNum >= numTarget;
          if (op === '<=') return cellNum <= numTarget;
        }
        const left = cell === null || cell === undefined ? '' : String(cell).trim().toLowerCase();
        const right = rawVal.trim().toLowerCase();
        if (op === '=') return left === right;
        if (op === '!=' || op === '<>') return left !== right;
        return false;
      });
    }
  }

  const selectItems = selectClause.split(',').map((s) => s.trim());
  let resultRows: DataRow[] = [];

  const hasAgg = selectItems.some((item) => /\b(SUM|AVG|COUNT|MIN|MAX)\s*\(/i.test(item));

  if (groupMatch || hasAgg) {
    const groupCols = groupMatch
      ? groupMatch[1].split(',').map((c) => c.trim())
      : [];

    const groups = new Map<string, DataRow[]>();
    for (const row of workingRows) {
      const key =
        groupCols.length === 0
          ? '__ALL__'
          : groupCols
              .map((gc) => {
                const actualCol = Object.keys(row).find((k) => k.toLowerCase() === gc.toLowerCase());
                return actualCol && !isMissing(row[actualCol]) ? String(row[actualCol]).trim() : 'NULL';
              })
              .join('||');
      const arr = groups.get(key) ?? [];
      arr.push(row);
      groups.set(key, arr);
    }

    for (const [, grpRows] of groups.entries()) {
      const outRow: DataRow = {};
      for (const item of selectItems) {
        const aliasMatch = item.match(/^([\s\S]+?)\s+AS\s+([a-zA-Z0-9_]+)$/i);
        const expr = (aliasMatch ? aliasMatch[1] : item).trim();
        const alias = (aliasMatch ? aliasMatch[2] : expr).trim();

        const aggMatch = expr.match(/^(SUM|AVG|COUNT|MIN|MAX)\s*\(\s*(\*|[a-zA-Z0-9_]+)\s*\)$/i);
        if (aggMatch) {
          const fn = aggMatch[1].toUpperCase();
          const colArg = aggMatch[2];
          if (fn === 'COUNT') {
            outRow[alias] =
              colArg === '*'
                ? grpRows.length
                : grpRows.filter((r) => {
                    const ak = Object.keys(r).find((k) => k.toLowerCase() === colArg.toLowerCase());
                    return ak ? !isMissing(r[ak]) : false;
                  }).length;
          } else {
            const nums = grpRows
              .map((r) => {
                const ak = Object.keys(r).find((k) => k.toLowerCase() === colArg.toLowerCase());
                return ak ? parseNumeric(r[ak]) : null;
              })
              .filter((v): v is number => v !== null);
            if (nums.length === 0) {
              outRow[alias] = 0;
            } else if (fn === 'SUM') {
              outRow[alias] = round2(nums.reduce((a, b) => a + b, 0));
            } else if (fn === 'AVG') {
              outRow[alias] = round2(nums.reduce((a, b) => a + b, 0) / nums.length);
            } else if (fn === 'MIN') {
              outRow[alias] = round2(Math.min(...nums));
            } else if (fn === 'MAX') {
              outRow[alias] = round2(Math.max(...nums));
            }
          }
        } else {
          const sample = grpRows[0] ?? {};
          const ak = Object.keys(sample).find((k) => k.toLowerCase() === expr.toLowerCase());
          outRow[alias] = ak ? sample[ak] : null;
        }
      }
      resultRows.push(outRow);
    }
  } else {
    resultRows = workingRows.map((row) => {
      if (selectClause === '*') return { ...row };
      const outRow: DataRow = {};
      for (const item of selectItems) {
        const aliasMatch = item.match(/^([a-zA-Z0-9_]+)\s+AS\s+([a-zA-Z0-9_]+)$/i);
        const colName = (aliasMatch ? aliasMatch[1] : item).trim();
        const alias = (aliasMatch ? aliasMatch[2] : colName).trim();
        const ak = Object.keys(row).find((k) => k.toLowerCase() === colName.toLowerCase());
        outRow[alias] = ak ? row[ak] : null;
      }
      return outRow;
    });
  }

  if (orderMatch) {
    const orderSpec = orderMatch[1].trim().split(',')[0].trim();
    const [orderCol, orderDirRaw] = orderSpec.split(/\s+/);
    const dir = orderDirRaw?.toUpperCase() === 'DESC' ? -1 : 1;
    resultRows.sort((a, b) => {
      const ka = Object.keys(a).find((k) => k.toLowerCase() === orderCol.toLowerCase());
      const kb = Object.keys(b).find((k) => k.toLowerCase() === orderCol.toLowerCase());
      const va = ka ? a[ka] : null;
      const vb = kb ? b[kb] : null;
      const na = parseNumeric(va);
      const nb = parseNumeric(vb);
      if (na !== null && nb !== null) return (na - nb) * dir;
      return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
    });
  }

  const requestedLimit = limitMatch ? Math.min(Number(limitMatch[1]), maxRows) : maxRows;
  const truncated = resultRows.length > requestedLimit;
  const finalRows = resultRows.slice(0, requestedLimit);
  const outCols = finalRows.length > 0 ? Object.keys(finalRows[0]) : [];

  return {
    sql: normalized,
    tableName: tableKey,
    columns: outCols,
    rows: finalRows,
    rowCount: finalRows.length,
    executionMs: Math.max(1, Date.now() - started),
    truncated,
  };
}
