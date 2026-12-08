// Candidates (design/portal/EmpCandidates): Review applications, update stages, and shortlist candidates.
import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import Ico from "../portal/Ico";
import { Button, IconButton, Select, SearchInput, Segmented, Modal, EmptyState, PageLoading, Pill, Checkbox, toast } from "../portal/kit";
import "./styles/EmployerPortal.css";
import { API_ORIGIN } from "../config/api";

const STATUSES = ["pending", "reviewed", "shortlisted", "interview", "rejected", "hired"];

const CandidatesManager = ({ token, initialStatus = "", applicationId }) => {
  const [result, setResult] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [updating, setUpdating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(STATUSES.includes(initialStatus) ? initialStatus : "");
  const [selectedCandidates, setSelectedCandidates] = useState([]);
  const [showBulkActions, setShowBulkActions] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState("recent");
  const [isTablet, setIsTablet] = useState(window.innerWidth <= 1024);

  useEffect(() => {
    const handleResize = () => {
      setIsTablet(window.innerWidth <= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    const timer = setTimeout(async () => {
      try {
        const { data } = await axios.get(`${API_ORIGIN}/api/jobs/candidates/all`, {
          headers: { Authorization: `Bearer ${token}` },
          params: { page: currentPage, limit: 8, search, status: statusFilter, sort: sortBy },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [token, currentPage, search, statusFilter, sortBy, revision]);

  const fetchCandidates = () => {
    setSelectedCandidates([]);
    setRevision(value => value + 1);
  };

  const changePage = (page) => {
    setSelectedCandidates([]);
    setCurrentPage(page);
  };

  const updateStatus = async (id, status) => {
    setUpdating(true);
    try {
      await axios.patch(`${API_ORIGIN}/api/jobs/application/${id}/status`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSelectedCandidate(candidate => candidate?._id === id ? { ...candidate, status } : candidate);
      fetchCandidates();
    } catch (err) {
      toast(err.response?.data?.message || "Failed to update status", "bad");
    } finally {
      setUpdating(false);
    }
  };

  const bulkUpdateStatus = async (status) => {
    if (selectedCandidates.length === 0) {
      toast("Please select candidates first");
      return;
    }
    setUpdating(true);
    try {
      await axios.patch(`${API_ORIGIN}/api/jobs/candidates/bulk-status`,
        { candidateIds: selectedCandidates, status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast(`${selectedCandidates.length} candidates updated to ${status}`);
      setSelectedCandidates([]);
      setShowBulkActions(false);
      setSelectedCandidate(candidate => selectedCandidates.includes(candidate?._id) ? { ...candidate, status } : candidate);
      fetchCandidates();
    } catch (err) {
      console.error("Error bulk updating:", err);
      toast(err.response?.data?.message || "Failed to update candidates", "bad");
    } finally {
      setUpdating(false);
    }
  };

  const exportCandidates = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/jobs/candidates/export`,{
        headers: { Authorization: `Bearer ${token}` }
      });
      const csvData = convertToCSV(res.data);
      const blob = new Blob([csvData], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `candidates_${new Date().toISOString()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error exporting:", err);
      toast("Failed to export candidates");
    }
  };

  const convertToCSV = (data) => {
    if (!data.length) return '';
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

  const viewCandidateDetails = useCallback(async (id, signal) => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/jobs/candidates/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (signal?.aborted) return;
      setSelectedCandidate(res.data);
      setShowDetailsModal(true);
    } catch {
      if (!signal?.aborted) toast("Failed to load candidate details", "bad");
    }
  }, [token]);

  useEffect(() => {
    if (!applicationId) return;
    const controller = new AbortController();
    viewCandidateDetails(applicationId, controller.signal);
    return () => controller.abort();
  }, [applicationId, viewCandidateDetails]);

  const toggleSelectCandidate = (id) => {
    setSelectedCandidates(prev =>
      prev.includes(id) ? prev.filter(cid => cid !== id) : [...prev, id]
    );
  };

  const currentItems = result?.candidates || [];
  const page = result?.page || 1;
  const totalPages = result?.totalPages || 1;
  const selectAll = currentItems.length > 0 && currentItems.every(c => selectedCandidates.includes(c._id));
  const handleSelectAll = () => setSelectedCandidates(selectAll ? [] : currentItems.map(c => c._id));

  const getStatusConfig = (status) => {
    const configs = {
      pending: { tone: "sand", label: "Pending" },
      reviewed: { tone: "sand", label: "Reviewed" },
      shortlisted: { tone: "yellow", label: "Shortlisted" },
      interview: { tone: "ink", label: "Interview" },
      rejected: { tone: "red", label: "Rejected" },
      hired: { tone: "green", label: "Hired" }
    };
    return configs[status] || configs.pending;
  };

  const totalStats = result?.counts || {};

  const statItems = [
    { key: 'total', label: 'Total' },
    { key: 'pending', label: 'Pending' },
    { key: 'reviewed', label: 'Reviewed' },
    { key: 'shortlisted', label: 'Shortlisted' },
    { key: 'interview', label: 'Interview' },
    { key: 'hired', label: 'Hired' },
  ];

  const initial = (n) => String(n?.charAt(0) || "a").toLowerCase();
  const fmt = (d) => (d ? new Date(d).toLocaleDateString() : "");

  // one candidate: panel beside the list on wide screens, a modal on narrow ones
  const renderDetail = (c) => (
    <div className="ec-detail">
      <div className="ec-who">
        <span className="ec-avatar" aria-hidden="true">{initial(c.fullName)}</span>
        <div className="ec-who-text">
          <h2>{c.fullName || "Unknown"}</h2>
          <p>applied for {c.jobId?.title || "a role"}{c.appliedAt ? ` · ${fmt(c.appliedAt)}` : ""}</p>
        </div>
        <Pill tone={getStatusConfig(c.status).tone} dot>{getStatusConfig(c.status).label}</Pill>
      </div>
      <div className="ec-facts">
        <div><span>experience</span><b>{c.yearsOfExperience != null ? `${c.yearsOfExperience} years` : "–"}</b></div>
        <div><span>position</span><b>{[c.currentPosition, c.currentCompany].filter(Boolean).join(" at ") || "–"}</b></div>
        <div><span>city</span><b>{c.city || "–"}</b></div>
        <div><span>contact</span><b>{[c.email, c.phone].filter(Boolean).join(" · ") || "–"}</b></div>
      </div>
      {(c.resumeUrl || c.portfolioUrl || c.linkedInUrl || c.githubUrl) && (
        <div className="k-row">
          {c.resumeUrl && <a className="k-btn secondary sm" href={c.resumeUrl} target="_blank" rel="noopener noreferrer"><Ico kind="file" tone="plain" size={16} />CV</a>}
          {c.portfolioUrl && <a className="k-btn secondary sm" href={c.portfolioUrl} target="_blank" rel="noopener noreferrer"><Ico kind="globe" tone="plain" size={16} />portfolio</a>}
          {c.linkedInUrl && <a className="k-btn secondary sm" href={c.linkedInUrl} target="_blank" rel="noopener noreferrer"><Ico kind="link" tone="plain" size={16} />LinkedIn</a>}
          {c.githubUrl && <a className="k-btn secondary sm" href={c.githubUrl} target="_blank" rel="noopener noreferrer"><Ico kind="link" tone="plain" size={16} />GitHub</a>}
        </div>
      )}
      <div>
        <h3 className="ec-h3">cover letter</h3>
        <p className="ec-letter">{c.coverLetter || "No cover letter."}</p>
      </div>
      <div className="ec-moves">
        <h3 className="ec-h3">update status</h3>
        <div className="ec-chips" role="group" aria-label="update status">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={c.status === s}
              disabled={updating || c.status === s}
              onClick={() => updateStatus(c._id, s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="tdcp k-page" data-screen="employer-candidates">
      <div className="k-head ew-hero">
        <div className="emp-title">
          <Ico kind="users" tone="blue" size={56} />
          <div>
            <h1>Candidates<span className="dot" aria-hidden="true">.</span></h1>
            <p>Review applications, update stages, and shortlist candidates.</p>
          </div>
        </div>
        <div className="k-actions">
          <Button variant={showBulkActions ? "primary" : "secondary"} icon="check" onClick={() => setShowBulkActions(!showBulkActions)}>bulk update</Button>
          <Button variant="secondary" icon="download" onClick={exportCandidates}>export CSV</Button>
          <IconButton icon="refresh" label="refresh" onClick={fetchCandidates} />
        </div>
      </div>

      <section className="k-card ew-filter" aria-label="Application filters">
        <h2>Application status</h2>
        <Segmented
          label="filter by status"
          value={statusFilter || "all"}
          onChange={(v) => { setStatusFilter(v === "all" ? "" : v); changePage(1); }}
          options={[{ value: "all", label: "all", count: totalStats.total }, ...statItems.filter((s) => s.key !== "total").map((s) => ({ value: s.key, label: s.label.toLowerCase(), count: totalStats[s.key] || 0 })), { value: "rejected", label: "rejected", count: totalStats.rejected || 0 }]}
        />
      </section>

      {showBulkActions && (
        <div className="k-card ec-bulk">
          <span><b>{selectedCandidates.length}</b> selected</span>
          <Checkbox checked={selectAll} disabled={loading || loadError || !currentItems.length || updating} onChange={handleSelectAll} label="select this page" />
          <div className="k-row">
            {['shortlisted', 'interview', 'rejected', 'hired'].map(status => (
              <Button key={status} size="sm" variant="secondary" disabled={loading || loadError || updating || selectedCandidates.length === 0} onClick={() => bulkUpdateStatus(status)}>
                {status}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => { setSelectedCandidates([]); setShowBulkActions(false); }}>cancel</Button>
          </div>
        </div>
      )}

      <div className="ec-split">
        <section className="k-card ec-list" aria-label="candidate list">
          <div className="ew-list-heading">
            <h2>Applications</h2>
            {!loading && !loadError && result && <span className="k-hint">{result.total} {result.total === 1 ? "result" : "results"}</span>}
          </div>
          <div className="ec-list-tools">
            <SearchInput className="k-grow" aria-label="search candidates" placeholder="Search name, email, phone or job title" value={search} onChange={(e) => { setSearch(e.target.value); changePage(1); }} />
            <Select aria-label="sort" style={{ width: "auto" }} value={sortBy} onChange={(e) => { setSortBy(e.target.value); changePage(1); }}>
              <option value="recent">most recent</option>
              <option value="oldest">oldest first</option>
              <option value="name">by name</option>
              <option value="experience">by experience</option>
            </Select>
          </div>
          {loading ? <PageLoading label="Loading candidates..." /> : loadError ? (
            <EmptyState icon="users" title="Candidates unavailable" text="Try loading the list again." action={<Button variant="secondary" onClick={fetchCandidates}>Retry</Button>} />
          ) : currentItems.length === 0 ? (
            <EmptyState
              icon="users"
              tone="blue"
              title="No candidates found"
              text={search || statusFilter ? "Try another search or clear your filters." : "Applications will appear here when candidates apply to your jobs."}
              action={(search || statusFilter) ? <Button variant="secondary" onClick={() => { setSearch(""); setStatusFilter(""); changePage(1); }}>clear filters</Button> : null}
            />
          ) : (
            currentItems.map((c) => (
              <div key={c._id} className={"ec-row" + (selectedCandidate?._id === c._id ? " on" : "")}>
                {showBulkActions && (
                  <input type="checkbox" aria-label={`select ${c.fullName}`} checked={selectedCandidates.includes(c._id)} onChange={() => toggleSelectCandidate(c._id)} />
                )}
                <button type="button" className="ec-row-btn" onClick={() => viewCandidateDetails(c._id)}>
                  <span className="emp-i" aria-hidden="true">{initial(c.fullName)}</span>
                  <span className="ec-row-text">
                    <b>{c.fullName || "Unknown"}</b>
                    <span>{[c.jobId?.title || "Position", `${c.yearsOfExperience || 0}y exp`].join(" · ")}</span>
                  </span>
                  <Pill tone={getStatusConfig(c.status).tone}>{getStatusConfig(c.status).label.toLowerCase()}</Pill>
                </button>
              </div>
            ))
          )}
          {!loading && !loadError && totalPages > 1 && (
            <div className="k-pager">
              <span>Page {page} of {totalPages} &middot; {result.total} applications</span>
              <div className="k-pager-btns">
                <button type="button" className="k-page-btn" aria-label="Previous Page" onClick={() => changePage(page - 1)} disabled={page === 1}><Ico kind="chevronLeft" tone="plain" size={15} /></button>
                <button type="button" className="k-page-btn" aria-label="Next Page" onClick={() => changePage(page + 1)} disabled={page === totalPages}><Ico kind="chevronRight" tone="plain" size={15} /></button>
              </div>
            </div>
          )}
        </section>

        {!isTablet && (
          <section className="k-card ec-panel" aria-label="candidate details">
            {selectedCandidate ? renderDetail(selectedCandidate) : (
              <EmptyState icon="user" tone="blue" title="Select a candidate" text="Review their application, contact details, and next steps here." />
            )}
          </section>
        )}
      </div>

      <Modal
        open={isTablet && showDetailsModal && !!selectedCandidate}
        onClose={() => setShowDetailsModal(false)}
        size="lg"
        icon="user"
        tone="blue"
        title="candidate"
      >
        {selectedCandidate && renderDetail(selectedCandidate)}
      </Modal>
    </div>
  );
};

export default CandidatesManager;
