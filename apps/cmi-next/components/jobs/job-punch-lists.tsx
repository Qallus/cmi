"use client";

// A job's punch lists. While the job is in Punchlist, checking off the last
// item asks whether to close the job; it never moves by itself.
import { useRouter } from "next/navigation";
import { PunchListPanel } from "@/components/punch/punch-list-panel";
import { confirmAction } from "@/components/ui/confirm-action";
import { sendJson } from "./move-dialogs";

export function JobPunchLists({ jobId, jobName, canClose }: { jobId: string; jobName: string; canClose: boolean }) {
  const router = useRouter();
  async function allDone() {
    if (!(await confirmAction({ title: "Move this job to Closed?", body: `All punch items on ${jobName} are done. Closing the job starts its warranty today.`, confirmLabel: "Move to Closed", cancelLabel: "Not yet" }))) return;
    try {
      await sendJson(`/api/jobs/${jobId}`, "PATCH", { status: "closed" });
      router.push(`/dashboard/jobs/${jobId}/warranty`);
    } catch (e) {
      window.alert((e as Error).message);
    }
  }
  return <PunchListPanel parentType="job" parentId={jobId} parentLabel={jobName} onAllDone={canClose ? () => void allDone() : undefined} />;
}
