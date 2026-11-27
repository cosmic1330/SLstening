import { Box, Stack, ThemeProvider, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { analysisTheme, semanticTokens } from "../theme";
import LanguageSwitcher from "./LanguageSwitcher";
import Version from "./Version";

export default function AuthScreen({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <ThemeProvider theme={analysisTheme}>
      <Box component="main" sx={{
        height: "100dvh",
        overflowY: "auto",
        display: "flex",
        px: { xs: 3, sm: 6 },
        py: { xs: 3, sm: 6 },
        bgcolor: semanticTokens.analysis.canvas,
        color: "text.primary",
        colorScheme: "dark",
      }}>
        <Stack spacing={3} sx={{ width: "100%", maxWidth: 440, m: "auto" }}>
          <Stack component="header" direction="row" alignItems="center" justifyContent="space-between" gap={2}>
            <Stack direction="row" alignItems="center" gap={2}>
              <Box component="img" src="/icon.png" alt="" sx={{ width: 36, height: 36, objectFit: "contain" }} />
              <Typography sx={{ fontSize: "1.125rem", fontWeight: 750, letterSpacing: "-0.02em" }}>SLstening</Typography>
            </Stack>
            <LanguageSwitcher />
          </Stack>
          <Box component="section" aria-labelledby="auth-screen-title" sx={{
            px: { xs: 4, sm: 7 },
            py: { xs: 5, sm: 7 },
            bgcolor: semanticTokens.analysis.panel,
            border: "1px solid " + semanticTokens.analysis.border,
            borderRadius: "16px",
          }}>
            <Box sx={{ mb: 5 }}>
              <Typography id="auth-screen-title" component="h1" sx={{ fontSize: "1.625rem", fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.025em" }}>
                {title}
              </Typography>
              <Typography color="text.secondary" variant="body2" sx={{ mt: 2 }}>{description}</Typography>
            </Box>
            {children}
          </Box>
          <Version />
        </Stack>
      </Box>
    </ThemeProvider>
  );
}
