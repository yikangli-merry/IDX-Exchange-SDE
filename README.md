# 2026 Fall - SDE Internship Project

This repository contains the local setup for a real estate property listings project. The final project goal is to build a searchable, filterable, paginated property listings application using React, Node.js/Express, and MySQL, with support for property detail pages and open house schedules.

## Project Overview

IDX Exchange lets users search, filter, sort, and page through property listings. Each listing opens a detail page with photos, property facts, directions, and scheduled open houses.

![IDX Exchange listings page with filters and sample property cards](docs/images/week11-listings.png)

The screenshot uses sample listings.

## Tech Stack

| Layer | Versions |
|---|---|
| Runtime | Node.js 24.18.0 and npm 11.16.0 |
| Frontend | React 18.3.1, React Router 6.30.6, Create React App (react-scripts 5.0.1) |
| API and database | Express 5.2.1, mysql2 3.24.4, MySQL 8.4.11 in Docker |
| Tests | Backend Jest 30.5.2 and Supertest 7.3.2. Frontend Jest 27.5.1 and React Testing Library 14.3.1. |

## Local Setup

These steps use Windows PowerShell. Install Git, Node.js 24 with npm, and Docker Desktop with Linux containers enabled. Run each command from the repository root unless the step opens a different directory.

### 1. Clone the repository and get the data

```powershell
git clone https://github.com/yikangli-merry/IDX-Exchange-SDE.git
Set-Location IDX-Exchange-SDE
New-Item -ItemType Directory -Path source -Force | Out-Null
```

Get `rets_property.sql` and `rets_openhouse.sql` from the company and place them in `source/`.

### 2. Initialize MySQL

Start Docker Desktop. The first launch imports both dumps into the `rets` database and maps MySQL to host port `3307`.

```powershell
$propertySql = (Resolve-Path .\source\rets_property.sql).Path
$openHouseSql = (Resolve-Path .\source\rets_openhouse.sql).Path
$env:MYSQL_ROOT_PASSWORD = Read-Host "Choose a local MySQL password" -MaskInput

$mysqlArgs = @(
  'run', '--detach', '--name', 'idx-week11-mysql',
  '-p', '127.0.0.1:3307:3306', '-e', 'MYSQL_DATABASE=rets', '-e', 'MYSQL_ROOT_PASSWORD',
  '--mount', 'type=volume,source=idx-week11-mysql-data,target=/var/lib/mysql',
  '--mount', "type=bind,source=$propertySql,target=/docker-entrypoint-initdb.d/01-rets_property.sql,readonly",
  '--mount', "type=bind,source=$openHouseSql,target=/docker-entrypoint-initdb.d/02-rets_openhouse.sql,readonly",
  'mysql:8'
)
docker @mysqlArgs
Remove-Item Env:MYSQL_ROOT_PASSWORD
docker logs --follow idx-week11-mysql
```

The first import can take several minutes. Wait for the initialization to finish and the final MySQL log entry to report connections on port `3306`. Press Ctrl+C to leave the log view, then enter the chosen password when prompted.

```powershell
docker exec -it idx-week11-mysql mysql -uroot -p rets -e "SELECT COUNT(*) FROM rets_property; SELECT COUNT(*) FROM rets_openhouse;"
```

Both counts should be greater than zero. To reuse the database on another day, run `docker start idx-week11-mysql`. The init scripts run when the data volume is first created.

### 3. Start the API

Open a terminal in the repository root.

```powershell
Set-Location backend
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

In the backend `.env`, set `DB_PORT=3307` and `DB_PASSWORD` to the password chosen in step 2. Keep `DB_HOST=127.0.0.1`, `DB_USER=root`, `DB_NAME=rets`, and `PORT=5000`. Then run `npm.cmd run dev`. Open `http://localhost:5000/api/health` and check for `"database": "connected"`.

### 4. Start the frontend

Open another terminal in the repository root.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd start
```

Open `http://localhost:3000`. The dev server forwards `/api` requests to port `5000`. For the optional map preview, copy the frontend `.env.example` to `.env`, set `REACT_APP_GOOGLE_MAPS_API_KEY` to a restricted Maps Embed API key, and restart the frontend.

## Architecture and Database

- `frontend/src/pages/` assembles the listings and detail screens. `components/` contains reusable UI, `hooks/` manages listing requests, `utils/` handles URL state and photo parsing, and `api/` calls the backend.
- `backend/src/routes/` handles HTTP requests. `services/` validates filters and listing IDs, builds parameterized queries, and uses the MySQL pool from `backend/src/db.js`.
- `rets_property` stores listings. Key fields include `id`, `L_ListingID`, `L_Address`, `L_City`, `L_Zip`, `L_SystemPrice`, `L_Keyword2` (beds), `LM_Dec_3` (baths), `LM_Int2_3` (square feet), and `L_Photos`.
- `rets_openhouse` stores events with `id`, `L_ListingID`, `OpenHouseDate`, `OH_StartTime`, `OH_EndTime`, and `all_data`. The app matches the same `L_ListingID` across both tables. A listing can have zero or more events.

## API Reference

Base URL is `http://localhost:5000`. Property and event objects are shortened in the examples.

### Health

```http
GET /api/health
```

```json
{"status":"ok","database":"connected"}
```

Returns `200` when MySQL is reachable and `500` with `{"status":"error","database":"disconnected"}` otherwise.

### Search properties

```http
GET /api/properties?city=Irvine&beds=3&limit=20&offset=0&sortBy=L_SystemPrice&sortOrder=asc
```

```json
{
  "total": 1,
  "limit": 20,
  "offset": 0,
  "results": [
    {"id": 7, "L_ListingID": "123456", "L_Address": "123 Example Lane", "L_SystemPrice": "850000.00"}
  ]
}
```

Supported filters are `city`, `zipcode`, `minPrice`, `maxPrice`, `beds`, and `baths`. Bed and bath counts match exactly. `limit` defaults to 20 and accepts 1 through 100. `offset` defaults to 0 and must be a non-negative integer. Sort fields are `L_SystemPrice`, `ListingContractDate`, `LM_Int2_3`, and `L_Keyword2`. A selected field defaults to `asc` and also accepts `desc`. Without a selected field, listings use ascending `id` order. An invalid query returns `400` with an `error` message.

### Property details

```http
GET /api/properties/123456
```

```json
{"id":7,"L_ListingID":"123456","L_Address":"123 Example Lane","L_City":"Irvine","L_State":"CA","L_SystemPrice":"850000.00"}
```

Returns `200` for an existing listing, `400` for a non-numeric listing ID, or `404` for an unknown listing. The URL uses `L_ListingID`.

### Open houses

```http
GET /api/properties/123456/openhouses
```

```json
[
  {"id":12,"L_ListingID":"123456","OpenHouseDate":"2026-12-12T00:00:00.000Z","OH_StartTime":"13:00:00","OH_EndTime":"16:00:00"}
]
```

Returns `200` with an empty array for an existing property with no events. An invalid listing ID returns `400`. An unknown listing returns `404`.

## Tests and Coverage

Run `npm.cmd test` and `npm.cmd run test:coverage` from `backend/`. The backend test command runs both the service unit tests and the Jest HTTP tests with a mocked database pool.

Run `npm.cmd test -- --watchAll=false --runInBand` and `npm.cmd run test:coverage` from `frontend/`. Coverage commands enforce at least 70% for both lines and statements in the property routes and the three target frontend components.

## Known Issues and Future Improvements

- Legacy photo data can be incomplete, so some listings show a photo placeholder.
- Some imported open-house rows reference listings missing from the property dump. The open-house endpoint returns 404 when the parent listing is absent.
- The Google Maps preview needs a configured key and valid coordinates.
- Future work could add CI coverage checks and a browser test that runs against a disposable database.

The sections below record work completed in each week.

## Week 1: Environment Setup & Database Import

Week 1 focused on setting up the local MySQL database environment. The goal was to run MySQL 8 in Docker, import the required SQL files, and verify that the database tables were ready for backend development.

### Goal

By the end of Week 1:

- MySQL 8 should run in Docker.
- The Docker container should be named `idx-mysql-local`.
- MySQL should be available on local port `3306`.
- The database should be named `rets`.
- The `rets_property` and `rets_openhouse` tables should exist and contain data.

### Completed Work

The following Week 1 tasks have been completed:

- Installed and started Docker Desktop.
- Created a MySQL 8 Docker container named `idx-mysql-local`.
- Created the local database `rets`.
- Imported `source/rets_property.sql`.
- Imported `source/rets_openhouse.sql`.
- Verified that both required tables exist.
- Verified that both tables contain data.

Verified row counts:

```text
rets_property: 55212 rows
rets_openhouse: 13433 rows
```

### Start The Database

```powershell
cd D:\idx_exchange\sde_project
docker start idx-mysql-local
docker ps
```

### Connect To MySQL

```powershell
docker exec -it idx-mysql-local mysql -uroot -p rets
```

Local development password:

```text
your_local_password
```

### Verify The Database

```sql
SHOW TABLES;
SELECT COUNT(*) FROM rets_property;
SELECT COUNT(*) FROM rets_openhouse;
```

Expected tables:

```text
rets_property
rets_openhouse
```

### Important Table Notes

`rets_property` stores property listing data. `rets_openhouse` stores open house event data. The two tables can be connected through `L_ListingID`.

Important `rets_property` columns:

```text
L_ListingID: property listing ID
L_Address: property address
L_City: city
L_State: state
L_Zip: ZIP code
L_SystemPrice: listing price
L_Keyword2: number of bedrooms
LM_Dec_3: number of bathrooms
LM_Int2_3: living area / square footage
```

This database uses RETS-style column names:

```text
price -> L_SystemPrice
beds -> L_Keyword2
baths -> LM_Dec_3
sqft -> LM_Int2_3
```

### Notes

- The original SQL files are stored in the `source/` directory.
- The MySQL Docker container is named `idx-mysql-local`.
- The database name is `rets`.
- Docker is used to keep the local database environment consistent.
- If port `3306` is already in use, the local Windows service `MySQL80` may need to be stopped first.



## Week 2: Backend Foundation & REST API Basics

Week 2 focuses on creating a basic Node.js/Express backend server and connecting it to the local MySQL database from Week 1.

### Goal

By the end of Week 2:

- The backend server should run on port `5000`.
- The backend should connect to the MySQL database `rets`.
- A `GET /api/health` endpoint should check database connectivity.
- The server should handle database errors without crashing.

### Completed Work

The following Week 2 tasks have been completed:

- Created a new `backend/` folder.
- Initialized a Node.js project.
- Installed `express`, `mysql2`, `dotenv`, and `cors`.
- Installed `nodemon` as a development dependency.
- Added `npm run dev` and `npm start` scripts.
- Created a MySQL connection pool.
- Created the `GET /api/health` endpoint.
- Added `.env.example` for environment variable reference.
- Added `.gitignore` rules for `.env`, `node_modules/`, and large SQL files.
- Tested both connected and disconnected database states.
- Pushed the Week 2 backend code to GitHub.

### Backend Files

Important backend files:

```text
backend/package.json
backend/.env.example
backend/src/db.js
backend/src/server.js
```

### Environment Variables

Example backend configuration:

```
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_local_password
DB_NAME=rets
DB_CONNECTION_LIMIT=10
```

The real .env file is kept locally and is not committed to GitHub.

### Run The Backend

Go to the backend folder:

```npm install```

Start the development server:

```npm run dev```

Expected output:

```Server running on port 5000```

### Health Check API

Endpoint:

```GET /api/health```

When MySQL is connected:

```
{
  "status": "ok",
  "database": "connected"
}
```

When MySQL is unreachable:

```
{
  "status": "error",
  "database": "disconnected"
}
```

In the disconnected case, the API returns HTTP 500, but the server does not crash.

### Week 2 Demo Checklist

For the Week 2 demo, show:
1. The ```backend/``` folder.
2. ```package.json``` dependencies and scripts.
3. ```backend/src/db.js``` connection pool.
4. ```backend/src/server.js``` health check route.
5. The server running with ```npm run dev```.
6. ```/api/health``` returning the correct response.

### Notes

- The backend uses port ```5000```.
- The database name is ```rets```.
- ```.env``` and ```node_modules/``` are not committed.
- Large SQL files are not uploaded to GitHub.



## Week 3: Property Search Endpoint with Filters & Indexing

Week 3 adds the main property search API: a paginated and filterable `GET /api/properties` endpoint backed by parameterized SQL and database indexes.

### Goal

- Add `GET /api/properties`.
- Support pagination with `limit` and `offset`.
- Support filters for city, ZIP code, price, bedrooms, and bathrooms.
- Validate bad query parameters with HTTP 400.
- Use parameterized SQL for all user input.
- Add indexes and verify them with `EXPLAIN`.

### Completed Work

- Added `backend/src/app.js` to mount `/api/health` and `/api/properties`.
- Kept `backend/src/server.js` focused on starting the server.
- Added `backend/src/routes/properties.js` for the properties route.
- Added `backend/src/services/propertySearch.js` for validation and query building.
- Added unit tests for pagination, invalid inputs, and combined filters.
- Added SQL scripts for Week 3 indexes and `EXPLAIN` checks.

### Backend Files

```text
backend/src/app.js
backend/src/server.js
backend/src/routes/properties.js
backend/src/services/propertySearch.js
backend/test/propertySearch.test.js
backend/sql/week3_property_indexes.sql
backend/sql/week3_explain.sql
```

### API

Endpoint:

```text
GET /api/properties
```

Supported query parameters:

```text
city, zipcode, minPrice, maxPrice, beds, baths, limit, offset
```

Defaults:

```text
limit=20
offset=0
```

Example request:

```text
GET /api/properties?city=Irvine&minPrice=300000&beds=3&limit=20&offset=0
```

Example response shape:

```json
{
  "total": 87,
  "limit": 20,
  "offset": 0,
  "results": []
}
```

### Validation And Field Mapping

- `limit` must be an integer from `1` to `100`.
- `offset` must be an integer greater than or equal to `0`.
- `minPrice`, `maxPrice`, and `baths` must be non-negative numbers.
- `beds` must be a non-negative integer.
- Empty, repeated, or unsupported query parameters return HTTP 400.

```text
city -> L_City
zipcode -> L_Zip
minPrice -> L_SystemPrice
maxPrice -> L_SystemPrice
beds -> L_Keyword2
baths -> LM_Dec_3
sqft -> LM_Int2_3
```

The city filter uses `LOWER(TRIM(L_City)) = LOWER(TRIM(?))` to handle inconsistent casing and extra spaces.

### SQL Safety

The endpoint builds SQL from known column names and passes all user values through `?` placeholders. User input is treated as data, not executable SQL.

### Indexes And EXPLAIN

Week 3 adds indexes for `L_SystemPrice`, `L_Keyword2`, `LM_Dec_3`, and `(L_City, L_SystemPrice, L_Keyword2)`.

Run indexes:

```powershell
cd D:\idx_exchange\sde_project
Get-Content backend/sql/week3_property_indexes.sql | docker exec -i idx-mysql-local mysql -uroot -pyour_local_password rets
```

Run `EXPLAIN` checks:

```powershell
cd D:\idx_exchange\sde_project
Get-Content backend/sql/week3_explain.sql | docker exec -i idx-mysql-local mysql -uroot -pyour_local_password rets
```

Check the `key`, `rows`, and `Extra` columns. For indexed queries, `key` should not be `NULL`.

### Run And Test

```powershell
cd D:\idx_exchange\sde_project\backend
npm install
npm run dev
```

```text
GET http://localhost:5000/api/properties
GET http://localhost:5000/api/properties?limit=10&offset=20
GET http://localhost:5000/api/properties?city=Irvine
GET http://localhost:5000/api/properties?city=Irvine&minPrice=300000&beds=3
GET http://localhost:5000/api/properties?limit=-20
```

Run unit tests:

```powershell
npm test
```

### Week 3 Demo Checklist

1. `backend/src/app.js` mounting both `/api/health` and `/api/properties`.
2. `backend/src/services/propertySearch.js` building parameterized dynamic queries.
3. Invalid inputs returning HTTP 400.
4. `npm test` passing.
5. `/api/properties` returning 20 properties by default.
6. `/api/properties?limit=10&offset=20` returning properties 21-30.
7. `/api/properties?city=Irvine` returning only Irvine properties.
8. `/api/properties?city=Irvine&minPrice=300000&beds=3` combining filters correctly.
9. `EXPLAIN` showing an index in the `key` column for indexed searches.

### Notes

- Week 3 is backend-only.
- MySQL or Docker Desktop must be running before API and `EXPLAIN` checks.
- If database login fails, confirm `backend/.env` matches local MySQL credentials.
- `beds` and `baths` use exact matching.

## Week 4: Property Detail & Open House Endpoints

Week 4 adds backend support for property detail pages and open house schedules. The goal is to let the frontend request one property by listing ID, then request the open house events connected to that same property.

### Goal

- Add `GET /api/properties/:id`.
- Add `GET /api/properties/:id/openhouses`.
- Validate listing IDs before querying the database.
- Return helpful `400`, `404`, and `500` responses.
- Add request logging for method, URL, timestamp, status code, and response time.
- Keep route order correct so the open houses endpoint is matched before the dynamic `/:id` endpoint.

### Completed Work

- Added property detail lookup by `L_ListingID`.
- Added open house lookup by `L_ListingID`.
- Added validation for invalid listing IDs.
- Added `404` handling when a property does not exist.
- Added request logging middleware.
- Added unit tests for validation, SQL query building, property lookup, open house lookup, and logging.
- Verified the local MySQL Docker container is running.
- Verified the API works against the local `rets` database.

### Backend Files

```text
backend/src/app.js
backend/src/routes/properties.js
backend/src/middleware/requestLogger.js
backend/src/services/propertyDetails.js
backend/test/propertyDetails.test.js
backend/test/requestLogger.test.js
```

### API

Property detail endpoint:
```GET /api/properties/:id```

Example:
```GET http://localhost:5000/api/properties/1178585070```

This returns one full property object from rets_property.

Open houses endpoint:
```GET /api/properties/:id/openhouses```

Example:
```GET http://localhost:5000/api/properties/1178585070/openhouses```

This returns an array of open house events from ```rets_openhouse```. An empty array is valid if the property exists but has no open house events.

### Validation And Error Handling

- ```:id``` must be a numeric listing ID.
- Invalid IDs return HTTP 400.
- Unknown property IDs return HTTP 404.
- Database or server errors return HTTP 500.
- Open house events are ordered by ```OpenHouseDate```, ```OH_StartTime```, and ```id```.

Example invalid ID response:
```
{
  "error": "\"id\" must be a numeric listing ID."
}
```

Example missing property response:
```
{
  "error": "Property not found for listing ID 999999999999999."
}
```

### Route Order Note

The ```/api/properties/:id/openhouses``` route must be registered before ```/api/properties/:id```.
Express checks routes in the order they are defined. If ```/:id``` is registered first, Express may treat ```/1178585070/openhouses``` incorrectly as part of the dynamic ID route.

### Request Logging

Every request prints one log line in the terminal with:
```timestamp, method, URL, status code, response time```

Example:
```[2026-10-13T02:48:11.488Z] GET /api/properties/1178585070/openhouses 200 5.0ms```

### Run And Test

Start the database:
```docker start idx-mysql-local```
Start the backend:
```cd D:\idx_exchange\sde_project\backend
npm run dev
```
Manual test URLs:
```GET http://localhost:5000/api/health
GET http://localhost:5000/api/properties/1178585070
GET http://localhost:5000/api/properties/1178585070/openhouses
GET http://localhost:5000/api/properties/not-a-number
GET http://localhost:5000/api/properties/999999999999999
```
Run unit tests:
```npm test```
Current test result:
```14 tests passing```

### Week 4 Demo Checklist

1. Show ```GET /api/properties/:id``` returning one full property.
2. Show ```GET /api/properties/:id/openhouses``` returning open house events.
3. Show invalid ID returning HTTP 400.
4. Show unknown ID returning HTTP 404.
5. Show request logs in the terminal.
6. Show that open house events are ordered by date and start time.
7. Explain why ```/openhouses``` must be registered before ```/:id```.
8. Run ``npm test``` and show all tests passing.

### Notes

- Week 4 is backend-only.
- Property lookup uses ```L_ListingID```, not the database auto-increment ```id```.
- The ```rets_property``` and ```rets_openhouse``` tables connect through ```L_ListingID```.
- The ```all_data``` column in ```rets_openhouse``` is returned as-is and is not parsed in the backend.
- MySQL or Docker Desktop must be running before API testing.

## Week 5: React Setup & Listings Page

Week 5 adds a React frontend that fetches property listings from the Express API and displays them in a responsive grid. The frontend uses Create React App and connects to the existing backend through a development proxy.

### Goal

- Create a React app in the `frontend/` folder.
- Run the frontend on port `3000`.
- Proxy `/api/*` requests to the Express server on port `5000`.
- Display property photos, prices, addresses, city/state, beds, baths, and square footage.
- Handle loading states, API errors, and missing photos.
- Display the number of properties shown and the total count.

### Completed Work

- Created the frontend using React and Create React App.
- Added a reusable API client for property list and detail requests.
- Added `ListingsPage` and `PropertyCard` components.
- Added a responsive grid with card hover effects.
- Added loading, error, retry, and empty-result states.
- Added defensive photo parsing and image loading fallbacks.
- Added Jest and React Testing Library tests.
- Verified the frontend against the local `rets` database.
- Pushed the Week 5 code to GitHub.

### Frontend Files

```text
frontend/package.json
frontend/package-lock.json
frontend/public/index.html
frontend/src/index.js
frontend/src/App.js
frontend/src/styles.css
frontend/src/setupTests.js
frontend/src/api/client.js
frontend/src/api/client.test.js
frontend/src/components/PropertyCard.jsx
frontend/src/components/PropertyCard.test.jsx
frontend/src/pages/ListingsPage.jsx
frontend/src/pages/ListingsPage.test.jsx
frontend/src/utils/propertyPhotos.js
frontend/src/utils/propertyPhotos.test.js
```

### API Client

The API client exports:

```javascript
fetchProperties(params)
fetchPropertyDetail(id)
```

The listings page requests:

```text
GET /api/properties?limit=20&offset=0
```

It uses the existing response shape:

```json
{
  "total": 55212,
  "limit": 20,
  "offset": 0,
  "results": []
}
```

The page uses `results.length` and `total` to display the property count:

```text
Showing 20 of 55,212 properties
```

HTTP errors include the response status and backend error message when available. Network failures display a connection error, and the page provides a `Try again` button.

### Photo Handling

`L_Photos` is stored as a JSON string. The frontend parses it inside `try/catch` and displays the first photo URL.

The parser handles:

- Missing and null values.
- Empty strings.
- Malformed JSON.
- Non-array JSON values and empty arrays.
- Invalid first photo values or URLs.

A placeholder appears when no usable photo is available or when the remote image fails to load.

The local database audit found `211` properties with an empty-string `L_Photos` value. These properties display the placeholder without crashing the page.

Missing property statistics display a dash. Missing or zero listing prices display `Price unavailable`, while zero bedrooms remain visible as `0`.

### Run And Test

If the Windows `MySQL80` service is using port `3306`, stop it from an administrator PowerShell window before starting the Docker database:

```powershell
Stop-Service MySQL80
```

Start the database:

```powershell
docker start idx-mysql-local
```

Start the backend:

```powershell
cd D:\idx_exchange\sde_project\backend
npm install
npm run dev
```

In another terminal, start the frontend:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm install
npm start
```

Open:

```text
http://localhost:3000
```

Run backend tests:

```powershell
cd D:\idx_exchange\sde_project\backend
npm test
```

Run frontend tests and create a production build:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm test -- --watchAll=false --runInBand
npm run build
```

Verified results:

```text
Backend: 14 tests passing
Frontend: 40 tests passing across 4 test suites
Production build: compiled successfully
```

### Week 5 Demo Checklist

1. Show the frontend running on port `3000`.
2. Show property cards with real database photos, prices, addresses, and statistics.
3. Show the property count above the grid.
4. Show a placeholder for a property with no photos.
5. Demonstrate the card hover effect and responsive layout.
6. Stop the backend and reload the page to show the error state.
7. Restart the backend and click `Try again` to restore the listings.
8. Run the tests and production build.

### Notes

- React requests data through Express and never connects directly to MySQL.
- The development proxy is configured at the top level of `frontend/package.json`.
- The proxy setting only applies during local development.
- Existing backend endpoints and database tables were reused.
- `.env`, `node_modules/`, frontend build output, and coverage output are excluded from Git.
- Search controls, pagination controls, and the property detail page are reserved for later weeks.

## Week 6: Filters UI + Introduction to Testing

Week 6 adds a filter form to the property listings page and expands the frontend unit tests. The work reuses the existing property search API and supports combined filters, clearing searches, and safe handling of overlapping requests.

### Goal

- Add a `PropertyFilters` component with six controlled inputs.
- Search by city, ZIP code, price range, bedrooms, and bathrooms.
- Combine multiple filters in one request.
- Clear the form and reload the unfiltered listings.
- Omit empty filter values from API requests.
- Prevent outdated requests from replacing the latest results.
- Write unit tests for the API client and filter component.

### Completed Work

- Added all six filter inputs using one React state object.
- Integrated Search and Clear Filters with `ListingsPage`.
- Added responsive form styles for desktop, tablet, and mobile layouts.
- Added price range validation and preserved leading zeros in ZIP codes.
- Trimmed text values and removed empty query parameters.
- Preserved valid zero values in API requests.
- Improved the empty-result message with guidance to adjust or clear filters.
- Added request cancellation and sequence IDs to prevent stale updates.
- Kept retries tied to the last submitted filters, including after draft edits.
- Expanded API client tests and added filter component tests.
- Added regression tests for overlapping searches, clearing, and React StrictMode.
- Verified the API against the existing property database through the frontend proxy.

### Frontend Files

New files:

```text
frontend/src/components/PropertyFilters.jsx
frontend/src/components/PropertyFilters.test.jsx
```

Updated files:

```text
frontend/src/pages/ListingsPage.jsx
frontend/src/pages/ListingsPage.test.jsx
frontend/src/api/client.js
frontend/src/api/client.test.js
frontend/src/styles.css
README.md
```

### Filter Form

| Input | API Parameter | Behavior |
| --- | --- | --- |
| City | `city` | Case-insensitive city matching |
| ZIP Code | `zipcode` | Text input that preserves leading zeros |
| Min Price | `minPrice` | Inclusive, non-negative minimum price |
| Max Price | `maxPrice` | Inclusive, non-negative maximum price |
| Beds | `beds` | Exact matching; Any or 0 through 10 |
| Baths | `baths` | Exact matching; Any or 0 through 10 in increments of 0.5 |

All six values are stored in one React state object. Typing updates the draft form; clicking Search submits a snapshot and loads matching properties.

The form rejects a minimum price greater than the maximum price. Clear Filters resets all six inputs, clears validation messages, and reloads the first page without search filters.

Search and Clear Filters remain available while requests are loading. Try again repeats the last submitted search, even if the user has since edited the draft form.

### API Requests

The existing endpoint is reused:

```text
GET /api/properties
```

Supported filter parameters:

```text
city, zipcode, minPrice, maxPrice, beds, baths
```

Example request combining all six filters:

```text
GET /api/properties?city=Beverly+Hills&zipcode=90210&minPrice=3950000&maxPrice=3950000&beds=4&baths=5&limit=20&offset=0
```

Clearing filters requests:

```text
GET /api/properties?limit=20&offset=0
```

Empty strings, whitespace-only strings, `null`, and `undefined` values are omitted. Valid numeric and string zero values remain in the request.

The response shape remains unchanged:

```json
{
  "total": 0,
  "limit": 20,
  "offset": 0,
  "results": []
}
```

The example shows an empty search result. Matching searches return property objects inside `results` and the corresponding total count.

### Debug Challenge: Outdated Search Results

Requests can finish in a different order from the order in which they were started. Without protection, an older search or clear request could replace newer results, display an outdated error, or finish the loading state too early. Reading state immediately after `setState` can also use the previous filter values.

The fix:

- Pass an explicit filter snapshot to each request.
- Invalidate the previous request synchronously using a sequence ID.
- Cancel the previous request with `AbortController`.
- Allow only the latest request to update results, count, errors, and loading.
- Invalidate and cancel active requests when the page unmounts.
- Request empty filters directly when Clear Filters is clicked.

Regression tests control request completion order and verify stale success and error responses both before and after the latest search finishes. The mock requests intentionally ignore cancellation so the sequence guard is tested independently.

### Unit Testing And Mocking

A unit test checks a small piece of behavior in isolation, such as query parameter handling or form submission.

Mocking replaces a dependency with a controlled test version. API client tests use `jest.fn()` to mock `global.fetch`.

Mocking `fetch()` lets tests:

- Run without starting Express or MySQL.
- Inspect the request URL and abort signal.
- Return predictable property data.
- Simulate HTTP errors, network failures, and cancellation.

Component tests use Jest and React Testing Library to check rendered controls and user interactions. Listings page tests mock the API client and use deferred promises to reproduce request races reliably.

### Run And Test

Start Docker Desktop, then start the database:

```powershell
docker start idx-mysql-local
```

If Windows `MySQL80` occupies port `3306`, stop it from an administrator PowerShell window before starting the Docker database:

```powershell
Stop-Service MySQL80
```

Start the backend:

```powershell
cd D:\idx_exchange\sde_project\backend
npm run dev
```

In another terminal, start the frontend:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm start
```

Open:

```text
http://localhost:3000
```

Run backend tests:

```powershell
cd D:\idx_exchange\sde_project\backend
npm test
```

Run frontend tests and create a production build:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm test -- --watchAll=false --runInBand
npm run build
```

Verified results:

```text
Backend: 14 tests passing
Frontend: 60 tests passing across 5 test suites
API client: 16 tests passing
PropertyFilters: 7 tests passing
ListingsPage: 13 tests passing
Production build: compiled successfully
Real database: 64 filter presence/absence combinations matched independent SQL checks
Additional API checks: empty results, zero values, and invalid price ranges passed
Browser checks: search, clear, validation, empty results, error recovery, and rapid search sequences passed
Responsive checks: 390px, 800px, and 1280px layouts passed without horizontal overflow
```

Database verification used an isolated copy of the existing 55,212-row database on port `3307` because the Windows MySQL service occupied port `3306`. The backend used a process-only `DB_PORT` override; the original database, `.env`, and default configuration were preserved. Temporary verification services and the copied database were removed after testing.

### Week 6 Demo Checklist

1. Show all six filter inputs.
2. Search by city and ZIP code.
3. Search using price, beds, and baths.
4. Combine multiple filters in one request.
5. Confirm empty filters are absent from the request URL.
6. Clear the form and restore the unfiltered first page.
7. Show the helpful message when no properties match.
8. Quickly search, clear, and search again without stale results.
9. Run all tests and the production build.
10. Explain unit tests, mocking, and why `fetch()` is mocked.

### Week 6 Checkpoint

- [x] Filter combinations return matching results.
- [x] Clear Filters works correctly in repeated search sequences.
- [x] Empty filter values are not sent to the API.
- [x] API client tests cover success and error paths.
- [x] The filter component has at least three unit tests.
- [x] All tests pass.
- [x] The production build succeeds.
- [x] Local files and GitHub are synchronized.

### Notes

- Search uses the existing backend endpoint and database tables.
- Beds and baths use exact matching.
- Requests continue to use `limit=20` and `offset=0`.
- Pagination controls and property detail pages remain future work.
- Unit tests use mocks and do not require a running database.
- Manual API verification requires Docker, MySQL, and Express.

## Week 7: Pagination UI & Component Testing

Week 7 adds reusable pagination controls to the property listings page and expands component tests. Pagination reuses the existing property search API and preserves submitted filters between pages.

### Goal

- Maintain `currentPage` and `itemsPerPage` in `ListingsPage`.
- Display Previous, Next, numbered pages, and ellipses.
- Preserve submitted filters when changing pages.
- Reset to page 1 when searching or clearing filters.
- Scroll to the top when the page changes.
- Display the current result range and total count.
- Test pagination boundaries and filter interactions.

### Completed Work

- Added a reusable `Pagination` component.
- Fixed the page size at 20 properties.
- Connected page changes to the existing `limit` and `offset` parameters.
- Added current-page highlighting and accessible button labels.
- Disabled Previous on the first page and Next on the last page.
- Hid pagination for empty results, single-page results, loading, and errors.
- Added ellipses for large page counts.
- Prevented duplicate first and last page numbers.
- Updated the results summary to show the displayed range.
- Preserved submitted filters independently of draft form edits.
- Kept retries tied to the failed request's filters and page.
- Preserved request cancellation and protection against stale responses.
- Added responsive pagination styles and regression tests.

### Frontend Files

New files:

```text
frontend/src/components/Pagination.jsx
frontend/src/components/Pagination.test.jsx
```

Updated files:

```text
frontend/src/pages/ListingsPage.jsx
frontend/src/pages/ListingsPage.test.jsx
frontend/src/styles.css
```

### Pagination Component

Component interface:

```jsx
<Pagination
  currentPage={currentPage}
  totalPages={totalPages}
  onPageChange={handlePageChange}
/>
```

Pagination appears below the property grid.

- Previous is disabled on page 1.
- Next is disabled on the last page.
- Clicking a numbered button requests that page.
- Clicking the current page does not repeat the request.
- The selected page uses `aria-current="page"`.
- Ellipses are non-interactive.
- Pagination is hidden when there is no more than one page.

For up to seven pages, all page numbers are displayed. Larger ranges use a window around the current page.

Examples with 24 total pages:

```text
Near the start:  1 2 3 4 5 … 24
In the middle:  1 … 4 5 6 … 24
Near the end:   1 … 20 21 22 23 24
```

The first and last page numbers each appear exactly once.

### API Requests And Results Summary

The existing endpoint is reused:

```text
GET /api/properties
```

Pagination calculations:

```javascript
limit = itemsPerPage;
offset = (currentPage - 1) * itemsPerPage;
totalPages = Math.ceil(total / itemsPerPage);
```

Examples:

```text
Page 1: GET /api/properties?limit=20&offset=0
Page 2: GET /api/properties?limit=20&offset=20
Page 3: GET /api/properties?limit=20&offset=40
```

Filtered page 2:

```text
GET /api/properties?city=Irvine&limit=20&offset=20
```

The response shape remains unchanged:

```json
{
  "total": 487,
  "limit": 20,
  "offset": 20,
  "results": []
}
```

The results summary uses the requested offset and actual number of returned properties:

```text
First page:   Showing 1–20 of 487 properties
Second page:  Showing 21–40 of 487 properties
Last page:    Showing 481–487 of 487 properties
Empty result: Showing 0–0 of 0 properties
```

The summary is hidden during loading and errors.

### Filters, Scrolling, And Retry Behavior

Typing changes the draft filter form. Clicking Search submits the filters and requests page 1.

Changing pages uses the last submitted filters, even if the user has edited the draft form. Clear Filters resets the form and requests the unfiltered first page.

Actual page changes call:

```javascript
window.scrollTo(0, 0);
```

The initial load and repeated clicks on the current page do not trigger scrolling.

Try again repeats the failed request's page and submitted filters. New requests cancel previous requests, and sequence IDs prevent stale results, errors, or loading updates from replacing the latest search.

### Debug Challenge: Duplicate Page Numbers

A naive page-number implementation can append a boundary page that is already present in the visible range, producing duplicate first or last page numbers.

The implementation handles three separate large-range cases:

- Near the start: the first five pages and the last page.
- In the middle: the first page, the current page and its neighbors, and the last page.
- Near the end: the first page and the last five pages.

Regression tests cover ranges of 8, 24, and 2,761 pages. They verify that:

- Page 1 appears exactly once.
- The last page appears exactly once.
- The current page is present.
- Numbers remain strictly increasing.
- No page number is outside the valid range.

### Component Testing

Tests use Jest and React Testing Library.

`Pagination` tests use `fireEvent.click()` to verify numbered buttons, Previous, Next, disabled boundaries, current-page behavior, and ellipsis rendering.

`ListingsPage` tests mock the API client and verify request parameters, result ranges, scrolling, filter resets, retry behavior, and stale-response protection.

The listings tests mock `PropertyCard` to focus on page behavior. The existing dedicated `PropertyCard` tests remain in the full test suite.

### Run And Test

Start the backend with a reachable database and valid credentials:

```powershell
cd D:\idx_exchange\sde_project\backend
npm.cmd run dev
```

In another terminal, start the frontend:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm.cmd start
```

Open:

```text
http://localhost:3000
```

Run backend tests:

```powershell
cd D:\idx_exchange\sde_project\backend
npm.cmd test
```

Run frontend tests and create a production build:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm.cmd test -- --watchAll=false --runInBand
npm.cmd run build
```

Verified results:

```text
Backend: 14 tests passing
Frontend: 86 tests passing across 6 test suites
Pagination: 14 tests passing
ListingsPage: 25 tests passing
Production build: compiled successfully
Browser checks: pagination, filters, empty results, single-page results, scrolling, and same-page retry passed
Responsive checks: 390px, 800px, and 1280px layouts passed without horizontal overflow
```

Browser verification used a temporary local server with deterministic API fixtures. The fixtures included 55,212 results, filtered results, a partial final page, empty results, and a temporary page failure.

Live database integration was not rerun because the configured credentials were rejected by the running MySQL instance. No database or environment configuration was changed. The temporary verification server was stopped after testing.

### Week 7 Demo Checklist

1. Show pagination below the property grid.
2. Show Previous disabled on page 1.
3. Navigate using Next, Previous, and numbered buttons.
4. Show ellipses on a large page range.
5. Visit the last page and show Next disabled.
6. Confirm boundary page numbers do not repeat.
7. Show the correct results range on a partial last page.
8. Apply filters, change pages, and confirm the filters remain active.
9. Search or clear filters from a later page and return to page 1.
10. Show pagination hidden for single-page and empty results.
11. Demonstrate scrolling to the top after changing pages.
12. Run all tests and the production build.

### Week 7 Checkpoint

- [x] All pagination edge cases work correctly.
- [x] Tests cover first, last, and middle pages.
- [x] Tests cover page-number clicks and ellipsis rendering.
- [x] First and last page numbers do not repeat.
- [x] Filters and pagination interact correctly.
- [x] Results summaries show the correct range.
- [x] Failed-page retries preserve the page and submitted filters.
- [x] All automated tests pass.
- [x] The production build succeeds.
- [x] Week 7 code is synchronized with GitHub main.

## Week 8: Property Detail Page End-to-End

Week 8 connects the listings page to a complete property detail page with routing, photo browsing, location information, and open house schedules.

### Goal

- Navigate from property cards to `/property/:id`.
- Return to the listings page with submitted filters and the page number preserved.
- Display property information, photos, a map, and open houses.
- Support photo carousels, thumbnails, and a full-screen lightbox.
- Handle missing data, invalid IDs, failed requests, and unavailable photos.

### Completed Work

- Installed React Router and configured the listings and property detail routes.
- Made property cards clickable using `L_ListingID`.
- Saved submitted filters and page numbers in the listings URL.
- Preserved existing filtering, pagination, retry, and request cancellation behavior.
- Added property details including price, address, beds, baths, square footage, year built, description, property type, status, lot size, garage spaces, and MLS number.
- Added a card photo carousel with Previous, Next, and an X / Y counter.
- Prevented carousel arrow clicks from navigating to the detail page.
- Added a detail photo gallery with a horizontally scrolling thumbnail strip.
- Added a full-screen lightbox with keyboard navigation, Escape, backdrop closing, and focus restoration.
- Added shared parsing for the full `L_Photos` JSON array.
- Added Google Maps Embed API support and a Get Directions link.
- Added open house dates, formatted times, and remarks parsed from `all_data`.
- Added independent retries for property details and open houses.
- Added loading, empty, error, and missing-data states.
- Added automated tests and responsive styles.

### Frontend Files

New files:

```text
D:/idx_exchange/sde_project/frontend/.env.example
D:/idx_exchange/sde_project/frontend/src/App.test.js
D:/idx_exchange/sde_project/frontend/src/pages/PropertyDetailPage.jsx
D:/idx_exchange/sde_project/frontend/src/pages/PropertyDetailPage.test.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyImageCarousel.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyImageCarousel.test.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyImageGallery.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyImageGallery.test.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyMap.jsx
D:/idx_exchange/sde_project/frontend/src/components/PropertyMap.test.jsx
D:/idx_exchange/sde_project/frontend/src/components/OpenHouses.jsx
D:/idx_exchange/sde_project/frontend/src/components/OpenHouses.test.jsx
```

Existing application entry points, listings, cards, filters, API client, photo utilities, styles, dependencies, and related tests were updated.

### Routes And API Requests

Frontend routes:

```text
/                         Property listings
/?city=Irvine&page=2       Filtered listings on page 2
/property/:id             Property detail page
```

The existing backend endpoints are reused:

```text
GET /api/properties
GET /api/properties/:id
GET /api/properties/:id/openhouses
```

The API client now provides:

```javascript
fetchProperties(params, options)
fetchPropertyDetail(id, options)
fetchPropertyOpenHouses(id, options)
```

Returning from a property restores the submitted filters and page number. Unsaved draft filter edits are not restored after leaving the listings page.

Direct visits to a property detail page return to the default listings page.

### Photos And Debug Challenges

Both photo components use the shared full-array parser for `L_Photos`.

Malformed JSON, missing values, non-array data, and invalid photo URLs are handled safely. Failed images display a placeholder. Single-photo properties do not show navigation arrows.

The lightbox supports:

- Thumbnail selection.
- Previous and Next buttons.
- Left and right arrow keys.
- Escape to close.
- Clicking the backdrop to close.
- Focus containment and restoration.

The lightbox container uses `tabIndex={-1}` and receives focus when opened. This allows its keyboard handler to receive Escape and arrow-key events.

Open house remarks are extracted in the React component by parsing `all_data` and reading `OpenHouseRemarks`. The backend continues returning `all_data` unchanged.

### Google Maps Configuration

Copy the configuration template:

```powershell
Copy-Item "D:\idx_exchange\sde_project\frontend\.env.example" "D:\idx_exchange\sde_project\frontend\.env"
```

Set the following value in the local environment file:

```text
REACT_APP_GOOGLE_MAPS_API_KEY=your_key
```

Enable Maps Embed API in Google Cloud and restrict the key to:

```text
Website: http://localhost:3000/*
API: Maps Embed API
```

Restart the frontend after changing the environment file.

The map iframe only loads when both coordinates are valid and a key is configured. Without a key, the page displays a fallback message and keeps Get Directions available when coordinates exist.

The real environment file is ignored by Git.

### Run And Test

Start the backend with a reachable database and valid credentials:

```powershell
cd D:\idx_exchange\sde_project\backend
npm.cmd run dev
```

In another terminal, start the frontend:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm.cmd start
```

Open:

```text
http://localhost:3000
```

Run backend tests:

```powershell
cd D:\idx_exchange\sde_project\backend
npm.cmd test
```

Run frontend tests and create a production build:

```powershell
cd D:\idx_exchange\sde_project\frontend
npm.cmd test -- --watchAll=false --runInBand
npm.cmd run build
```

Verified results:

```text
Backend: 14 tests passing
Frontend: 169 tests passing across 12 test suites
Production build: compiled successfully
Responsive checks: 390px, 800px, and 1280px layouts passed without page-level horizontal overflow
Browser checks: card navigation, carousel controls, thumbnails, lightbox keyboard controls, return navigation, open house retry, empty results, invalid IDs, and 404 handling passed
Get Directions: opened Google Maps in a new tab
```

Browser verification used a temporary local server with deterministic API fixtures and test images.

Live database integration was not completed because the running MySQL instance rejected the configured credentials. Database and environment settings were preserved.

A real Google Maps Embed API key was not configured. The iframe URL and coordinate behavior were tested automatically; live embedded map rendering remains pending.

The temporary browser verification server was stopped after testing.

### Week 8 Demo Checklist

1. Apply filters and navigate to a later listings page.
2. Change a card photo without opening the property.
3. Click the card and show the correct property detail route.
4. Show property information and missing-data fallbacks.
5. Select thumbnails and open the full-screen lightbox.
6. Navigate photos using buttons and arrow keys.
7. Close the lightbox with Escape and the backdrop.
8. Show open house dates, times, and remarks.
9. Show an empty open house schedule and an independently retryable error.
10. Show Get Directions opening Google Maps in a new tab.
11. Return to the original filters and page number.
12. Show invalid and nonexistent property IDs without a crash.
13. Run all tests and the production build.
14. After configuring a valid key, verify the real embedded map.

### Week 8 Checkpoint

- [x] Listings, detail, and return navigation work.
- [x] Submitted filters and page numbers are restored.
- [x] Multi-photo and single-photo properties are supported.
- [x] Carousel arrows do not trigger detail navigation.
- [x] Thumbnails and lightbox controls work.
- [x] Escape, arrow keys, and focus restoration work.
- [x] Open house remarks are parsed in the frontend.
- [x] Missing data and request errors are handled.
- [x] All automated tests pass.
- [x] The production build succeeds.
- [x] Responsive layouts pass browser checks.
- [x] Week 8 code is synchronized with GitHub main.
- [ ] Verify live integration with valid local database credentials.
- [ ] Configure a real Maps Embed API key and verify the embedded map.

### Notes

- Property routes use `L_ListingID`, not the database auto-increment ID.
- Backend endpoints and database tables are unchanged.
- Unit tests use mocks and do not require a running database.
- Production hosting must serve the React entry page for direct property-route requests.

## Week 9: Advanced Feature — Sorting & Performance Optimization

### Goal

Fully implement Option 1: Sorting, and complete the required performance
optimization tasks.

### Completed Work

- Added price, date listed, square footage, and bedroom sorting in both directions.
- Extended the existing property search endpoint with validated sorting parameters.
- Used actual SQL column names in the whitelist and rejected invalid inputs with HTTP 400.
- Added a stable ID tie-breaker to keep equal-valued records in a consistent order.
- Added a sorting dropdown to the listings page.
- Stored sorting in the URL to preserve it across pagination, refreshes, browser history, and detail-page return navigation.
- Reset sorting and pagination when Search or Clear Filters is submitted.
- Preserved submitted filters and sorting during retries and rapid interactions.
- Prevented outdated responses from overwriting newer searches.
- Fixed a quick Search-then-Sort race by recording submitted conditions synchronously.
- Captured and documented EXPLAIN and EXPLAIN ANALYZE output.
- Added and measured two composite indexes for normalized city and ZIP filter combinations.
- Reused and verified the existing request logger with response time in milliseconds.
- Added a React Error Boundary with retry and return-to-listings recovery.
- Verified the development application without browser console warnings or errors.

### Sorting API

Endpoint: `GET /api/properties`

| Query parameter | Accepted values |
|---|---|
| `sortBy` | `L_SystemPrice`, `ListingContractDate`, `LM_Int2_3`, `L_Keyword2` |
| `sortOrder` | `asc`, `desc` |

Example:

```text
GET /api/properties?city=Irvine&sortBy=L_SystemPrice&sortOrder=asc&limit=20&offset=0
```

Without sorting parameters, the existing `id ASC` order is preserved.
With only `sortBy`, the direction defaults to `asc`. A selected sort adds
`id ASC` as the tie-breaker. SQL NULL values retain MySQL's normal ordering.

Unsupported fields, empty values, repeated sorting parameters, invalid directions,
and `sortOrder` without `sortBy` return HTTP 400. Filter values still use SQL
placeholders. Sorting identifiers are interpolated only after whitelist validation.

The response retains `total`, `limit`, `offset`, and `results`. Listing rows now
also include `ListingContractDate`.

### Performance Results

Measured against MySQL 8.4.11 with the existing 55,212-property dataset.
Each value is the median of 10 queries after one untimed warm-up.

| Filter combination | Query | Before (ms) | After (ms) |
|---|---|---:|---:|
| City + beds + price | Count | 64.128 | 4.751 |
| City + beds + price | Listings | 17921.914 | 5.926 |
| ZIP + beds + price | Count | 11.683 | 2.732 |
| ZIP + beds + price | Listings | 16.648 | 8.414 |
| All six filters | Count | 48.631 | 3.478 |
| All six filters | Listings | 72.805 | 4.857 |

The city listing query's estimated scanned rows fell from 18,712 to 123.
These local client-side query measurements include result transfer and decoding;
they are not complete HTTP timings or production performance guarantees.

Full query plans, column explanations, actual execution trees, individual samples,
index rationale, and reproduction steps are in the
[Week 9 performance report](https://github.com/yikangli-merry/IDX-Exchange-SDE/blob/main/docs/week9-performance.md).

### Database Setup for This Verification

The existing Windows MySQL service uses port 3306. Verification used
`idx-mysql-week9` on `127.0.0.1:3307`, sharing the stopped `idx-mysql-local`
container's existing data volume. Do not run both containers at the same time.

Existing passwords and environment files were preserved. In a backend terminal:

```powershell
docker start idx-mysql-week9
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '3307'
$env:DB_USER = 'root'
$env:DB_NAME = 'rets'
npm.cmd run dev
```

This uses the existing local `.env` password. In another frontend terminal,
run `npm.cmd start` and open `http://localhost:3000`.

On a different checkout, use its own configured MySQL database and port.
Do not rerun CREATE INDEX statements for index names that already exist.
The SQL script handles the imported legacy zero-date default for its DDL
connection only and restores the original session SQL mode.

### Files Added

- `frontend/src/components/SortControls.jsx`
- `frontend/src/components/ErrorBoundary.jsx`
- `frontend/src/components/ErrorBoundary.test.jsx`
- `backend/sql/week9_explain.sql`
- `backend/sql/week9_property_indexes.sql`
- `backend/scripts/benchmarkPropertySearch.js`
- `docs/week9-performance.md`

Existing backend search logic and tests, listings and navigation tests, app routing,
styles, and the root README were updated. No third-party dependencies were added.

### Validation Results

- Backend: 25 tests passing.
- Frontend: 187 tests passing across 13 suites.
- Production build: compiled successfully.
- Live integration: 19 checks passed against the real API and database.
- All four sorting fields in both directions matched independent SQL across two pages, with no repeated IDs.
- Actual HTTP 400 responses, normalized city matching, and empty results were verified.
- Browser checks covered price ordering, pagination, detail return, refresh, filter reset, and rapid Search-then-Sort.
- Responsive checks at 390px, 800px, and 1280px passed without page-level horizontal overflow.
- The development browser reported no console warnings or errors.
- Error Boundary tests covered render failures, retry, preserved page shell, and navigation recovery.

The existing CRA 5 toolchain still emits terminal-only dependency deprecation
notices under Node 24 (`fs.F_OK` and webpack-dev-server middleware options).
These were not suppressed; the application build succeeds and the browser checks
above are separate from those toolchain notices.

### Week 9 Demo Checklist

1. Apply a city filter and show price sorting in both directions.
2. Demonstrate date listed, square footage, and bedroom sorting.
3. Navigate to page two, refresh, and open a property.
4. Return to listings and show that sorting, filters, and the page are retained.
5. Submit or clear filters and show that sorting resets.
6. Request an unsupported sort field and show HTTP 400.
7. Show the Error Boundary tests and recovery interface implementation.
8. Explain the two composite indexes and the before/after execution plans.
9. Show request logs containing response time in milliseconds.
10. Run automated tests and the production build.

### Week 9 Checkpoint

- [x] Sorting is fully functional for all four supported fields.
- [x] Invalid sorting parameters return HTTP 400.
- [x] Sorting persists across page changes.
- [x] Sorting resets when filters are submitted or cleared.
- [x] EXPLAIN output and column meanings are documented.
- [x] Composite indexes are added and supported by measured results.
- [x] Request logging includes response time in milliseconds.
- [x] Error Boundary is implemented and tested.
- [x] Development browser checks show no console warnings or errors.
- [x] Updated automated tests and production build pass.

## Week 10: Git Workflow & Code Organization

### Goal

Build a Git history that shows how the project evolved and organize the frontend so each file has a clear responsibility.

### Completed Work

- Created six commits using the `type(scope): short description` format. Merged three feature branches into `develop` and published the resulting history to `main`.
- Added `.github/pull_request_template.md` for change summaries, validation steps, and a review checklist.
- Added PropTypes to the standalone `PropertyCard` component, covering the address, price, property stats, listing ID, and photos.
- Moved listing requests, cancellation, and retry logic into `usePropertyListings.js`. Moved URL handling for filters, sorting, and pagination into `listingsSearch.js`.
- Removed `console.log` calls while preserving backend request timing and benchmark output. Added a lint command and fixed test assertions flagged by ESLint.

### Frontend Structure

| Directory | Responsibility |
|---|---|
| `api/` | Send API requests and validate responses. |
| `components/` | Render reusable UI such as property cards, filters, and pagination. |
| `pages/` | Assemble the listings and property detail screens. |
| `hooks/` | Manage listing requests, loading, errors, and retries. |
| `utils/` | Handle URL query parameters and property photo parsing. |

### Validation Results

- `npm run lint` passed in the frontend with zero errors and warnings.
- All 187 frontend tests and 25 backend tests passed.
- The frontend production build compiled successfully.

## Week 11: Comprehensive Testing & Documentation

Week 11 adds HTTP tests for the property API, verifies the three key frontend components, and brings the project's setup and API documentation together in one guide.

### Goal

- Exercise the three property endpoints through Express using Jest and Supertest with a mocked MySQL pool.
- Verify the filter form, pagination controls, and property card behavior with React Testing Library.
- Reach at least 70% line and statement coverage on each of the four target files.
- Give a new developer enough information to import the company data, start the app, and try every API endpoint.

### Completed Work

- Added 30 route tests that send HTTP requests to the existing Express app and check status codes and JSON responses. The tests use a mocked connection pool so they can run without MySQL.
- Kept the 25 existing Node service and middleware tests in the backend `npm test` command alongside the new route suite.
- Added a component-level test that clicks a property card address and verifies navigation to the detail route for its listing ID.
- Reused the existing filter and pagination tests and added a per-file coverage threshold for each required component.
- Explained why query predicates and bound values stay in the same order, why bad photo data falls back to a placeholder, and how pagination handles skipped ranges.
- Added a listings screenshot and consolidated the project setup, architecture, database schema, API examples, and known issues near the top of this README.

### Backend Route Tests

| Endpoint | Scenarios verified |
|---|---|
| `GET /api/properties` | Default pagination, requested limit and offset, no matches, each of the six filters, combined filters and sorting, invalid or repeated parameters, and a database failure. |
| `GET /api/properties/:id` | Existing listing, unknown listing (404), non-numeric ID (400), and a database failure (500). |
| `GET /api/properties/:id/openhouses` | Scheduled events, an empty array for a known listing, an unknown listing (404), a non-numeric ID (400), and a database failure (500). |

Search tests check that the total-count and results queries use the same filter values in the same order. The results query adds the limit and offset after those values. Validation tests confirm that invalid input returns 400 before the pool is called.

### Frontend Component Tests

| Component | Scenarios verified |
|---|---|
| `PropertyFilters` | Renders all six filter inputs, submits the entered values, clears the form, and blocks a price range with the minimum above the maximum. |
| `Pagination` | Hides controls for zero or one page, disables Previous and Next at the boundaries, handles page clicks, and displays ellipses without repeating the first or last page. |
| `PropertyCard` | Renders the address, price, location, beds, baths, and square footage, displays missing-photo and missing-data fallbacks, and opens the correct property detail route. |

### Files Added

- `backend/test/routes/properties.test.js` contains the HTTP test cases.
- `backend/jest.routes.config.cjs` defines the backend route test scope and coverage threshold.
- `docs/images/week11-listings.png` shows the production listings page with sample data.

The backend package files gained Jest and Supertest, and the frontend package file gained its coverage command. The card test, explanatory comments in three source files, and this README were also updated.

### Run the Tests

Run these commands from the repository root in PowerShell after installing dependencies.

```powershell
Push-Location backend
npm.cmd test
npm.cmd run test:coverage
Pop-Location

Push-Location frontend
npm.cmd test -- --watchAll=false --runInBand
npm.cmd run test:coverage
npm.cmd run lint
npm.cmd run build
Pop-Location
```

The coverage commands print a summary in the terminal and write HTML reports to `backend/coverage/lcov-report/index.html` and `frontend/coverage/lcov-report/index.html`. Each command fails if a required file falls below 70% for lines or statements.

### Validation Results

- Backend: 55 tests passed, including 30 HTTP route tests.
- Frontend: 188 tests passed across 13 suites. Lint passed with zero errors and warnings, and the production build succeeded.

| Target file | Line coverage | Statement coverage |
|---|---:|---:|
| `backend/src/routes/properties.js` | 100% | 100% |
| `frontend/src/components/PropertyFilters.jsx` | 100% | 100% |
| `frontend/src/components/Pagination.jsx` | 100% | 100% |
| `frontend/src/components/PropertyCard.jsx` | 100% | 100% |

A clean MySQL 8.4.11 import contained 55,212 properties and 13,433 open-house events. Live API checks verified database health, paginated search, property details, open houses for a matching listing, a 404 for an event's missing parent listing, and a 400 for an invalid listing ID.

### Week 11 Demo Checklist

1. Open the startup guide and show where to put the two company-provided SQL files. See [Local Setup](#local-setup).
2. Run the backend route suite and show a successful search and an invalid request that is rejected before reaching MySQL.
3. Show the frontend tests for submitting and clearing filters, navigating pages, and opening a property detail from a card.
4. Open both coverage reports and point out the line and statement percentages for the four target files.
5. Start the app, open the listings page, and use the documented requests to demonstrate all four endpoints. See [API Reference](#api-reference).
6. Show how listings and open houses are matched by `L_ListingID`. See [Architecture and Database](#architecture-and-database).

### Week 11 Checkpoint

- [x] Backend and frontend test suites pass.
- [x] Every required file meets both 70% coverage thresholds.
- [x] Both SQL dumps import successfully, and the API responds against real data.
- [x] The README includes a screenshot, setup instructions, API examples, and schema notes.
- [ ] Have another developer follow the README on their own machine.
