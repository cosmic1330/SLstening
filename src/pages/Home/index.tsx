import { Box } from "@mui/material";
import { Outlet } from "react-router";
import { semanticTokens } from "../../theme";
import BottomBar from "./layout/BottomBar";

function Home() {
  return (
    <Box
      sx={{
        height: "100dvh",
        display: "grid",
        gridTemplateAreas: { xs: '"content" "navigation"', md: '"navigation content"' },
        gridTemplateRows: { xs: "minmax(0, 1fr) auto", md: "minmax(0, 1fr)" },
        gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "auto minmax(0, 1fr)" },
        overflow: "hidden",
        bgcolor: semanticTokens.analysis.canvas,
      }}
    >
      <BottomBar />
      <Box
        component="main"
        sx={{ gridArea: "content", overflow: "hidden" }}
      >
        <Outlet />
      </Box>
    </Box>
  );
}
export default Home;
