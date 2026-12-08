// Reports (design/portal/EmpReports): your hiring numbers from jobs/stats.
import React, { useState, useEffect } from "react";
import axios from "axios";
import Ico from "../portal/Ico";
import { Button, StatCard, EmptyState, PageLoading, toast } from "../portal/kit";
import "./styles/EmployerPortal.css";
import { API_ORIGIN } from "../config/api";

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const ReportsManager = ({ token, jobFunnel }) => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const weeklyData = report?.weeklyApplications || [];
  const jobsByDepartment = report?.jobsByDepartment || [];

  const API_URL = `${API_ORIGIN}/api`;
  const config = { headers: { Authorization: `Bearer ${token}` } };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    axios.get(`${API_ORIGIN}/api/jobs/stats`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setReport(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, revision]);

  const exportReport = async () => {
    try {
      const res = await axios.get(`${API_URL}/jobs/candidates/export`, config);
      const csvData = convertToCSV(res.data);
      const blob = new Blob([csvData], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hiring_report_${new Date().toISOString().slice(0,10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error exporting report:", err);
      toast("Failed to export report");
    }
  };

  const convertToCSV = (data) => {
    if (!data || !data.length) return '';
    const headers = Object.keys(data[0]);
    const csvRows = [headers.join(',')];
    for (const row of data) {
      const values = headers.map(header => {
        const raw = String(row[header] ?? "");
        const val = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(','));
    }
    return csvRows.join('\n');
  };

  const weekTotal = weeklyData.reduce((sum, d) => sum + (d.count || 0), 0);
  const maxApplications = Math.max(...weeklyData.map((d) => d.count || 0), 1);
  const deptTotal = jobsByDepartment.reduce((sum, d) => sum + (d.count || 0), 0);
  const s = report;

  return (
    <div className="tdcp k-page" data-screen="employer-reports">
      <div className="k-head ew-hero">
        <div className="emp-title">
          <Ico kind="chart" tone="green" size={56} />
          <div>
            <h1>Reports<span className="dot" aria-hidden="true">.</span></h1>
            <p>Track applications, job activity, and hiring outcomes.</p>
          </div>
        </div>
        <div className="k-actions">
          <Button variant="secondary" icon="download" onClick={exportReport}>Export candidate CSV</Button>
        </div>
      </div>

      {loading ? <PageLoading label="Generating reports..." /> : failed ? (
        <div className="k-note bad emp-error" role="alert">
          <span>Hiring reports could not load.</span>
          <Button variant="secondary" size="sm" onClick={() => setRevision(value => value + 1)}>Retry</Button>
        </div>
      ) : s && <>
        <div className="k-stats er-summary" role="group" aria-label="Hiring totals">
          <StatCard label="Total applications" value={s.totalApplications || 0} sub={`${s.pendingApplications || 0} pending`} icon="users" tone="blue" />
          <StatCard label="Shortlisted" value={s.shortlistedApplications || 0} icon="star" tone="orange" />
          <StatCard label="Hired" value={s.hiredApplications || 0} icon="trophy" tone="green" />
          <StatCard label="Active jobs" value={s.activeJobs || 0} sub={`of ${s.totalJobs || 0} posted`} icon="briefcase" tone="coral" />
        </div>

        <div className="er-grid">
          <section className="k-card er-card">
            <div className="er-card-head">
              <h2><Ico kind="chart" tone="blue" size={34} />Weekly applications</h2>
              <span>last 7 days · {weekTotal} total</span>
            </div>
            {weeklyData.length > 0 ? (
              <div className="er-bars" style={{ gridTemplateColumns: `repeat(${weeklyData.length}, minmax(0, 1fr))` }} role="img" aria-label={`applications in the last 7 days: ${weeklyData.map((d) => `${d.date} ${d.count}`).join(", ")}`}>
                {weeklyData.map((d, i) => (
                  <div className="er-bar" key={i}>
                    <div className="er-bar-track">
                      <div className="er-bar-fill" style={{ height: `${((d.count || 0) / maxApplications) * 100}%` }}>
                        <b>{d.count}</b>
                      </div>
                    </div>
                    <span>{d.date}</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon="chart" tone="green" title="no applications yet" text="applications will show here as students apply to your roles." />
            )}
          </section>

          <section className="k-card er-card">
            <div className="er-card-head">
              <h2><Ico kind="briefcase" tone="purple" size={34} />Jobs by department</h2>
              <span>{jobsByDepartment.length} {jobsByDepartment.length === 1 ? "department" : "departments"}</span>
            </div>
            {jobsByDepartment.length > 0 ? (
              <div className="er-depts">
                {jobsByDepartment.map((d) => (
                  <div key={d._id || "other"}>
                    <div className="er-dept-row"><b>{d._id || "Other"}</b><span>{d.count} {d.count === 1 ? "job" : "jobs"} · {pct(d.count, deptTotal)}%</span></div>
                    <div className="er-dept-track"><div style={{ width: `${pct(d.count, deptTotal)}%` }} /></div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon="briefcase" tone="coral" title="no jobs yet" text="post a job and its department shows here." />
            )}
          </section>
        </div>

        <section className="er-glance">
          <h2>Hiring efficiency</h2>
          <div className="er-glance-grid">
            <div><b>{pct(s.hiredApplications, s.totalApplications)}%</b><span>hiring rate</span></div>
            <div><b>{s.totalJobs > 0 ? Math.round(s.totalApplications / s.totalJobs) : 0}</b><span>applications per job</span></div>
            <div><b>{pct(s.shortlistedApplications, s.totalApplications)}%</b><span>shortlist rate</span></div>
            <div><b>{s.totalInterviews || 0}</b><span>interviews scheduled</span></div>
          </div>
        </section>
      </>}
      {jobFunnel}
    </div>
  );
};

export default ReportsManager;
