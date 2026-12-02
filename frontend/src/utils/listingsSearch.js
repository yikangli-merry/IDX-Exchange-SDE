const FILTER_NAMES = ["city", "zipcode", "minPrice", "maxPrice", "beds", "baths"];

export function readListingsSearch(search) {
  const query = new URLSearchParams(search);
  const filters = {};
  if (FILTER_NAMES.some((name) => query.get(name)?.trim())) {
    FILTER_NAMES.forEach((name) => { filters[name] = query.get(name)?.trim() || ""; });
  }
  const page = Number(query.get("page") || 1);
  const sorting = {};
  ["sortBy", "sortOrder"].forEach((name) => {
    if (query.has(name)) sorting[name] = query.get(name);
  });
  return { filters, sorting, page: Number.isSafeInteger(page) && page >= 1 && page <= 1000000 ? page : 1 };
}

export function buildListingsSearch({ filters, page, sorting }) {
  const query = new URLSearchParams();
  FILTER_NAMES.forEach((name) => {
    const value = String(filters[name] ?? "").trim();
    if (value) query.set(name, value);
  });
  Object.entries(sorting).forEach(([name, value]) => query.set(name, value));
  if (page > 1) query.set("page", String(page));
  return query.toString();
}
