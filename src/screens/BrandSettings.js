// Brand settings (design/portal/BrSettings): read-only brand details from auth/me, and the profile image.
// Brand details change through the tdc team; the only write here is POST /api/profile/update-profile { profileImage }.
import React, { useContext } from "react";
import { Navigate, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { AccountSettingsLayout, AccountSettingsHeading } from "../portal/AccountSettingsLayout";
import { Button, Facts, Pill } from "../portal/kit";
import OnlineStoreCard from "../portal/OnlineStoreCard";
import useFlagsMe from "../portal/useFlagsMe";
import "./styles/BrandPortal.css";

const APPROVAL = {
  approved: ["green", "approved and live"],
  pending: ["yellow", "waiting for approval"],
  rejected: ["red", "not approved"],
  draft: ["sand", "draft"],
};

// feat/store-connect: with storeConnectV1 the online store lives on its own page (and WooCommerce's approval page,
// which returns to /settings?store=woocommerce, is sent on there)
function StoreConnectPointer() {
  const navigate = useNavigate();
  return (
    <section className="k-card ps-panel" aria-label="online store">
      <AccountSettingsHeading icon="store" title="Online store" description="Connect Shopify, WooCommerce or your own website." />
      <Button variant="secondary" onClick={() => navigate("/store-connect")}>Open Store Connect</Button>
    </section>
  );
}

export default function BrandSettings() {
  const storeConnectOn = !!useFlagsMe()?.storeConnectV1;
  const location = useLocation();
  const { token } = useContext(AuthContext);
  const { brandData, brandName, displayName, logoUrl } = useOutletContext() || {};
  // back from WooCommerce's approval page with Store Connect on: its page shows the result
  if (storeConnectOn && new URLSearchParams(location.search).get("store")) return <Navigate to={`/store-connect${location.search}`} replace />;

  const [tone, label] = APPROVAL[brandData?.brandApprovalStatus] || [];

  return (
    <AccountSettingsLayout screen="brand-settings" role="Brand" name={brandName} photo={brandData?.profileImage || logoUrl}
      createdAt={brandData?.createdAt} token={token} imageLabel="Change profile image"
      badge={label && <Pill tone={tone} dot>{label}</Pill>}
      description="Manage your profile image and online store.">
      <section className="k-card ps-panel">
        <AccountSettingsHeading icon="store" title="Brand details" />
        <Facts rows={[
          ["brand name", brandName],
          ["contact person", displayName],
          ["email", brandData?.email],
          ["phone", brandData?.phone],
          ["city", brandData?.city],
          ["category", brandData?.category],
          ["address", brandData?.address],
          ["instagram or website", brandData?.instagram || brandData?.websiteUrl],
        ]} />
        <div className="k-note ps-support">
          to change your brand details, email <a href="mailto:hello@gettdc.pk">hello@gettdc.pk</a>
        </div>
      </section>
      {storeConnectOn ? <StoreConnectPointer /> : <OnlineStoreCard />}
    </AccountSettingsLayout>
  );
}
