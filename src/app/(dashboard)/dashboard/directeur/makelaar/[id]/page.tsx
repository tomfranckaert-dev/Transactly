import { redirect } from "next/navigation";

/** Old per-agent page (fake team). A makelaar's deals now live in the Pipeline with the makelaar filter. */
export default function MakelaarPage({ params }: { params: { id: string } }) {
  redirect(`/dashboard?makelaar=${encodeURIComponent(params.id)}`);
}
