import React from "react";

const paths = {
  archive: <><rect x="3" y="3" width="18" height="5" rx="1" /><path d="M5 8v12h14V8m-10 4h6" /></>,
  board: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m6-16v16" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  community: <><path d="m2 11 6-5 6 5M4 10v9h8v-9m1-5 3-2 6 5m-6 11h4V9" /></>,
  filter: <><path d="M3 7h5m5 0h8M3 17h11m5 0h2" /><circle cx="10.5" cy="7" r="2.5" /><circle cx="16.5" cy="17" r="2.5" /></>,
  hand: <><path d="M2 16h3l4-3h4a2 2 0 0 1 0 4h-3m4-1 5-3a1.7 1.7 0 0 1 2 2.7L14 21H8l-3-1H2M12 10 8.5 6.8a2.3 2.3 0 1 1 3.5-3 2.3 2.3 0 1 1 3.5 3Z" /></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
};

export default function Icon({ name }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18"
    fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
