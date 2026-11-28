import React from "react";

const shapes = {
  wildfires: (
    <path d="M13 2c2 5-3 6-2 10 2-1 3-3 3-5 4 3 6 6 5 10a7.5 7.5 0 0 1-14-1c-1-4 1-7 4-10 0 3 0 4 1 5 0-4 4-5 3-9Z" />
  ),
  alerts: (
    <>
      <path d="M10.4 4.6 2.8 18a1.6 1.6 0 0 0 1.4 2.4h15.6a1.6 1.6 0 0 0 1.4-2.4L13.6 4.6a1.85 1.85 0 0 0-3.2 0Z" />
      <path d="M12 9v5m0 3v.1" />
    </>
  ),
  shelter: (
    <>
      <path d="m2 11 10-8 10 8m-17-1v11h14V10" />
      <path d="M9 21v-7h6v7" />
    </>
  ),
  food: (
    <>
      <path d="M4 3v6c0 3 6 3 6 0V3M7 3v18m12-18c-3 2-5 6-5 10h5m0-10v18" />
    </>
  ),
  fuel: (
    <>
      <path d="M3 21V4h10v17M2 21h12M5 7h6v4H5zm9 3c4 0 2 8 5 8 1 0 2-1 2-3V8l-4-4m2 2-1 2 3 3" />
    </>
  ),
  medical: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />,
  transport: (
    <>
      <rect x="4" y="3" width="16" height="16" rx="3" />
      <path d="M4 12h16M7 16h1m8 0h1M7 19v2m10-2v2" />
    </>
  ),
  pets: (
    <>
      <path d="M7 16c2-1 2-5 5-5s3 4 5 5c4 5 0 6-5 4-5 2-9 1-5-4Z" />
      <ellipse cx="4.5" cy="10" rx="1.6" ry="2.3" />
      <ellipse cx="9" cy="6" rx="1.6" ry="2.3" />
      <ellipse cx="15" cy="6" rx="1.6" ry="2.3" />
      <ellipse cx="19.5" cy="10" rx="1.6" ry="2.3" />
    </>
  ),
  roads: (
    <>
      <path d="m7 3-4 18M17 3l4 18M12 4v3m0 4v3m0 4v3" />
    </>
  ),
  other: (
    <>
      <path d="m3 9 9-6 9 6H3Zm2 12h14M7 11v7m5-7v7m5-7v7" />
    </>
  ),
  pin: (
    <>
      <path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="m15 15 6 6" />
    </>
  ),
  time: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  more: <path d="m9 5 7 7-7 7" />,
  map: (
    <>
      <path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3V6Zm6-3v15m8-12v15" />
    </>
  ),
  settings: (
    <>
      <path d="M3 7h6m4 0h8M3 17h11m4 0h3" />
      <circle cx="11" cy="7" r="2" />
      <circle cx="16" cy="17" r="2" />
    </>
  ),
};
export default function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name] || shapes.pin}
    </svg>
  );
}
