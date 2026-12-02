import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { fetchProperties } from "../api/client";
import { readListingsSearch } from "../utils/listingsSearch";

export default function usePropertyListings(itemsPerPage) {
  const location = useLocation();
  const routeRequest = readListingsSearch(location.search);
  const [properties, setProperties] = useState([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(routeRequest.page);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);
  const activeController = useRef(null);
  const submittedRequest = useRef({ filters: {}, page: 1, sorting: {} });

  const cancelRequest = useCallback(() => {
    requestSequence.current += 1;
    activeController.current?.abort();
  }, []);

  const loadProperties = useCallback(async ({ filters, page, sorting }) => {
    cancelRequest();
    const requestId = requestSequence.current;
    const controller = new AbortController();
    activeController.current = controller;
    submittedRequest.current = { filters: { ...filters }, page, sorting: { ...sorting } };
    const isCurrent = () => requestId === requestSequence.current && !controller.signal.aborted;

    setLoading(true);
    setError("");
    setCurrentPage(page);

    try {
      const payload = await fetchProperties(
        { ...filters, ...sorting, limit: itemsPerPage, offset: (page - 1) * itemsPerPage },
        { signal: controller.signal }
      );
      if (isCurrent()) {
        setProperties(payload.results);
        setTotal(payload.total);
      }
    } catch (requestError) {
      if (isCurrent() && requestError.name !== "AbortError") {
        setError(requestError.message || "Unable to load properties. Please try again.");
      }
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [cancelRequest, itemsPerPage]);

  useEffect(() => {
    const request = readListingsSearch(location.search);
    loadProperties({ ...request, filters: location.state?.submittedFilters || request.filters });
    return cancelRequest;
  }, [cancelRequest, loadProperties, location]);

  function prepareNavigation({ filters, page, sorting }) {
    cancelRequest();
    // Sort and pagination can read submitted filters before the router effect runs.
    submittedRequest.current = { filters: { ...filters }, page, sorting: { ...sorting } };
  }

  return {
    routeRequest,
    properties,
    total,
    currentPage,
    loading,
    error,
    prepareNavigation,
    getSubmittedRequest: () => submittedRequest.current,
    retry: () => loadProperties(submittedRequest.current),
  };
}
