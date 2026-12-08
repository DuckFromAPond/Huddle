import type * as Y from "yjs";
import { exportProject, getProjectTitle } from "@/lib/doc/project";

/** Downloads the project as `<title>.huddle.json`. Browser only. */
export function downloadProject(doc: Y.Doc): void {
  const slug =
    (getProjectTitle(doc) ?? "project")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project";
  const blob = new Blob([JSON.stringify(exportProject(doc), null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.huddle.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // give the download a moment to start
}
