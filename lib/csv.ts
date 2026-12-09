export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      // ignore, handled by \n
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Blank lines at the very end of a file are a formatting artifact, not rows. */
function dropTrailingBlank(rows: string[][]): { rows: string[][]; trailing: number } {
  let end = rows.length;
  while (end > 0 && rows[end - 1].every((c) => c.trim() === '')) end -= 1;
  return { rows: rows.slice(0, end), trailing: rows.length - end };
}

const TEXT_COLUMNS = ['text', 'transcript', 'content', 'sentence', 'النص', 'الجملة', 'نص'];

export interface ExtractResult {
  texts: string[];
  column: string;
  /** Rows that were dropped before scoring, and why. Shown to the user, never silent. */
  skipped: number;
  skippedReason: string | null;
  /**
   * Set when the file has no text column at all. The upload is refused with this message
   * instead of scoring whichever column happened to be first: a wrong report is worse
   * than a clear error.
   */
  problem: string | null;
}

export function extractTextsFromCsv(content: string): ExtractResult {
  const parsed = dropTrailingBlank(parseCsv(content));
  const rows = parsed.rows;
  if (rows.length === 0) {
    return {
      texts: [],
      column: 'text',
      skipped: parsed.trailing,
      skippedReason: parsed.trailing ? `${parsed.trailing} سطر فاضي في آخر الملف` : null,
      problem: null
    };
  }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  let colIndex = header.findIndex((h) => TEXT_COLUMNS.includes(h));
  let dataRows = rows.slice(1);
  if (colIndex === -1) {
    const singleColumn = rows.every((r) => r.length <= 1);
    if (!singleColumn) {
      return {
        texts: [],
        column: '',
        skipped: parsed.trailing,
        skippedReason: null,
        problem:
          `مفيش عمود نص في الملف. الأعمدة اللي لقيناها في أول سطر: ${rows[0].map((h) => h.trim()).join(' · ')}. ` +
          'سمّي عمود النص text أو transcript أو content أو sentence أو النص، أو ارفع ملف بعمود واحد فيه النص بس.'
      };
    }
    colIndex = 0;
    dataRows = rows;
  }
  // Every data line becomes a row. A line with no text is a defect the checks must see
  // (shape.empty), so it is never dropped silently; only blank lines at the end are.
  const texts = dataRows.map((r) => (r[colIndex] ?? '').trim());
  return {
    texts,
    column: rows[0][colIndex] || 'column 1',
    skipped: parsed.trailing,
    skippedReason: parsed.trailing ? `${parsed.trailing} سطر فاضي في آخر الملف` : null,
    problem: null
  };
}

/**
 * A plain text file: every line is one row. It is not CSV, so a comma inside a sentence
 * is just a comma; splitting it would cut the sentence (and hide the rest of the line
 * from the checks).
 */
export function extractTextsFromLines(content: string): ExtractResult {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === '') end -= 1;
  const kept = lines.slice(0, end).map((line) => line.trim());
  const trailing = lines.length - end;
  return {
    texts: kept,
    column: 'line',
    skipped: trailing,
    skippedReason: trailing ? `${trailing} سطر فاضي في آخر الملف` : null,
    problem: null
  };
}

export function extractTextsFromJsonl(content: string): ExtractResult {
  const texts: string[] = [];
  let column = 'text';
  let skipped = 0;
  let withoutTextKey = 0;
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed) {
      // Blank lines inside the file are reported; trailing ones are just a file ending.
      if (lines.slice(index + 1).some((rest) => rest.trim() !== '')) skipped += 1;
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        texts.push(parsed.trim());
        continue;
      }
      if (parsed && typeof parsed === 'object') {
        const key = Object.keys(parsed).find((k) => TEXT_COLUMNS.includes(k.toLowerCase()));
        const stringValues = Object.values(parsed).filter((v) => typeof v === 'string') as string[];
        if (key) column = key;
        if (key && typeof parsed[key] === 'string') {
          texts.push(String(parsed[key]).trim());
        } else if (!key && stringValues.length === 1 && stringValues[0].trim()) {
          // A single string field is unambiguous; several of them are not, so the line is
          // reported as skipped instead of guessing which one is the text.
          texts.push(stringValues[0].trim());
        } else {
          withoutTextKey += 1;
        }
      }
    } catch {
      skipped += 1;
    }
  }
  if (texts.length === 0 && withoutTextKey > 0) {
    return {
      texts: [],
      column,
      skipped,
      skippedReason: null,
      problem:
        'مفيش عمود نص في الملف. كل سطر JSON لازم يكون فيه مفتاح text أو transcript أو content أو sentence أو النص، ' +
        'أو قيمة نص واحدة بس.'
    };
  }
  const notes = [
    skipped ? `${skipped} سطر مش JSON صالح أو فاضي` : null,
    withoutTextKey ? `${withoutTextKey} سطر من غير مفتاح نص معروف فيه أكتر من قيمة نص` : null
  ].filter(Boolean);
  return {
    texts,
    column,
    skipped: skipped + withoutTextKey,
    skippedReason: notes.length ? notes.join(' · ') : null,
    problem: null
  };
}

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Excel and Sheets evaluate a cell that starts with = + - or @ as a formula.
 * Dataset rows are untrusted text, so those cells are prefixed with an
 * apostrophe, which the spreadsheet treats as literal text. Plain numbers keep
 * their minus sign so numeric columns still sort.
 */
export function neutralizeFormula(value: string): string {
  if (!value) return value;
  if (PLAIN_NUMBER.test(value)) return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const escape = (value: unknown): string => {
    const raw = value === null || value === undefined ? '' : String(value);
    const s = neutralizeFormula(raw);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map((c) => escape(row[c])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}
