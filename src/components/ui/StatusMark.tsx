import type { DealStatus } from "@/lib/deals";
import { Chip } from "./Chip";
import { Stamp } from "./Stamp";

export function StatusMark({ status }: { status: DealStatus }) {
  return status.kind === "stamp" ? <Stamp label={status.label} /> : <Chip kind={status.kind}>{status.label}</Chip>;
}
