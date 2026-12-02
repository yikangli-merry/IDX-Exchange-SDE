const request = require("supertest");

jest.mock("../../src/db", () => ({ query: jest.fn() }));

const pool = require("../../src/db");
const app = require("../../src/app");

const listing = {
  id: 7,
  L_ListingID: "123456",
  L_Address: "123 Example Lane",
  L_City: "Irvine",
  L_SystemPrice: "850000.00",
};

const openHouse = {
  id: 12,
  L_ListingID: listing.L_ListingID,
  OpenHouseDate: "2026-12-12",
  OH_StartTime: "13:00:00",
  OH_EndTime: "16:00:00",
};

const listingPath = "/api/properties/" + listing.L_ListingID;
const openHousePath = listingPath + "/openhouses";

beforeEach(() => {
  pool.query.mockReset();
  jest.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

function mockListingPage(total = 1, results = [listing]) {
  pool.query
    .mockResolvedValueOnce([[{ total: String(total) }]])
    .mockResolvedValueOnce([results]);
}

describe("GET /api/properties", () => {
  test("returns the default paginated response", async () => {
    mockListingPage();

    const response = await request(app).get("/api/properties").expect(200);

    expect(response.body).toEqual({ total: 1, limit: 20, offset: 0, results: [listing] });
    expect(pool.query).toHaveBeenNthCalledWith(1, "SELECT COUNT(*) AS total FROM rets_property", []);
    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("ORDER BY id ASC LIMIT ? OFFSET ?"),
      [20, 0]
    );
  });

  test("returns total matches and binds the requested page after the filters", async () => {
    mockListingPage(34);

    const response = await request(app).get("/api/properties")
      .query({ city: "Irvine", beds: 3, limit: 5, offset: 10, sortBy: "L_SystemPrice", sortOrder: "desc" })
      .expect(200);

    expect(response.body).toEqual({ total: 34, limit: 5, offset: 10, results: [listing] });
    expect(pool.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("WHERE LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_Keyword2 = ?"),
      ["Irvine", 3]
    );
    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("ORDER BY L_SystemPrice DESC, id ASC LIMIT ? OFFSET ?"),
      ["Irvine", 3, 5, 10]
    );
  });

  test("returns an empty results array when no listings match", async () => {
    mockListingPage(0, []);

    const response = await request(app).get("/api/properties").query({ city: "No matches" }).expect(200);

    expect(response.body).toEqual({ total: 0, limit: 20, offset: 0, results: [] });
  });

  test.each([
    ["city", " Irvine ", "LOWER(TRIM(L_City)) = LOWER(TRIM(?))", "Irvine"],
    ["zipcode", "02601", "L_Zip = ?", "02601"],
    ["minPrice", "500000.50", "L_SystemPrice >= ?", 500000.5],
    ["maxPrice", "950000", "L_SystemPrice <= ?", 950000],
    ["beds", "3", "L_Keyword2 = ?", 3],
    ["baths", "2.5", "LM_Dec_3 = ?", 2.5],
  ])("applies the %s filter to both SQL queries", async (name, value, condition, bound) => {
    mockListingPage();

    await request(app).get("/api/properties").query({ [name]: value }).expect(200);

    const predicate = expect.stringContaining("WHERE " + condition);
    expect(pool.query).toHaveBeenNthCalledWith(1, predicate, [bound]);
    expect(pool.query).toHaveBeenNthCalledWith(2, predicate, [bound, 20, 0]);
  });

  test.each([
    ["unknown=true", "unknown"],
    ["limit=0", "limit"],
    ["limit=101", "limit"],
    ["offset=-1", "offset"],
    ["limit=5&limit=10", "limit"],
    ["city=%20", "city"],
    ["beds=2.5", "beds"],
    ["baths=abc", "baths"],
    ["minPrice=900000&maxPrice=500000", "minPrice"],
    ["sortBy=unsupported", "sortBy"],
    ["sortOrder=desc", "sortOrder"],
  ])("rejects invalid query %s before using the pool", async (query, field) => {
    const response = await request(app).get("/api/properties?" + query).expect(400);

    expect(response.body.error).toContain('"' + field + '"');
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe("GET /api/properties/:id", () => {
  test("returns the property for a numeric listing ID", async () => {
    pool.query.mockResolvedValueOnce([[listing]]);

    const response = await request(app).get(listingPath).expect(200);

    expect(response.body).toEqual(listing);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("FROM rets_property WHERE L_ListingID = ?"),
      [listing.L_ListingID]
    );
  });

  test("returns 404 for an unknown property", async () => {
    pool.query.mockResolvedValueOnce([[]]);

    const response = await request(app).get("/api/properties/999999").expect(404);

    expect(response.body).toEqual({ error: "Property not found for listing ID 999999." });
  });
});

describe("GET /api/properties/:id/openhouses", () => {
  test("returns open houses for an existing property", async () => {
    pool.query.mockResolvedValueOnce([[listing]]).mockResolvedValueOnce([[openHouse]]);

    const response = await request(app).get(openHousePath).expect(200);

    expect(response.body).toEqual([openHouse]);
    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("ORDER BY OpenHouseDate ASC, OH_StartTime ASC, id ASC"),
      [listing.L_ListingID]
    );
  });

  test("returns an empty array when the property has no scheduled open houses", async () => {
    pool.query.mockResolvedValueOnce([[listing]]).mockResolvedValueOnce([[]]);

    const response = await request(app).get(openHousePath).expect(200);

    expect(response.body).toEqual([]);
  });

  test("returns 404 without querying open houses when the property is unknown", async () => {
    pool.query.mockResolvedValueOnce([[]]);

    const response = await request(app).get("/api/properties/999999/openhouses").expect(404);

    expect(response.body).toEqual({ error: "Property not found for listing ID 999999." });
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

test.each(["/api/properties/abc", "/api/properties/abc/openhouses"])(
  "rejects an invalid listing ID at %s before using the pool",
  async (path) => {
    const response = await request(app).get(path).expect(400);

    expect(response.body).toEqual({ error: '"id" must be a numeric listing ID.' });
    expect(pool.query).not.toHaveBeenCalled();
  }
);

test.each([
  ["/api/properties", "Failed to search properties."],
  [listingPath, "Failed to load property."],
  [openHousePath, "Failed to load open houses."],
])("returns a public error at %s when the database rejects the query", async (path, message) => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  pool.query.mockRejectedValueOnce(new Error("Database connection failed"));

  const response = await request(app).get(path).expect(500);

  expect(response.body).toEqual({ error: message });
});
