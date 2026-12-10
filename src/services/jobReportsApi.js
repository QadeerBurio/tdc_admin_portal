// src/services/jobReportsApi.js
// "Report this job" from the jobs site (server: routes/adminJobReports.routes.js, permission jobs.manage).
// Returns `data`; errors carry the server's message, `code` and `status`.
import api from "./api";

const unwrap = (request) =>
  request
    .then((res) => res.data?.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const err = new Error(body.error?.message || body.message || e.message || "request failed");
      err.code = body.error?.code || body.code;
      err.status = e.response?.status;
      throw err;
    });

const jobReportsApi = {
  // status: open (default) | restored | taken_down | all → { status, jobs: [{ jobId, count, reports, job }] }
  list: (status = "open") => unwrap(api.get("/admin/job-reports", { params: { status } })),
  // action: restore | take_down; reason at least 10 characters → { action, reportsClosed }
  decide: (jobId, body) => unwrap(api.post(`/admin/job-reports/${jobId}/decide`, body)),
};

export default jobReportsApi;
