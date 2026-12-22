export function getPath(obj: any, dotPath: string): any {
  if (!dotPath) return obj;
  if (obj === null || obj === undefined) return undefined;
  const parts = dotPath.split('.').filter(Boolean);
  let curr = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr) && /^\d+$/.test(part)) {
      curr = curr[Number(part)];
    } else if (typeof curr === 'object') {
      curr = curr[part];
    } else {
      return undefined;
    }
  }
  return curr;
}

export function setPath(obj: any, dotPath: string, value: any): any {
  if (!dotPath) return obj;
  const parts = dotPath.split('.').filter(Boolean);
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (curr[part] === undefined || curr[part] === null || typeof curr[part] !== 'object') {
      curr[part] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    curr = curr[part];
  }
  curr[parts[parts.length - 1]] = value;
  return obj;
}

export function interpolateTemplate(
  template: string,
  doc: { data: any; properties: Record<string, string> },
  processProps: Record<string, string>,
  params: string[] = []
): string {
  let out = template;
  // {1}, {2}... positional Boomi params
  params.forEach((val, idx) => {
    out = out.replaceAll(`{${idx + 1}}`, val ?? '');
  });
  // {{DDP.foo}} or {{DPP.bar}} or {{data.customer.name}}
  out = out.replace(/\{\{([^}]+)\}\}/g, (_match, expr: string) => {
    const key = expr.trim();
    if (key.startsWith('DDP.')) return doc.properties[key.slice(4)] ?? '';
    if (key.startsWith('DPP.')) return processProps[key.slice(4)] ?? '';
    if (key.startsWith('prop.')) return doc.properties[key.slice(5)] ?? processProps[key.slice(5)] ?? '';
    if (key.startsWith('data.')) {
      const v = getPath(doc.data, key.slice(5));
      return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    const direct = getPath(doc.data, key);
    if (direct !== undefined && direct !== null) {
      return typeof direct === 'object' ? JSON.stringify(direct) : String(direct);
    }
    return doc.properties[key] ?? processProps[key] ?? '';
  });
  return out;
}

export function parseCsvToObjects(csvText: string, delimiter = ',', hasHeader = true): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const firstRow = splitLine(lines[0]);
  const headers = hasHeader ? firstRow : firstRow.map((_, idx) => `col_${idx + 1}`);
  const startIdx = hasHeader ? 1 : 0;

  const rows: Record<string, string>[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export function objectsToCsv(rows: Record<string, any>[], delimiter = ','): string {
  if (!rows.length) return '';
  const headerSet = new Set<string>();
  for (const r of rows) {
    if (r && typeof r === 'object') {
      Object.keys(r).forEach((k) => headerSet.add(k));
    }
  }
  const headers = Array.from(headerSet);
  const esc = (v: any): string => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(delimiter) || s.includes('"') || s.includes('\n')) {
      return `"${s.replaceAll('"', '""')}"`;
    }
    return s;
  };
  const lines = [headers.join(delimiter)];
  for (const row of rows) {
    lines.push(headers.map((h) => esc(row?.[h])).join(delimiter));
  }
  return lines.join('\n');
}

export function objectToXml(obj: any, rootName = 'Root'): string {
  const escapeXml = (str: string) =>
    str
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');

  const renderNode = (key: string, val: any): string => {
    const safeTag = key.replace(/[^a-zA-Z0-9_-]/g, '_') || 'item';
    if (val === null || val === undefined) return `<${safeTag}/>`;
    if (Array.isArray(val)) {
      return val.map((item) => renderNode(safeTag, item)).join('');
    }
    if (typeof val === 'object') {
      const inner = Object.entries(val)
        .map(([k, v]) => renderNode(k, v))
        .join('');
      return `<${safeTag}>${inner}</${safeTag}>`;
    }
    return `<${safeTag}>${escapeXml(String(val))}</${safeTag}>`;
  };

  return `<?xml version="1.0" encoding="UTF-8"?>\n${renderNode(rootName, obj)}`;
}
