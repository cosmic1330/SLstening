import { useTranslation } from "react-i18next";
import AuthScreen from "../../components/AuthScreen";
import Content from "./Content";

export default function Login() {
  const { t } = useTranslation();

  return (
    <AuthScreen title={t("Pages.Login.welcomeBack")} description={t("Pages.Login.enterCredentials")}>
      <Content />
    </AuthScreen>
  );
}
