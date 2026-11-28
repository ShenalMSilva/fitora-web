import { RecoveryForm } from "@/components/recovery-form";
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  return <RecoveryForm token={typeof params.token === "string" ? params.token : ""} />;
}
