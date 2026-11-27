import { Box, Typography, useMediaQuery, useTheme } from "@mui/material";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentClientActivity } from "../../../account/native";
import { drawOfficeDesktops, drawOfficeRoom, type OfficePoint, type OfficeRoom } from "./officeArtwork";

export const OFFICE_DESKS = 8;
const WALK_SECONDS = 0.85;

const wideRoom: OfficeRoom = {
  width: 480,
  height: 242,
  desks: [82, 169].flatMap((y) => [48, 115, 205, 272].map((x): OfficePoint => [x, y])),
  seats: [94, 173].flatMap((y) => [349, 380, 411, 442].map((x): OfficePoint => [x, y])),
  lounge: [329, 47, 136, 149],
  exit: [448, 231],
};

const narrowRoom: OfficeRoom = {
  width: 240,
  height: 401,
  desks: [75, 137, 199, 261].flatMap((y) => [66, 166].map((x): OfficePoint => [x, y])),
  seats: [326, 369].flatMap((y) => [38, 92, 146, 200].map((x): OfficePoint => [x, y])),
  lounge: [12, 291, 216, 91],
  exit: [207, 393],
};

const outfits = [
  ["#70b9d4", "#2a273d", "#f3b290"],
  ["#b88ce2", "#784439", "#f3c5a4"],
  ["#e1a373", "#30232d", "#bf805d"],
  ["#73bb9c", "#deb875", "#efa881"],
] as const;

function RoomArtwork({ room, foreground = false }: { room: OfficeRoom; foreground?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    if (foreground) drawOfficeDesktops(context, room);
    else drawOfficeRoom(context, room);
  }, [foreground, room]);

  return <canvas ref={canvas} aria-hidden="true" width={room.width} height={room.height}
    style={{
      display: "block", width: "100%", height: "auto", imageRendering: "pixelated",
      ...(foreground && { position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none" }),
    }} />;
}

function ActorSprite({ index, walking, working, seated }: { index: number; walking: boolean; working: boolean; seated: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const [shirt, hair, skin] = outfits[index % outfits.length];
    const rect = (x: number, y: number, width: number, height: number, color: string) => {
      context.fillStyle = color;
      context.fillRect(x, y, width, height);
    };
    let frame = 0;
    const paint = () => {
      context.clearRect(0, 0, 24, 32);
      rect(4, 30, 16, 2, "#252b34");
      const leftFoot = walking && frame ? 27 : 29;
      const rightFoot = walking && !frame ? 27 : 29;
      rect(6, seated ? 27 : 25, 5, seated ? 3 : leftFoot - 24, "#303745");
      rect(13, seated ? 27 : 25, 5, seated ? 3 : rightFoot - 24, "#303745");
      rect(5, leftFoot, 6, 2, "#282d39");
      rect(13, rightFoot, 6, 2, "#282d39");
      context.save();
      if (seated) context.translate(0, 2);
      rect(4, 19, 16, 7, "#343746");
      rect(5, 18, 14, 8, shirt);
      rect(6, 25, 12, 2, "#4c4659");
      rect(3, working && frame ? 18 : 21, 4, 5, skin);
      rect(17, working && !frame ? 18 : 21, 4, 5, skin);
      rect(10, 15, 5, 5, skin);
      rect(7, 2, 10, 3, hair);
      rect(5, 4, 14, 11, hair);
      rect(7, 7, 11, 9, skin);
      rect(7, 7, index % 2 ? 7 : 3, 2, hair);
      rect(16, 8, 2, 6, "#b78068");
      rect(9, 11, 1, 2, "#2f2732");
      rect(14, 11, 1, 2, "#2f2732");
      rect(11, 14, 3, 1, "#ad765f");
      context.restore();
    };
    paint();
    if (!walking && !working) return;
    const interval = window.setInterval(() => { frame ^= 1; paint(); }, walking ? 110 : 280);
    return () => window.clearInterval(interval);
  }, [index, seated, walking, working]);
  return <canvas aria-hidden="true" width={24} height={32} ref={canvas}
    style={{ display: "block", width: "100%", height: "auto", imageRendering: "pixelated" }} />;
}

export interface OfficeOccupant {
  client: AgentClientActivity;
  seat: number;
  name: string;
  shortName: string;
  number: number | undefined;
}

function OfficeActor({ occupant, room, highlighted, message, manual, onSelect }: {
  occupant: OfficeOccupant;
  room: OfficeRoom;
  highlighted: boolean;
  message?: string;
  manual: boolean;
  onSelect: () => void;
}) {
  const { client, seat, name, shortName, number } = occupant;
  const { t } = useTranslation();
  const working = client.runningCount > 0;
  const resting = !working;
  const inRoom = useIsPresent();
  const reducedMotion = useReducedMotion();
  const [walking, setWalking] = useState(false);
  const seatedAtDesk = inRoom && !resting && !walking;
  const [x, y] = resting ? room.seats[seat] : room.desks[seat];
  const opensRight = (resting ? x : x + 15) < room.width / 2;
  const bubbleAbove = y > room.height / 2;
  const left = (value: number) => `${value / room.width * 100}%`;
  const top = (value: number) => `${value / room.height * 100}%`;
  const duration = reducedMotion ? 0 : WALK_SECONDS;

  return (
    <motion.div
      initial={false}
      animate={{ left: left(resting ? x : x + 15), top: top(resting ? y : y + 7), opacity: 1 }}
      exit={{
        left: left(room.exit[0]), top: top(room.exit[1]), opacity: [1, 1, 0],
        transition: { duration, ease: "linear", opacity: { duration, times: [0, 0.84, 1] } },
      }}
      transition={{ duration, ease: "linear" }}
      onAnimationStart={() => setWalking(true)}
      onAnimationComplete={() => setWalking(false)}
      style={{
        position: "absolute",
        width: left(24),
        transform: "translate(-50%, -100%)",
        zIndex: seatedAtDesk ? 1 : highlighted && inRoom ? 4 : 3,
        pointerEvents: inRoom ? "auto" : "none",
      }}
    >
      <Box
        component="button"
        type="button"
        tabIndex={inRoom ? 0 : -1}
        aria-hidden={!inRoom || undefined}
        aria-label={name}
        aria-description={t(resting ? "mcp.office.idle" : "mcp.office.working")}
        aria-pressed={highlighted}
        onClick={onSelect}
        title={name}
        sx={{
          display: "block", width: "100%", p: 0, cursor: "pointer", border: 0, bgcolor: "transparent",
          "&:focus-visible": { outline: "2px solid #a9f1d1", outlineOffset: 2 },
          filter: highlighted ? "drop-shadow(0 1px 2px #a9c8a3)" : undefined,
        }}
      >
        <ActorSprite
          index={seat}
          seated={resting && inRoom && !walking}
          walking={!reducedMotion && (walking || !inRoom)}
          working={!reducedMotion && working && inRoom}
        />
        <Box component="span" aria-hidden="true" sx={{
          position: "absolute", bottom: "calc(100% + 2px)",
          left: "50%", transform: "translateX(-50%)",
          display: "flex", gap: 0.5, width: "max-content", maxWidth: room === narrowRoom ? "210%" : resting ? "125%" : "240%",
          px: 0.5, borderRadius: "4px", border: "1px solid",
          borderColor: highlighted ? "#a9c8a3" : "#617078",
          bgcolor: highlighted ? "#283c37" : "#19262d",
          color: "#f4f2e9", fontSize: "0.6875rem", fontWeight: 750, lineHeight: 1.25,
        }}>
          <Box component="span" sx={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{shortName}</Box>
          {number !== undefined && <Box component="span" sx={{ flexShrink: 0, color: "#bddfc8", fontVariantNumeric: "tabular-nums" }}>{number}</Box>}
        </Box>
      </Box>
      {highlighted && inRoom && (manual || !walking) && message && (
        <Box role="status" sx={{
          position: "absolute",
          ...(bubbleAbove ? { bottom: "calc(100% + 25px)" } : { top: "calc(100% + 16px)" }),
          ...(opensRight ? { left: 0 } : { right: 0 }),
          width: "max-content", maxWidth: { xs: "min(160px, calc(50vw - 24px))", sm: 190 },
          p: 1.5, borderRadius: 1, color: "#142c2a", overflowWrap: "anywhere",
          bgcolor: resting && client.lastTask?.succeeded === false ? "#ffe1bc" : "#e6edda",
          boxShadow: "0 3px #101d27", pointerEvents: "none",
          "&::after": {
            content: '""', position: "absolute",
            ...(bubbleAbove ? { top: "100%" } : { bottom: "100%", transform: "scaleY(-1)" }),
            ...(opensRight ? { left: 8 } : { right: 8 }),
            width: 9, height: 7, bgcolor: "inherit", clipPath: "polygon(0 0, 100% 0, 100% 45%, 55% 45%, 55% 100%, 0 100%)",
          },
        }}>
          <Typography component="span" variant="caption" sx={{ display: "block", fontWeight: 750, lineHeight: 1.35 }}>{message}</Typography>
        </Box>
      )}
    </motion.div>
  );
}

export default function OfficeScene({ occupants, selectedId, message, manual, onSelect }: {
  occupants: OfficeOccupant[];
  selectedId: string | undefined;
  message: string | undefined;
  manual: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("sm"));
  const room = compact ? narrowRoom : wideRoom;
  const [x, y, loungeWidth] = room.lounge;
  return (
    <Box component="section" aria-label={t("mcp.office.room")} sx={{ position: "relative", bgcolor: "#1c2731", isolation: "isolate" }}>
      <RoomArtwork room={room} />
      <RoomArtwork room={room} foreground />
      <Typography variant="caption" sx={{ position: "absolute", top: `${45 / room.height * 100}%`, left: 14, color: "#f4dfc6", fontWeight: 750, pointerEvents: "none" }}>
        {t("mcp.office.desks")}
      </Typography>
      <Typography aria-hidden="true" variant="caption" sx={{ position: "absolute", top: `${(y + 4) / room.height * 100}%`, right: `${(room.width - x - loungeWidth + 6) / room.width * 100}%`, color: "#ead6b8", fontWeight: 750, pointerEvents: "none" }}>
        {t("mcp.office.lounge")}
      </Typography>
      <Typography aria-hidden="true" variant="caption" sx={{ position: "absolute", bottom: 3, right: 5, color: "#ead6b8", fontWeight: 750, pointerEvents: "none" }}>
        {t("mcp.office.exit")}
      </Typography>
      <AnimatePresence>
        {occupants.map((occupant) => (
          <OfficeActor
            key={occupant.client.id}
            occupant={occupant}
            room={room}
            highlighted={occupant.client.id === selectedId}
            message={occupant.client.id === selectedId ? message : undefined}
            manual={manual}
            onSelect={() => onSelect(occupant.client.id)}
          />
        ))}
      </AnimatePresence>
    </Box>
  );
}
