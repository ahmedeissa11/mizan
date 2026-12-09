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
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const TEXT_COLUMNS = ['text', 'transcript', 'content', 'sentence', 'النص', 'الجملة', 'نص'];

export function extractTextsFromCsv(content: string): { texts: string[]; column: string } {
  const rows = parseCsv(content);
  if (rows.length === 0) return { texts: [], column: 'text' };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  let colIndex = header.findIndex((h) => TEXT_COLUMNS.includes(h));
  let dataRows = rows.slice(1);
  if (colIndex === -1) {
    colIndex = 0;
    dataRows = rows;
  }
  // A row that exists in the file but has no text is a defect the quality checks must see,
  // so only fully blank lines are dropped (parseCsv already does that), not empty text cells.
  const texts = dataRows.map((r) => (r[colIndex] ?? '').trim());
  return { texts, column: rows[0][colIndex] || 'column 1' };
}

export function extractTextsFromJsonl(content: string): { texts: string[]; column: string } {
  const texts: string[] = [];
  let column = 'text';
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        texts.push(parsed);
        continue;
      }
      if (parsed && typeof parsed === 'object') {
        const key = Object.keys(parsed).find((k) => TEXT_COLUMNS.includes(k.toLowerCase()));
        const value = key ? parsed[key] : Object.values(parsed).find((v) => typeof v === 'string');
        if (key) column = key;
        if (key && typeof parsed[key] === 'string') texts.push(String(parsed[key]).trim());
        else if (!key && typeof value === 'string' && value.trim()) texts.push(value.trim());
      }
    } catch {
      // skip malformed line
    }
  }
  return { texts, column };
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
