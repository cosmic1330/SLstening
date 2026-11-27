import { useTranslation } from "react-i18next";
import AuthScreen from "../../components/AuthScreen";
import Content from "./Content";

export default function Register() {
  const { t } = useTranslation();

  return (
    <AuthScreen title={t("Pages.Register.register")} description={t("Pages.Register.enterCredentials")}>
      <Content />
    </AuthScreen>
  );
}
