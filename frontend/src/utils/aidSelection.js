export function formatAidSelection(kind, id) {
  return (kind === "request" || kind === "offer") && Number.isSafeInteger(id) && id > 0
    ? `${kind}-${id}` : null;
}

export function readAidSelection(search) {
  const values = new URLSearchParams(search).getAll("aid");
  const match = values.length === 1 && /^(request|offer)-([1-9]\d*)$/.exec(values[0]);
  if (!match) return null;
  const kind = match[1];
  const id = Number(match[2]);
  return formatAidSelection(kind, id) ? { kind, id } : null;
}
