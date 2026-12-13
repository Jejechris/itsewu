// Display only. Execute the original parameterized statement on the server.
type Statement = { sql: string; params: unknown[] };

function literal(value: unknown): string {
  if (value == null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (Array.isArray(value)) return "ARRAY[" + value.map(literal).join(", ") + "]";
  return "'" + String(value).replace(/'/g, "''") + "'";
}

// Match quoted text before bind positions, so values like 'O''Neil $1' stay intact.
const tokens = /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\$(\d+)|\b(?:FROM|WHERE|VALUES|RETURNING|SET|ORDER BY|GROUP BY|LEFT JOIN|INNER JOIN|JOIN|LIMIT|SELECT)\b/gi;

export function displaySql({ sql, params }: Statement) {
  const source = sql.trim();
  // The SQL console can contain arbitrary PostgreSQL syntax, including dollar quotes.
  if (!params.length && !/^INSERT INTO transactions\b/i.test(source)) return source;
  const text = source.replace(tokens, (part, position: string | undefined, offset: number) => {
    if (position) {
      const index = Number(position) - 1;
      return index >= 0 && index < params.length ? literal(params[index]) : part;
    }
    return offset && /^[a-z]/i.test(part) ? "\n" + part : part;
  });
  return text.trimEnd().replace(/;?$/, ";");
}

export function sqlFragments(sql: string) {
  return sql.split(/('(?:''|[^'])*'|"(?:""|[^"])*"|\b(?:SELECT|FROM|WHERE|JOIN|LEFT|ORDER BY|INSERT INTO|UPDATE|VALUES|SET|RETURNING|AND|OR|ON|AS|CASE|WHEN|THEN|ELSE|END|NULL|TRUE|FALSE|LOWER|CURRENT_DATE|NOW|\d+(?:\.\d+)?)\b)/gi)
    .filter(Boolean).map((text) => ({
      text,
      color: /^['"]/.test(text) ? "#fde68a" : /^\d/.test(text) ? "#bae6fd" :
        /^[A-Z]+(?: [A-Z]+)?$/.test(text) ? "#6ee7b7" : "#f1f5f9",
    }));
}
