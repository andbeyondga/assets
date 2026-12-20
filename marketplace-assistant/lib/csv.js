// Reads and writes CSV files. Handles quoted values, commas and line breaks inside quotes.
(function (root) {
  function parse(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(v => String(v).trim() !== ''));
    if (!nonEmpty.length) return { headers: [], records: [] };
    const headers = nonEmpty[0].map(h => String(h).trim());
    const records = nonEmpty.slice(1).map(r => {
      const o = {};
      headers.forEach((h, idx) => { o[h] = r[idx] !== undefined ? String(r[idx]).trim() : ''; });
      return o;
    });
    return { headers, records };
  }

  function cell(v) {
    let s = v === null || v === undefined ? '' : String(v);
    // Stops spreadsheet apps from treating a value as a formula.
    if (/^[=+@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function stringify(headers, rows) {
    const lines = [headers.map(cell).join(',')];
    rows.forEach(r => lines.push(r.map(cell).join(',')));
    return lines.join('\r\n') + '\r\n';
  }

  const api = { parse, stringify };
  root.MA_CSV = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
