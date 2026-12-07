import React, { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import api from "../services/api";
import { AdminAccessContext } from "./adminAccess";
import { Button, confirmDialog, toast } from "./kit";

export default function PartnerPortalAccess({ portal, targetId, name, size = "sm" }) {
  const access = useContext(AdminAccessContext);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (access?.level !== "super" || !targetId) return null;
  const label = { employee: "Employer", traveler: "Traveler", organizer: "Events" }[portal];

  const open = async () => {
    const confirmed = await confirmDialog(
      `Open the ${label} Portal as ${name || "this partner"}? This replaces your current session and expires in 15 minutes.`,
      { title: "Open partner portal", confirmLabel: "Open portal" }
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      const { data } = await api.post("/auth/admin-login-as-partner", { portal, targetId });
      if (data.workspaceId) localStorage.setItem("tdc.eventCreator.workspace", data.workspaceId);
      if (!await login(data.token, data.user)) throw new Error("Could not switch sessions.");
      navigate(data.redirect, { replace: true });
    } catch (error) {
      toast(error.response?.data?.message || error.message || "Could not open the partner portal.", "bad");
    } finally {
      setBusy(false);
    }
  };

  return <Button size={size} variant="secondary" icon="key" loading={busy} onClick={(e) => { e.stopPropagation(); open(); }}>Open {label} Portal</Button>;
}
