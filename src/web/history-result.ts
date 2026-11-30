import type { TaskResult, TaskRound } from "../core/task-center";

/** Only a persisted round with the exact result identity may describe a historical file. */
export function matchedResultRound(rows: readonly TaskRound[], result: TaskResult, submission?: string) {
  return rows.find(round =>
    (!submission || round.submissionId === submission)
    && round.result?.resultId === result.resultId
    && round.result.resultVersion === result.resultVersion
    && round.result.manifestHash === result.manifestHash,
  );
}

