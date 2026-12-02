export function shouldOpenFirstEditSaveDetails(args: {
  editedProjectId: string | null;
  latestProjectId: string;
  latestFileName: string;
  latestContent: string;
  savedFileName: string;
  savedContent: string;
  alreadySeen: boolean;
}): boolean {
  return !args.alreadySeen
    && args.editedProjectId !== null
    && args.editedProjectId === args.latestProjectId
    && args.savedFileName === args.latestFileName
    && args.savedContent === args.latestContent;
}

export function describeSaveError(error: unknown): string {
  const errorName = typeof error === "object" && error !== null && "name" in error && typeof error.name === "string" ? error.name : "";
  const errorMessage = typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
    ? error.message
    : typeof error === "string" ? error : "";
  const reason = `${errorName} ${errorMessage}`.toLowerCase();

  if (/quota|storage.{0,20}(full|limit)/.test(reason)) {
    return "Browser storage is full. Free up space and try saving again.";
  }
  if (/securityerror|notallowederror|permission|blocked|denied/.test(reason)) {
    return "Your browser blocked access to local storage. Check this site's storage permissions and try again.";
  }
  if (/invalidstateerror|aborterror|indexeddbbackend is not open|storage backend is not available|storage became unavailable/.test(reason)) {
    return "Browser storage became unavailable during the save. Check your browser storage settings and try again.";
  }
  return "An error prevented saving your latest changes.";
}
