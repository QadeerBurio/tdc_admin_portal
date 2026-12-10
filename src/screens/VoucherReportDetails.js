import React from "react";

const titles = { brands: "Brands", branches: "Branches", universities: "Universities", genders: "Gender",
  cities: "Cities", days: "Days", hours: "Hours (PKT)" };

export default function VoucherReportDetails({ report }) {
  if (!report?.splits) return null;
  return (
    <div className="rw-two">
      {Object.entries(report.splits).map(([key, rows]) => (
        <section key={key} className="rw-brand-row" aria-label={titles[key] || key}>
          <h4>{titles[key] || key}</h4>
          {rows.length ? (
            <table className="vr-history-table">
              <thead><tr><th scope="col">Group</th><th scope="col">Redemptions</th></tr></thead>
              <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.count}</td></tr>)}</tbody>
            </table>
          ) : <p className="k-hint">No breakdown available for this period.</p>}
        </section>
      ))}
    </div>
  );
}
