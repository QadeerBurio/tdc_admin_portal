import React, { useEffect, useState } from "react";
import api from "../services/api";
import { Button, EmptyState, PageHeader, PageLoading, Segmented, StatCard, Table } from "../portal/kit";

const periods = [{ value: "today", label: "Today" }, { value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }];
const labels = {
  app: "Getting the app", brands: "Finding brands", redeem: "Redeeming discounts", online: "Online discounts",
  partner: "Brand partners", events: "Campus events", organizer: "Organizing events", employer: "Employers",
  career: "Careers and CVs", scholarship: "Scholarships", support: "Support", greeting: "Greetings", unmatched: "Unanswered",
};
const percent = (part, total) => total ? `${Math.round(part / total * 100)}%` : "—";
const columns = [
  { key: "topic", label: "Topic", render: (row) => labels[row.topic] || row.topic },
  { key: "total", label: "Prompts" },
  { key: "typed", label: "Typed" },
  { key: "suggested", label: "Suggested" },
  { key: "unanswered", label: "Unanswered" },
];

export default function AdminPublicChat() {
  const [preset, setPreset] = useState("7d");
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(null);
  useEffect(() => {
    let active = true;
    setState(null);
    api.get("/analytics/admin/public-chat", { params: { preset } })
      .then(({ data }) => { if (active) setState({ preset, data: data.data }); })
      .catch((error) => { if (active) setState({ preset, error: error.response?.data?.error?.message || "Could not load chatbot usage." }); });
    return () => { active = false; };
  }, [preset, attempt]);

  const data = state?.preset === preset ? state.data : null;
  const error = state?.preset === preset ? state.error : null;
  return (
    <div className="k-page">
      <PageHeader title="Public Chatbot" sub="Anonymous usage of Ask tdc. Dates follow Karachi time." />
      <Segmented label="Chatbot reporting period" value={preset} onChange={setPreset} options={periods} />
      {error ? <EmptyState icon="alert" tone="red" title="Could not load chatbot usage" text={error} action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} /> :
        !data ? <PageLoading label="Loading chatbot usage" /> : (
          <>
            <div className="k-stats">
              <StatCard label="Chat opens" value={data.opens} sub={`${data.openSessions} sessions opened chat`} icon="eye" tone="yellow" />
              <StatCard label="Sessions with a prompt" value={data.questionSessions} icon="users" tone="blue" />
              <StatCard label="Total prompts" value={data.prompts} sub={`${data.typed} typed · ${data.suggested} suggested`} icon="chat" tone="sky" />
              <StatCard label="Open-to-question rate" value={percent(data.convertedSessions, data.openSessions)} icon="chart" tone="green" />
              <StatCard label="Unanswered rate" value={percent(data.unanswered, data.prompts)} sub={`${data.unanswered} prompts received a fallback`} icon="alert" tone="orange" />
            </div>
            <Table label="Chatbot topic breakdown" columns={columns} rows={data.topics} rowKey={(row) => row.topic} minWidth={540}
              empty={<EmptyState icon="chat" title="No prompts in this period" />} />
          </>
        )}
    </div>
  );
}
