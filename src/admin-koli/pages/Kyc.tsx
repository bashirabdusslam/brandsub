import type { AdminCtx } from "../ctx";
import { Card, Empty, InfoRow, PageHeader, Soon, StatusPill } from "../ui";

export default function Kyc({ ctx }: { ctx: AdminCtx }) {
  const o = ctx.overview!;
  return <>
    <PageHeader title="KYC Verification" subtitle="Verify your business identity" />
    <Card title="Verification status">
      <Empty icon="shield" tone="indigo" title="Your business is approved" text="BrandSub reviewed and approved your business application. Document upload for full KYC is coming soon.">
        <div style={{ marginTop: 12, display: "flex", gap: 8, justifyContent: "center" }}><StatusPill status="active" label="Application approved" /><Soon>KYC documents soon</Soon></div>
      </Empty>
    </Card>
    <Card title="Business details">
      <InfoRow label="Business name">{o.business_name}</InfoRow>
      <InfoRow label="CAC / RC number"><Soon /></InfoRow>
      <InfoRow label="TIN"><Soon /></InfoRow>
      <InfoRow label="Business address"><Soon /></InfoRow>
      <InfoRow label="CAC document"><Soon /></InfoRow>
      <InfoRow label="Proof of address"><Soon /></InfoRow>
      <InfoRow label="BVN / NIN"><Soon /></InfoRow>
    </Card>
  </>;
}
