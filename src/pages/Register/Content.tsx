import { Alert, Button, Divider, Stack, TextField } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { authErrorKey } from "../../auth/errors";
import { intendedDestination } from "../../auth/navigation";
import { supabase } from "../../supabase";

export default function Content() {
  const { t } = useTranslation();
  const [errorMsg, setErrorMsg] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmationNeeded, setConfirmationNeeded] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const signUp = async () => {
    if (password !== confirmPassword) {
      setErrorMsg(t("Pages.Register.passwordMismatch"));
      return;
    }
    setErrorMsg("");
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email, password });

      if (error) {
        setErrorMsg(t("Pages.Auth.errors." + authErrorKey(error)));
      } else if (data.session) {
        navigate(intendedDestination(location.state), { replace: true });
      } else {
        setConfirmationNeeded(true);
      }
    } catch (error) {
      setErrorMsg(t("Pages.Auth.errors." + authErrorKey(error)));
    }
    setLoading(false);
  };

  return (
    <Stack spacing={4}>
      {confirmationNeeded ? (
        <Alert severity="success" role="status">{t("Pages.Register.checkEmail")}</Alert>
      ) : (
        <Stack component="form" spacing={3} aria-busy={loading} onSubmit={(event) => {
          event.preventDefault();
          void signUp();
        }}>
          {errorMsg && <Alert severity="error" onClose={() => setErrorMsg("")}>{errorMsg}</Alert>}
          <TextField fullWidth required name="email" type="email" autoComplete="email" label={t("Pages.Register.email")} value={email} onChange={(event) => setEmail(event.target.value)} />
          <TextField fullWidth required name="password" type="password" autoComplete="new-password" label={t("Pages.Register.password")} value={password} onChange={(event) => setPassword(event.target.value)} />
          <TextField fullWidth required name="confirmPassword" type="password" autoComplete="new-password" label={t("Pages.Register.confirmPassword")} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          <Button type="submit" variant="contained" disableElevation disabled={loading || !email || !password || !confirmPassword} sx={{ minHeight: 44, textTransform: "none", fontWeight: 750 }}>
            {loading ? t("Pages.Register.registering") : t("Pages.Register.register")}
          </Button>
        </Stack>
      )}

      <Divider />
      <Button disabled={loading} onClick={() => navigate("/auth/login", { state: location.state })} sx={{ minHeight: 40, textTransform: "none" }}>
        {t("Pages.Register.haveAccount")}
      </Button>
    </Stack>
  );
}
