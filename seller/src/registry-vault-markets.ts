/**
 * The Vault Markets tool domains of the registry (invest, lend, short and lever on vault items; the order books,
 * options, predictions, receipts, reports and every other Vault Markets surface), split out of registry.ts at the
 * 650-line cap. registry.ts spreads VAULT_MARKETS_TOOL_DOMAINS into TOOL_DOMAINS at the same position, so ALL_TOOLS
 * keeps its order. A new Vault Markets domain is imported here and listed below; toolset-groups.ts still files it.
 */
import { vaultMarketsTools } from './tools/vault-markets.js';
import { vaultMarketsAdlTools } from './tools/vault-markets-adl.js';
import { vaultMarketsAgentTools } from './tools/vault-markets-agent.js';
import { vaultMarketsAlertsHubTools } from './tools/vault-markets-alerts-hub.js';
import { vaultMarketsAnalyticsTools } from './tools/vault-markets-analytics.js';
import { vaultMarketsBullionTools } from './tools/vault-markets-bullion.js';
import { vaultMarketsChannelsTools } from './tools/vault-markets-channels.js';
import { vaultMarketsCreditTools } from './tools/vault-markets-credit.js';
import { vaultMarketsCurvePoolsTools } from './tools/vault-markets-curve-pools.js';
import { vaultMarketsFloorTools } from './tools/vault-markets-floor.js';
import { vaultMarketsFollowsTools } from './tools/vault-markets-follows.js';
import { vaultMarketsGradeToVaultTools } from './tools/vault-markets-grade-to-vault.js';
import { vaultMarketsGradingTools } from './tools/vault-markets-grading.js';
import { vaultMarketsHallTools } from './tools/vault-markets-hall.js';
import { vaultMarketsHealthTools } from './tools/vault-markets-health.js';
import { vaultMarketsHomeTools } from './tools/vault-markets-home.js';
import { vaultMarketsIndexTools } from './tools/vault-markets-index.js';
import { vaultMarketsInstTools } from './tools/vault-markets-inst.js';
import { vaultMarketsJointTodTools } from './tools/vault-markets-joint-tod.js';
import { vaultMarketsLiquidityTools } from './tools/vault-markets-liquidity.js';
import { vaultMarketsMarksTools } from './tools/vault-markets-marks.js';
import { vaultMarketsMissionsTools } from './tools/vault-markets-missions.js';
import { vaultMarketsMmTools } from './tools/vault-markets-mm.js';
import { vaultMarketsModeTools } from './tools/vault-markets-mode.js';
import { vaultMarketsOpsTools } from './tools/vault-markets-ops.js';
import { vaultMarketsOptionsTools } from './tools/vault-markets-options.js';
import { vaultMarketsOptionsMmTools } from './tools/vault-markets-options-mm.js';
import { vaultMarketsOracleDcmTools } from './tools/vault-markets-oracle-dcm.js';
import { vaultMarketsP2pTools } from './tools/vault-markets-p2p.js';
import { vaultMarketsPaperTools } from './tools/vault-markets-paper.js';
import { vaultMarketsPmTools } from './tools/vault-markets-pm.js';
import { vaultMarketsPopReportTools } from './tools/vault-markets-pop-reports.js';
import { vaultMarketsPredictionsTools } from './tools/vault-markets-predictions.js';
import { vaultMarketsPredictionsQ1Tools } from './tools/vault-markets-predictions-q1.js';
import { vaultMarketsPriceWidgetsTools } from './tools/vault-markets-price-widgets.js';
import { vaultMarketsProTools } from './tools/vault-markets-pro.js';
import { vaultMarketsReceiptTokensTools } from './tools/vault-markets-receipt-tokens.js';
import { vaultMarketsReportsTools } from './tools/vault-markets-reports.js';
import { vaultMarketsSetGoalsTools } from './tools/vault-markets-set-goals.js';
import { vaultMarketsSharesTools } from './tools/vault-markets-shares.js';
import { vaultMarketsSocialTools } from './tools/vault-markets-social.js';
import { vaultMarketsStatsTools } from './tools/vault-markets-stats.js';
import { vaultMarketsDepthTools } from './tools/vault-markets-depth.js';
import { vaultMarketsGradingOrdersTools } from './tools/vault-markets-grading-orders.js';
import { vaultMarketsSupplyTools } from './tools/vault-markets-supply.js';
import { vaultMarketsTaxLossTools } from './tools/vault-markets-tax-loss.js';
import { vaultMarketsTitleTools } from './tools/vault-markets-title.js';
import { vaultMarketsUnitStoryTools } from './tools/vault-markets-unit-story.js';
import { vaultMarketsValuationTools } from './tools/vault-markets-valuation.js';
import { vaultMarketsVaultSuggestTools } from './tools/vault-markets-vault-suggest.js';
import { vaultMarketsWidgetTools } from './tools/vault-markets-widget.js';
import { vaultMarketsWorldTools } from './tools/vault-markets-world.js';
import type { ToolDef } from './tools/types.js';

export const VAULT_MARKETS_TOOL_DOMAINS: ToolDef[][] = [
  vaultMarketsTools,
  vaultMarketsProTools,
  vaultMarketsLiquidityTools,
  vaultMarketsCreditTools,
  vaultMarketsAnalyticsTools,
  vaultMarketsOpsTools,
  vaultMarketsGradingTools,
  vaultMarketsSocialTools,
  vaultMarketsChannelsTools,
  vaultMarketsSupplyTools,
  vaultMarketsDepthTools,
  vaultMarketsGradingOrdersTools,
  vaultMarketsStatsTools,
  vaultMarketsIndexTools,
  vaultMarketsTitleTools,
  vaultMarketsInstTools,
  vaultMarketsMmTools,
  vaultMarketsAdlTools,
  vaultMarketsCurvePoolsTools,
  vaultMarketsBullionTools,
  vaultMarketsP2pTools,
  vaultMarketsReceiptTokensTools,
  vaultMarketsMarksTools,
  vaultMarketsPmTools,
  vaultMarketsOracleDcmTools,
  vaultMarketsReportsTools,
  vaultMarketsWorldTools,
  vaultMarketsGradeToVaultTools,
  vaultMarketsHallTools,
  vaultMarketsAgentTools,
  vaultMarketsPaperTools,
  vaultMarketsModeTools,
  vaultMarketsUnitStoryTools,
  vaultMarketsAlertsHubTools,
  vaultMarketsFollowsTools,
  vaultMarketsFloorTools,
  vaultMarketsSetGoalsTools,
  vaultMarketsValuationTools,
  vaultMarketsJointTodTools,
  vaultMarketsMissionsTools,
  vaultMarketsVaultSuggestTools,
  vaultMarketsHealthTools,
  vaultMarketsTaxLossTools,
  vaultMarketsHomeTools,
  vaultMarketsPriceWidgetsTools,
  vaultMarketsPopReportTools,
  vaultMarketsWidgetTools,
  vaultMarketsSharesTools,
  vaultMarketsOptionsTools,
  vaultMarketsOptionsMmTools,
  vaultMarketsPredictionsTools,
  vaultMarketsPredictionsQ1Tools,
];
