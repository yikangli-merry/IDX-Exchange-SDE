import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Pagination from "../components/Pagination";
import PropertyCard from "../components/PropertyCard";
import PropertyFilters from "../components/PropertyFilters";
import SortControls from "../components/SortControls";
import usePropertyListings from "../hooks/usePropertyListings";
import { buildListingsSearch } from "../utils/listingsSearch";

const ITEMS_PER_PAGE = 20;

export default function ListingsPage() {
  const navigate = useNavigate();
  const {
    routeRequest,
    properties,
    total,
    currentPage,
    loading,
    error,
    prepareNavigation,
    getSubmittedRequest,
    retry,
  } = usePropertyListings(ITEMS_PER_PAGE);
  const previousPage = useRef(routeRequest.page);

  function navigateToResults(filters, page = 1, sorting = {}) {
    const request = { filters, page, sorting };
    prepareNavigation(request);
    navigate(
      { pathname: "/", search: buildListingsSearch(request) },
      { state: { submittedFilters: { ...filters } } }
    );
  }

  useEffect(() => {
    if (previousPage.current !== currentPage) {
      window.scrollTo(0, 0);
      previousPage.current = currentPage;
    }
  }, [currentPage]);

  const totalPages = Math.ceil(total / ITEMS_PER_PAGE);
  const firstResult = properties.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0;
  const lastResult = properties.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + properties.length : 0;

  function handlePageChange(page) {
    const request = getSubmittedRequest();
    if (!loading && !error && Number.isInteger(page) && page >= 1 && page <= totalPages && page !== request.page) {
      navigateToResults(request.filters, page, request.sorting);
    }
  }

  return (
    <main className="listings-page">
      <section className="page-intro" aria-labelledby="page-title">
        <p className="eyebrow"><span aria-hidden="true" /> The property collection</p>
        <h1 id="page-title">Find a place to <em>call home.</em></h1>
        <p className="page-description">A new perspective. A fresh start. Explore homes and find the space for your next chapter.</p>
      </section>

      <PropertyFilters key={JSON.stringify(routeRequest.filters)} initialFilters={routeRequest.filters} onSearch={navigateToResults} onClear={() => navigateToResults({})} />

      <section className="listings-section" aria-labelledby="listings-title" aria-busy={loading}>
        <div className="listings-toolbar">
          <h2 id="listings-title">Explore homes <span className="section-rule" aria-hidden="true" /></h2>
          {!loading && !error && (
            <p className="property-count" role="status">Showing <strong>{firstResult.toLocaleString("en-US")}–{lastResult.toLocaleString("en-US")}</strong> of <strong>{total.toLocaleString("en-US")}</strong> properties</p>
          )}
        </div>
        <SortControls sorting={routeRequest.sorting} onChange={(sorting) => navigateToResults(getSubmittedRequest().filters, 1, sorting)} />

        {loading ? (
          <div className="state-panel" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <h3>Loading properties...</h3>
            <p>Finding the details that make a home.</p>
          </div>
        ) : error ? (
          <div className="state-panel error-panel" role="alert">
            <span className="state-icon" aria-hidden="true">!</span>
            <h3>We couldn't load the properties</h3>
            <p>{error}</p>
            <button type="button" className="retry-button" onClick={retry}>Try again <span aria-hidden="true">&rarr;</span></button>
          </div>
        ) : properties.length === 0 ? (
          <div className="state-panel" role="status">
            <h3>No properties found</h3>
            <p>Try adjusting your filters or clearing them to see more properties.</p>
          </div>
        ) : (
          <>
            <div className="property-grid">
              {properties.map((property) => <PropertyCard key={property.id ?? property.L_ListingID} property={property} />)}
            </div>
            <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={handlePageChange} />
          </>
        )}
      </section>
    </main>
  );
}
