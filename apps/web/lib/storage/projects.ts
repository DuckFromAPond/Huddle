import * as Y from "yjs";
import { IndexeddbPersistence, clearDocument } from "y-indexeddb";
import { nanoid } from "nanoid";
import {
  applyImport,
  getProjectTitle,
  ImportError,
  initProject,
  isInitialized,
  upgradeSchema,
  isNewerThanApp,
  parseImport,
} from "@/lib/doc/project";
import {
  getProjectSummary,
  markProjectOpened,
  removeProject,
  upsertProject,
} from "@/lib/storage/project-index";
import { getCards } from "@/lib/doc/cards";
import { getColumns } from "@/lib/doc/columns";
import { type Author } from "@/lib/schema";

// BROWSER ONLY. Call these from client components (inside useEffect),
// never during server rendering since IndexedDB does not exist on the server
const DB_PREFIX = "huddle-project-";
const dbName = (id: string) => `${DB_PREFIX}${id}`;

const DEFAULT_INDEX_DEBOUNCE_MS = 300;

let reconciling: Promise<void> | undefined;

export interface OpenOptions {
  /** How long to wait after an edit before updating the dashboard index. */
  indexDebounceMs?: number;
  /** False for background opens (e.g. reconcileIndex) so the project doesn't jump into "recent". */
  markOpened?: boolean;
}

export interface OpenProject {
  id: string;
  doc: Y.Doc;
  /**
   * Whether this project was already stored on this device when it was opened.
   * False for a new id, such as a joiner who has not received the first sync.
   */
  existedLocally: boolean;
  /** Write any pending dashboard-index update now. */
  flushIndex(): void;
  /** Flush, then release IndexedDB and the doc. Always call this on unmount. */
  close(): Promise<void>;
  /** For when a newer Huddle has updated this project. Show it as read-only and ask the user to reload. */
  tooNew: boolean;
}

/**
 * Load a project's doc from IndexedDB and wait for it (whenSynced) before returning,
 * so the board never renders half-loaded data.
 * An unknown id returns an EMPTY doc.
 */
export async function openProject(id: string, options: OpenOptions = {}): Promise<OpenProject> {
  const delay = options.indexDebounceMs ?? DEFAULT_INDEX_DEBOUNCE_MS;
  const doc = new Y.Doc();

  const persistence = new IndexeddbPersistence(dbName(id), doc);
  await persistence.whenSynced;

  const existedLocally = isInitialized(doc);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  // helper func for updating the localStorage
  const writeIndex = (touch = true) => {
    timer = undefined;
    const title = getProjectTitle(doc);
    if (title === undefined) return;

    // set counts for each status
    const counts: Record<string, number> = Object.fromEntries(
      getColumns(doc).map((c) => [c.id, 0]),
    );

    for (const card of getCards(doc)) {
      counts[card.status] = (counts[card.status] ?? 0) + 1;
    }

    // the index is only a cache. If it lost this project, rebuild the entry.
    // as a result, the real last-edit time is gone, so the rebuilt entry counts as updated now.
    upsertProject({ id, title, counts, ...(touch && { updatedAt: Date.now() }) });
  };

  // Attached only AFTER whenSynced, so loading from disk is never counted as an edit
  const onUpdate = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }

    // set timer schedule a writeIndex after a delay
    timer = setTimeout(writeIndex, delay);
  };

  // upgrade schema when for new version of project
  const tooNew = isNewerThanApp(doc);
  if (existedLocally && !tooNew) {
    upgradeSchema(doc);
  }

  // listener to call onUpdate when the doc is updated
  doc.on("update", onUpdate);

  if (existedLocally && !getProjectSummary(id)?.counts) {
    writeIndex(false);
  }

  if (existedLocally && options.markOpened !== false) {
    markProjectOpened(id);
  }

  // callback func to write update to local storage (clear timeout and writeIndex immediately)
  const flushIndex = () => {
    if (timer === undefined) return;

    clearTimeout(timer);
    writeIndex();
  };

  // callback func to write changes and close listener + doc
  const close = async () => {
    if (closed) return;
    closed = true;

    doc.off("update", onUpdate);
    flushIndex();

    // close sync and clean up
    await persistence.destroy();
    doc.destroy();
  };

  return {
    id,
    doc,
    existedLocally,
    tooNew,
    flushIndex,
    close,
  };
}

/** A new project with a new id (the id doubles as the room id). */
export async function createProject(title: string, options?: OpenOptions): Promise<OpenProject> {
  const project = await openProject(nanoid(), options);
  initProject(project.doc, title.trim() || "Untitled");

  project.flushIndex();
  markProjectOpened(project.id);

  return project;
}

/**
 * Import always makes a new project with a new id.
 * It never writes into an existing doc. The file is validated first, so a bad file creates nothing.
 * Accepts the raw file text or an already-parsed value.
 * parse JSON -> parseImport -> applyImport -> new proj
 */
export async function importProject(
  input: unknown,
  by: Author,
  options?: OpenOptions,
): Promise<OpenProject> {
  let raw = input;

  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new ImportError("That file is not valid JSON.");
    }
  }

  const data = parseImport(raw);

  const project = await openProject(nanoid(), options);
  applyImport(project.doc, data, by);

  project.flushIndex();
  markProjectOpened(project.id);

  return project;
}

/** Remove a project from this device. Close it first, or the delete waits for the open connection. */
export async function deleteProject(id: string): Promise<void> {
  removeProject(id);
  await clearDocument(dbName(id));
}

/** List every project id that has an IndexedDB database. */
async function listProjectIds(): Promise<string[]> {
  return (await indexedDB.databases())
    .map((db) => db.name)
    .filter((name): name is string => !!name && name.startsWith(DB_PREFIX))
    .map((name) => name.slice(DB_PREFIX.length));
}

/** Opens and closes a project just to rebuild its list entry (opening writes the entry). */
async function rebuildEntry(id: string) {
  const project = await openProject(id, { markOpened: false });
  await project.close();
}

/** Re-adds projects that exist in IndexedDB but are missing from the project list
 * (the list is a copy that can fall out of sync). */
async function rebuildMissingEntries() {
  if (typeof indexedDB === "undefined" || !("databases" in indexedDB)) return;

  for (const id of await listProjectIds()) {
    if (getProjectSummary(id)) continue;

    try {
      await rebuildEntry(id);
    } catch (err) {
      // one broken database shouldn't stop the others
      // eslint-disable-next-line no-console -- for debugging
      console.warn(`couldn't rebuild index entry for ${id}`, err);
    }
  }
}

export function reconcileIndex(): Promise<void> {
  // one run at a time (strict mode runs effects twice)
  reconciling ??= rebuildMissingEntries()
    // eslint-disable-next-line no-console -- for debugging
    .catch((err) => console.warn("reconcileIndex failed", err))
    .finally(() => {
      reconciling = undefined;
    });
  return reconciling;
}
