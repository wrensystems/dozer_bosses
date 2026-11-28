const toInt = (v, fallback) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? fallback : n;
};

// Drops blank rows and coerces form strings so the API accepts partial progress.
export function buildPayload(data, done) {
  return {
    ...data,
    survey_completed: Boolean(done || data.survey_completed),
    members: (data.members ?? [])
      .filter((m) => m.name?.trim())
      .map((m) => ({ ...m, age: toInt(m.age, 0) })),
    dependents: (data.dependents ?? [])
      .filter((d) => d.name?.trim())
      .map((d) => ({ ...d, age: toInt(d.age, null) })),
    pets: (data.pets ?? [])
      .filter((p) => p.name?.trim())
      .map((p) => ({ ...p, count: toInt(p.count, 1) })),
    vehicles: (data.vehicles ?? [])
      .filter((v) => v.description?.trim())
      .map((v) => ({ ...v, capacity: toInt(v.capacity, 1) })),
  };
}
