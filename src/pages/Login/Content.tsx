import { Alert, Button, Checkbox, Divider, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { authErrorKey } from "../../auth/errors";
import { intendedDestination } from "../../auth/navigation";
import { rememberedEmail, removeLegacyPasswordStorage, saveRememberedEmail } from "../../auth/service";
import GoogleOauthButton from "../../components/GoogleOauthButton";
import { useUser } from "../../context/UserContext";
import { supabase } from "../../supabase";

export default function Content() {
  const { t } = useTranslation();
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const { oauthCallbackStatus, initError, retrySessionInitialization } = useUser();

  useEffect(() => {
    removeLegacyPasswordStorage();
  }, []);

  useEffect(() => {
    if (oauthCallbackStatus === "error") setErrorMsg(t("Pages.Auth.errors.oauthFailed"));
  }, [oauthCallbackStatus, t]);

  const signIn = async () => {
    setErrorMsg("");
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        setErrorMsg(t("Pages.Auth.errors." + authErrorKey(error)));
      } else if (!data.session?.user) {
        setErrorMsg(t("Pages.Auth.errors.sessionUnavailable"));
      } else {
        saveRememberedEmail(remember, email);
        const alwaysOnTop = localStorage.getItem("slitenting-alwaysOnTop") === "true";
        if ("__TAURI_INTERNALS__" in window) await getCurrentWindow().setAlwaysOnTop(alwaysOnTop);
        navigate(intendedDestination(location.state), { replace: true });
      }
    } catch (error) {
      setErrorMsg(t("Pages.Auth.errors." + authErrorKey(error)));
    }
    setLoading(false);
  };

  return (
    <Stack spacing={4}>
      <Stack component="form" spacing={3} aria-busy={loading} onSubmit={(event) => {
        event.preventDefault();
        void signIn();
      }}>
        {initError && (
          <Alert severity="warning" action={<Button color="inherit" size="small" onClick={retrySessionInitialization}>{t("Pages.Auth.retry")}</Button>}>
            {t("Pages.Auth.sessionInitError")}
          </Alert>
        )}
        {errorMsg && <Alert severity="error" onClose={() => setErrorMsg("")}>{errorMsg}</Alert>}
        <TextField fullWidth required name="email" type="email" autoComplete="username" label={t("Pages.Login.email")} value={email} onChange={(event) => setEmail(event.target.value)} />
        <TextField fullWidth required name="password" type="password" autoComplete="current-password" label={t("Pages.Login.password")} value={password} onChange={(event) => setPassword(event.target.value)} />
        <Stack spacing={0.5}>
          <FormControlLabel
            sx={{ alignSelf: "flex-start" }}
            label={t("Pages.Login.rememberMe")}
            control={
              <Checkbox
                checked={remember}
                size="small"
                onChange={(event) => {
                  setRemember(event.target.checked);
                  if (!event.target.checked) saveRememberedEmail(false, email);
                }}
              />
            }
          />
          <Typography variant="caption" color="text.secondary">{t("Pages.Login.rememberEmailHint")}</Typography>
        </Stack>
        <Button type="submit" variant="contained" disableElevation disabled={loading || !email || !password} sx={{ minHeight: 44, textTransform: "none", fontWeight: 750 }}>
          {loading ? t("Pages.Login.signingIn") : t("Pages.Login.signIn")}
        </Button>
      </Stack>

      <Divider><Typography variant="caption" color="text.secondary">{t("Pages.Login.or")}</Typography></Divider>
      <GoogleOauthButton callbackStatus={oauthCallbackStatus} onError={(key) => setErrorMsg(t("Pages.Auth.errors." + key))} />
      <Button disabled={loading} onClick={() => navigate("/auth/register", { state: location.state })} sx={{ minHeight: 40, textTransform: "none" }}>
        {t("Pages.Login.register")}
      </Button>
    </Stack>
  );
}
