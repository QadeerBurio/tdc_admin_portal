import React, { useRef, useState } from "react";
import axios from "axios";
import { API_BASE } from "../config/api";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadImage } from "../screens/events/eventsApi";
import Ico from "./Ico";
import { Button, PageHeader, toast } from "./kit";
import "./accountSettings.css";

export function AccountSettingsLayout({
  screen, role, description, name, photo, createdAt, badge, token, imageLabel, children,
}) {
  const input = useRef(null);
  const [image, setImage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failedImage, setFailedImage] = useState(null);
  const shown = image || photo;
  const since = createdAt ? new Date(createdAt).toLocaleDateString("en-PK", { month: "long", year: "numeric", timeZone: "Asia/Karachi" }) : "";

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || saving || !token) return;
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      toast("Choose a JPG, PNG, WebP or GIF up to 5 MB", "bad");
      return;
    }
    setSaving(true);
    try {
      const profileImage = await uploadImage(file);
      const response = await axios.post(`${API_BASE}/profile/update-profile`, { profileImage }, { headers: { Authorization: `Bearer ${token}` } });
      setImage(response.data?.user?.profileImage || profileImage);
      setFailedImage(null);
      toast("Profile image updated", "ok");
    } catch (error) {
      toast(error.response?.data?.error || error.message || "Could not update the profile image", "bad");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tdcp k-page ps-page" data-screen={screen}>
      <PageHeader title="Settings" sub={description} />
      <section className="ps-identity" aria-label={`${role} profile`}>
        <div className="ps-avatar">
          {shown && failedImage !== shown ? <img src={shown} alt="" onError={() => setFailedImage(shown)} /> : <span aria-hidden="true">{(name || role).charAt(0).toUpperCase()}</span>}
        </div>
        <div className="ps-identity-main">
          <h2>{name || role}</h2>
          {since && <p>Joined {since}</p>}
          {badge}
        </div>
        <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} hidden onChange={pick} />
        <Button variant="secondary" icon="upload" loading={saving} disabled={!token} onClick={() => input.current?.click()}>{imageLabel}</Button>
      </section>
      <div className="ps-sections">{children}</div>
    </div>
  );
}

export function AccountSettingsHeading({ icon, title, description }) {
  return (
    <div className="ps-heading">
      <Ico kind={icon} tone="yellow" size={38} />
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
    </div>
  );
}
