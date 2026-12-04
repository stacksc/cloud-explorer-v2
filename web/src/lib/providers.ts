export interface ProviderMeta {
  short: string;
  label: string;
  color: string;
  tagline: string;
}

export const PROVIDER_META: Record<string, ProviderMeta> = {
  aws: { short: "AWS", label: "AWS", color: "#FF9900", tagline: "aws cli v2" },
  az: { short: "AZ", label: "Azure", color: "#0A84FF", tagline: "azure cli" },
  gcloud: { short: "GC", label: "Google Cloud", color: "#34A853", tagline: "gcloud sdk" },
  oci: { short: "OCI", label: "Oracle Cloud", color: "#E5484D", tagline: "oci cli" },
  aliyun: { short: "ALI", label: "Alibaba Cloud", color: "#A855F7", tagline: "aliyun cli" },
  ibmcloud: { short: "IBM", label: "IBM Cloud", color: "#06B6D4", tagline: "ibmcloud cli" },
  ovhai: { short: "OVH", label: "OVHcloud AI", color: "#6366F1", tagline: "ovhai cli" },
};

export const meta = (id: string): ProviderMeta =>
  PROVIDER_META[id] ?? { short: id.slice(0, 3).toUpperCase(), label: id, color: "#71717a", tagline: id };
