import { Typography } from "@mui/material";
import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { reportHandledError } from "../diagnostics";


export default function Version() {
  const [tauriVersion, setTauriVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    getVersion().then(setTauriVersion).catch((error) => {
      reportHandledError("app_version_read", error, "APP_VERSION_READ_FAILED");
    });
  }, []);

  return tauriVersion ? <Typography variant="caption" color="text.secondary" textAlign="right">v{tauriVersion}</Typography> : null;
}
