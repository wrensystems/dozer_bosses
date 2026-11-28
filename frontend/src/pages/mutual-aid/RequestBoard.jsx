import { inDemo, observeAid } from "./scenario.js";
import React, { useEffect, useState } from "react";
import HistoricalArchive from "./HistoricalArchive.jsx";
import Icon from "./Icon.jsx";
import RequestCard from "./RequestCard.jsx";
import { categoryName, listRequests, locationLabel, requestCategories, sourceName } from "./requests.js";

const priorities = [
  ["high", "High priority"],
  ["medium", "Medium priority"],
  ["low", "Low priority"],
  ["unclassified", "Unclassified"],
];

function PrioritySection({ priority, title, requests, historical, showEmptyLanes, onDetails, onGiveAid }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? requests : requests.slice(0, 2);
  const extra = requests.length - 2;
  return (
    <section className={`ma-lane ma-${priority}`} id={`ma-${priority}`} tabIndex={-1} aria-labelledby={`heading-${priority}`}>
      <header className="ma-lane-head">
        <span className="ma-meter" aria-hidden="true"><i /><i /><i /></span>
        <h3 id={`heading-${priority}`}>{title}</h3>
        <span className="ma-count" aria-label={`${requests.length} requests`}>{requests.length}</span>
      </header>
      {priority === "unclassified" && (
        <p className="ma-unclassified-note">{historical ? "Historical records without a priority classification." : "Requests without a high, medium or low priority."}</p>
      )}
      <div className="ma-lane-body">
        {visible.map((request) => <RequestCard key={request.id} request={request} onDetails={onDetails} onGiveAid={onGiveAid} />)}
        {showEmptyLanes && !requests.length && <p className="ma-lane-empty">No requests in this section.</p>}
      </div>
      {extra > 0 && <button type="button" className="ma-expand" aria-expanded={expanded}
        aria-label={`${expanded ? "Show fewer" : "Show all"} ${title.toLowerCase()} requests`}
        onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show ${extra} more`}</button>}
    </section>
  );
}

function matches(request, category, words) {
  const codes = request.remaining_categories ?? requestCategories(request);
  if (category && !codes.includes(category)) return false;
  const searchable = [request.description, ...codes, ...codes.map(categoryName), sourceName(request), locationLabel(request.location)]
    .join(" ").toLowerCase();
  return words.every((word) => searchable.includes(word));
}

export default function RequestBoard({ historical, onDetails, onGiveAid }) {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");

  useEffect(() => {
    return observeAid(() => listRequests(historical), data => {
      setError(false);
      setRecords(data);
    }, () => setError(true));
  }, [historical, attempt]);

  if (error) return (
    <div className="ma-feedback" role="alert">
      <h3>Requests could not be loaded</h3>
      <p>Check your connection and try again.</p>
      <button type="button" className="btn btn-secondary" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Try again</button>
    </div>
  );
  if (!records) return <p className="ma-feedback" role="status">Loading {historical ? "historical" : inDemo() ? "simulated" : "current"} requests…</p>;

  if (historical && records.length === 0) return <HistoricalArchive />;

  const categories = [...new Set(records.flatMap(record => record.remaining_categories ?? requestCategories(record)))]
    .sort((a, b) => categoryName(a).localeCompare(categoryName(b)));
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtering = words.length > 0 || Boolean(category) || Boolean(priorityFilter);
  const results = records.filter((request) => matches(request, category, words) && (!priorityFilter || request.priority === priorityFilter));
  const count = results.length;
  const clearFilters = () => { setQuery(""); setCategory(""); setPriorityFilter(""); };

  return (
    <>
      <div className="ma-filters" role="search" aria-label="Filter mutual aid requests">
        <label className="ma-input">
          <Icon name="search" /><span className="ma-sr">Search requests</span>
          <input type="search" placeholder="Search requests…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="ma-select">
          <Icon name="filter" /><span className="ma-sr">Aid category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((code) => <option key={code} value={code}>{categoryName(code)}</option>)}
          </select>
        </label>
        <label className="ma-select ma-priority-filter">
          <Icon name="board" /><span className="ma-sr">Request priority</span>
          <select value={priorityFilter} onChange={event => setPriorityFilter(event.target.value)}>
            <option value="">All priorities</option>
            {priorities.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        {filtering && <button type="button" className="ma-link" onClick={clearFilters}>Clear filters</button>}
      </div>
      <div className="ma-result-line">
        <p role="status">{count} {historical ? "historical" : inDemo() ? "simulated" : "current"} {count === 1 ? "request" : "requests"}{filtering && ` of ${records.length}`}</p>
        {!priorityFilter && count > 0 && <a href="#ma-unclassified">Jump to unclassified <span aria-hidden="true">↓</span></a>}
      </div>
      {records.length === 0 && <div className="ma-blank"><Icon name="board" />
        <div><strong>No current requests</strong><p>New household requests will appear here.</p></div>
      </div>}
      {records.length > 0 && count === 0 && <div className="ma-blank"><Icon name="search" />
        <div><strong>No matching requests</strong><p>Try another search term or clear your filters.</p></div></div>}
      {count > 0 && <div className="ma-board">
        {priorities.filter(([value]) => !priorityFilter || value === priorityFilter).map(([priority, title]) => <PrioritySection
          key={priority} priority={priority} title={title} historical={historical} showEmptyLanes={count > 0}
          onDetails={onDetails} onGiveAid={onGiveAid} requests={results.filter((request) => request.priority === priority)} />)}
      </div>}
    </>
  );
}
