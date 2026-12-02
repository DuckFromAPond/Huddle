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
// never during server rendering since IndexedDB does not exist on the server.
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
   * False for a brand-new id, such as a joiner who has not received the first sync.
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
  const doc = new Y.Doc(); // initialize a doc for writing data to storage

  // yjs-indexeddb set up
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

    // update count for each status
    for (const card of getCards(doc)) {
      counts[card.status] = (counts[card.status] ?? 0) + 1;
    }

    // the index is only a cache. If it lost this project, rebuild the entry.
    // the real last-edit time is gone, so the rebuilt entry counts as updated now.
    upsertProject({ id, title, counts, ...(touch && { updatedAt: Date.now() }) });
  };

  // Attached only AFTER whenSynced, so loading from disk is never counted as an edit.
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

  // set listener to call onUpdate when the doc is updated
  doc.on("update", onUpdate);

  // The index is only a cache. If it lost this project, rebuild the entry.
  if (existedLocally && !getProjectSummary(id)?.counts) {
    writeIndex(false);
  }

  if (existedLocally && options.markOpened !== false) {
    markProjectOpened(id);
  }

  // callback func to write update to local storage
  const flushIndex = () => {
    if (timer === undefined) return;

    // clear timeout and just write immediately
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
    // data
    id,
    doc,
    existedLocally,
    tooNew,
    // callback functions
    flushIndex,
    close,
  };
}

/** A brand-new project with a new id (the id doubles as the room id). */
export async function createProject(title: string, options?: OpenOptions): Promise<OpenProject> {
  // initialize a new project
  const project = await openProject(nanoid(), options);
  initProject(project.doc, title.trim() || "Untitled");

  // write changes & updates
  project.flushIndex();
  markProjectOpened(project.id);

  return project;
}

/**
 * Import always makes a NEW project with a NEW id.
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
  // read JSON before applying import
  const data = parseImport(raw);

  // start a new proj & apply import
  const project = await openProject(nanoid(), options);
  applyImport(project.doc, data, by);

  // write changes & updates
  project.flushIndex();
  markProjectOpened(project.id);

  return project;
}

/** Remove a project from this device. Close it first, or the delete waits for the open connection. */
export async function deleteProject(id: string): Promise<void> {
  removeProject(id);
  await clearDocument(dbName(id));
}

/**
 * The index is only a cache and can lose entries (cross-tab write race, cleared storage).
 * Rebuild an entry for every project that exists in IndexedDB but is missing from the index.
 */
export function reconcileIndex(): Promise<void> {
  // one run at a time (strict mode runs effects twice)
  reconciling ??= (async () => {
    if (typeof indexedDB === "undefined" || !("databases" in indexedDB)) return;

    const ids = (await indexedDB.databases())
      .map((db) => db.name)
      .filter((name): name is string => !!name && name.startsWith(DB_PREFIX))
      .map((name) => name.slice(DB_PREFIX.length));

    for (const id of ids) {
      if (getProjectSummary(id)) continue;

      try {
        // openProject rebuilds the missing entry itself (writeIndex(false) when there are no counts);
        // an uninitialized database writes nothing and is just closed again
        const project = await openProject(id, { markOpened: false });
        await project.close();
      } catch {
        // one broken database shouldn't stop the others
      }
    }
  })()
    .catch(() => {})
    .finally(() => {
      reconciling = undefined;
    });

  return reconciling;
}
