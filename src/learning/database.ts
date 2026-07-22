export const SCENARIO_PROGRESS_STORE = "scenario-progress";
export const READING_PROGRESS_STORE = "reading-progress";
export const REVIEW_CARDS_STORE = "review-cards";
export const REVIEW_DATE_INDEX = "by-next-review-date";
export const REVIEW_LOGS_STORE = "review-logs";
export const DAILY_SESSIONS_STORE = "daily-sessions";
export const CONTENT_FEEDBACK_STORE = "content-feedback";
export const EXERCISE_ATTEMPTS_STORE = "exercise-attempts";

const DATABASE_NAME = "english-learning-app";
const DATABASE_VERSION = 7;

let databasePromise: Promise<IDBDatabase> | undefined;

export function openDatabase(): Promise<IDBDatabase> {
  if (!("indexedDB" in globalThis)) {
    return Promise.reject(new Error("IndexedDB is unavailable"));
  }

  databasePromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SCENARIO_PROGRESS_STORE)) {
        request.result.createObjectStore(SCENARIO_PROGRESS_STORE, { keyPath: "key" });
      }
      if (!request.result.objectStoreNames.contains(READING_PROGRESS_STORE)) {
        request.result.createObjectStore(READING_PROGRESS_STORE, { keyPath: "key" });
      }

      const reviewCards = request.result.objectStoreNames.contains(REVIEW_CARDS_STORE)
        ? request.transaction!.objectStore(REVIEW_CARDS_STORE)
        : request.result.createObjectStore(REVIEW_CARDS_STORE, { keyPath: "id" });
      if (!reviewCards.indexNames.contains(REVIEW_DATE_INDEX)) {
        reviewCards.createIndex(REVIEW_DATE_INDEX, "nextReviewDate");
      }
      if (!request.result.objectStoreNames.contains(REVIEW_LOGS_STORE)) {
        request.result.createObjectStore(REVIEW_LOGS_STORE, { keyPath: "id" });
      }
      if (!request.result.objectStoreNames.contains(DAILY_SESSIONS_STORE)) {
        request.result.createObjectStore(DAILY_SESSIONS_STORE, { keyPath: "key" });
      }
      if (!request.result.objectStoreNames.contains(CONTENT_FEEDBACK_STORE)) {
        request.result.createObjectStore(CONTENT_FEEDBACK_STORE, { keyPath: "id" });
      }
      if (!request.result.objectStoreNames.contains(EXERCISE_ATTEMPTS_STORE)) {
        request.result.createObjectStore(EXERCISE_ATTEMPTS_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked"));
  });

  return databasePromise;
}

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction was aborted"));
  });
}
