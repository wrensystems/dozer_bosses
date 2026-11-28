import React, { useEffect, useState } from "react";
import { api } from "../../api/client.js";
import { categoryName } from "../mutual-aid/requests.js";

export default function MutualAidOverview() {
  const [community, setCommunity] = useState("");
  const [category, setCategory] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true, timer;
    const query = new URLSearchParams({ community, category });
    async function refresh() {
      try {
        const result = await api("/admin/mutual-aid/overview/?" + query);
        if (mounted) { setData(result); setError(false); }
      } catch {
        if (mounted) { setError(true); setData(null); }
      } finally {
        if (mounted) timer = setTimeout(refresh, 3000);
      }
    }
    setData(null);
    refresh();
    return () => { mounted = false; clearTimeout(timer); };
  }, [community, category]);
  return <section className="page" aria-labelledby="coordination-title">
    <h2 id="coordination-title">Mutual aid overview</h2>
    {error ? <p role="alert">Coordination figures are unavailable. Retrying…</p> : !data && <p role="status">Loading coordination figures…</p>}
    {data && <>
      <div className="actions">
        <label>Community <select value={community} onChange={e => setCommunity(e.target.value)}>
          <option value="">All communities</option>{[...new Set([...data.communities, community].filter(Boolean))].map(v => <option key={v}>{v}</option>)}
        </select></label>
        <label>Category <select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>{[...new Set([...data.categories, category].filter(Boolean))].map(v => <option key={v} value={v}>{categoryName(v)}</option>)}
        </select></label>
      </div>
      <h3>Outstanding requests · {data.outstanding_requests.length}</h3>
      <p>{Object.entries(data.priority_distribution).map(([key,value]) => categoryName(key) + " " + value).join(" · ")}</p>
      <h3>Available providers · {data.available_providers}</h3>
      <p>General offers have capacity for {data.remaining_capacity} additional households. {data.offers_without_capacity} offers have unspecified capacity.</p>
      <h3>Owner-confirmed assistance</h3>
      <p>{data.confirmed_categories} category confirmations · {data.partially_fulfilled_requests} partially fulfilled · {data.awaiting_resolution} awaiting resolution · {data.resolved_requests} resolved</p>
      {data.outstanding_requests.length > 0 && <details><summary>View outstanding requests</summary>
        <ul>{data.outstanding_requests.map(r=><li key={r.id}>Request #{r.id} · {r.community} · {r.priority} priority · {r.remaining_categories.map(categoryName).join(", ")}</li>)}</ul>
      </details>}
    </>}
  </section>;
}
