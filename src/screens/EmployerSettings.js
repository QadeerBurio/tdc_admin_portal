// Employer settings (design/portal/EmpSettings): read-only company details from auth/me (with what the old
// My Profile modal showed), the profile image, and a change-password form.
// Company details change through the tdc team; the writes here are POST /api/profile/update-profile
// { profileImage } and POST /api/auth/change-password { currentPassword, newPassword }.
import React, { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import axios from "axios";
import { AccountSettingsLayout, AccountSettingsHeading } from "../portal/AccountSettingsLayout";
import { Button, Field, Input, Facts, Pill, toast } from "../portal/kit";
import "./styles/EmployerPortal.css";
import { API_ORIGIN } from "../config/api";

const API = `${API_ORIGIN}/api`;
// the same rule as the reset-password screen
const validatePassword = (pass) => {
  const errors = [];
  if (pass.length < 8) errors.push("at least 8 characters");
  if (!/[a-z]/.test(pass)) errors.push("a lowercase letter");
  if (!/[A-Z]/.test(pass)) errors.push("an uppercase letter");
  if (!/[0-9]/.test(pass)) errors.push("a number");
  if (!/[^a-zA-Z0-9]/.test(pass)) errors.push("a special character");
  return errors;
};

export default function EmployerSettings() {
  const { token, employeeData, companyName, displayName, logoUrl } = useOutletContext() || {};
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [stats, setStats] = useState(null);
  const config = { headers: { Authorization: `Bearer ${token}` } };

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    axios.get(`${API}/jobs/stats`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setStats(data);
    }).catch(() => {
      if (!controller.signal.aborted) setStats(null);
    });
    return () => controller.abort();
  }, [token]);

  const changePassword = async (e) => {
    e.preventDefault();
    setPwError("");
    if (!pw.current) return setPwError("please enter your current password.");
    if (!pw.next || pw.next.trim() === "") return setPwError("please enter a new password.");
    if (!pw.confirm || pw.confirm.trim() === "") return setPwError("please confirm your password.");
    if (pw.next !== pw.confirm) return setPwError("passwords don't match.");
    const errors = validatePassword(pw.next);
    if (errors.length > 0) return setPwError(`your password needs ${errors.join(", ")}.`);
    setPwSaving(true);
    try {
      await axios.post(`${API}/auth/change-password`, { currentPassword: pw.current, newPassword: pw.next }, config);
      setPw({ current: "", next: "", confirm: "" });
      toast("Password changed", "ok");
    } catch (err) {
      console.error("Change password failed", err);
      setPwError(err.response?.data?.message || "Failed to change password");
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <AccountSettingsLayout screen="employer-settings" role="Employer" name={companyName} photo={employeeData?.profileImage || logoUrl}
      createdAt={employeeData?.createdAt} token={token} imageLabel="Change logo"
      badge={<Pill tone="green" dot>Hiring on tdc</Pill>}
      description="Manage your company profile and account password.">
      <section className="k-card ps-panel">
        <AccountSettingsHeading icon="briefcase" title="Company details" />
        <Facts rows={[
          ["company name", companyName],
          ["hiring contact", displayName],
          ["email", employeeData?.email],
          ["phone", employeeData?.phone],
          ["city", employeeData?.city],
          ["website", employeeData?.websiteUrl ? <a href={employeeData.websiteUrl} target="_blank" rel="noopener noreferrer">{employeeData.websiteUrl}</a> : null],
          ["jobs posted", stats?.totalJobs ?? "Unavailable"],
          ["hires", stats?.hiredApplications ?? "Unavailable"],
        ]} />
        <div className="k-row">
          <Link className="k-btn secondary sm" to="/company-verification">Company verification</Link>
          <Link className="k-btn secondary sm" to="/reports">Hiring reports</Link>
        </div>
        <div className="k-note ps-support">
          to change your company details, email <a href="mailto:hello@gettdc.pk">hello@gettdc.pk</a>
        </div>
      </section>

      <form className="k-card ps-panel" onSubmit={changePassword} noValidate>
        <AccountSettingsHeading icon="lock" title="Change password" />
        <div className="ps-password">
          <Field label="current password" htmlFor="es-current">
            <Input id="es-current" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label="new password" htmlFor="es-new" hint="at least 8 characters, with a lowercase and an uppercase letter, a number and a special character">
            <Input id="es-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="confirm new password" htmlFor="es-confirm">
            <Input id="es-confirm" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
          {pwError && <div className="k-note bad" role="alert">{pwError}</div>}
          <div>
            <Button type="submit" icon="lock" loading={pwSaving} disabled={pwSaving}>change password</Button>
          </div>
        </div>
      </form>
    </AccountSettingsLayout>
  );
}
