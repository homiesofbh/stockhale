import "./env";
import { runReadOnlyTransaction, queryMany } from "@/lib/dal/db-helpers";
import { loadWorkspaceStore, type WorkspaceRow } from "@/lib/dal/workspace.repository";
import { auditReportTables } from "@/lib/stockwell/report-audit";

async function main() {
  const through = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  await runReadOnlyTransaction(async () => {
    const workspaces = await queryMany<Pick<WorkspaceRow, "id" | "revision" | "store" | "records_ready"> & { id: string }>(
      "SELECT id,revision,store,records_ready FROM workspaces ORDER BY id",
    );
    let index = 0;
    for (const row of workspaces) {
      const store = await loadWorkspaceStore(row as WorkspaceRow);
      const result = auditReportTables(store, through);
      console.log(JSON.stringify({ workspace: ++index, revision: row.revision, through, ...result }));
      if (result.issues.length) process.exitCode = 1;
    }
    console.log(JSON.stringify({ status: process.exitCode ? "issues" : "passed", workspaces: workspaces.length, through }));
  });
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Report audit failed");
  process.exitCode = 1;
});
