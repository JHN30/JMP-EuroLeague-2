import { eliminationStageLabel } from "../postseason/eliminationBracket";

export function roundLabel(game, format) {
  const stage = eliminationStageLabel(format, game);
  if (stage) return stage;
  if (game.phaseCode && game.phaseCode !== "RS") {
    return game.phaseName ?? game.phaseCode;
  }
  return game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : game.phaseName);
}
