/** Labelled question pairs that anchor the displayed percentage. Labels say how reusable the old answer would be. */
export type PairLabel = "exact" | "strong" | "partial" | "weak";
export const LABEL_TARGET: Record<PairLabel, number> = { exact: 0.98, strong: 0.89, partial: 0.69, weak: 0.22 };
type Relation = "same" | "firm_wide" | "different";
export type CalibrationPair = { q: string; old: string; answer: string; label: PairLabel; relation?: Relation };
const x = (label: PairLabel, q: string, old: string, answer: string, relation: Relation = "same"): CalibrationPair => ({ q, old, answer, label, relation });

const SELL = "A position is sold when the growth thesis weakens, when valuation is no longer attractive or when a better idea competes for capital.";
const PROCESS = "The process begins with a quantitative screen of the universe, followed by fundamental research using the Oberweis Aperture and a decision by the portfolio manager.";
const RISK = "Risk is managed through position limits, sector ranges and regular review of factor exposure and liquidity.";
const BCP = "The business continuity plan covers loss of premises, loss of systems and loss of staff, and is tested every year.";
const CYBER = "The information security program includes multi-factor authentication, encryption, staff training and penetration testing.";
const TEAM = "The portfolio manager is responsible for final decisions and is supported by analysts who specialize by sector.";
const ETHICS = "The Code of Ethics requires pre-clearance of personal trades and quarterly reporting by all employees.";
const EXEC = "Traders seek best execution by considering price, liquidity and market impact, and review transaction costs every quarter.";
const PROXY = "Proxies are voted in the interest of clients under a written policy, with research from an independent provider.";

export const CALIBRATION_PAIRS: CalibrationPair[] = [
  // Near-identical wording
  x("exact", "Describe the firm's sell discipline.", "Please describe your firm's sell discipline.", SELL),
  x("exact", "Describe your business continuity plan.", "Please describe the firm's business continuity plan.", BCP, "firm_wide"),
  x("exact", "What is your proxy voting policy?", "Describe your proxy voting policy.", PROXY, "firm_wide"),
  x("exact", "Provide an overview of your investment process.", "Provide an overview of the investment process.", PROCESS),
  x("exact", "Describe the firm's code of ethics.", "Describe your Code of Ethics.", ETHICS, "firm_wide"),
  x("exact", "How does the firm seek best execution?", "How do you seek best execution?", EXEC, "firm_wide"),
  x("exact", "Describe your cybersecurity program.", "Please describe your cybersecurity program.", CYBER, "firm_wide"),
  x("exact", "Describe your risk management process.", "Please describe the firm's risk management process.", RISK),
  // Same question, different words
  x("strong", "What would cause you to sell a holding?", "Describe your sell discipline.", SELL),
  x("strong", "Explain the criteria that lead to the sale of a position.", "Describe the firm's sell discipline.", SELL),
  x("strong", "How are investment decisions made for the strategy?", "Describe your investment process from start to finish.", PROCESS),
  x("strong", "Walk us through your stock selection process.", "Describe the investment process.", PROCESS),
  x("strong", "How do you monitor and control portfolio risk?", "Describe your risk management process.", RISK),
  x("strong", "What disaster recovery arrangements are in place?", "Describe your business continuity plan.", BCP, "firm_wide"),
  x("strong", "How is client data protected from unauthorized access?", "Describe your information security program.", CYBER, "firm_wide"),
  x("strong", "Who is responsible for managing the proposed strategy?", "Describe the investment team for the strategy.", TEAM),
  x("strong", "What rules govern personal trading by employees?", "Describe the firm's code of ethics.", ETHICS, "firm_wide"),
  x("strong", "How do you measure execution quality?", "Describe how the firm achieves best execution.", EXEC, "firm_wide"),
  x("strong", "How do you vote proxies on behalf of clients?", "Describe your proxy voting policy and procedures.", PROXY, "firm_wide"),
  x("strong", "How does the firm use soft dollars?", "Describe the firm's soft dollar policy, including Section 28(e).", "The Firm uses client commissions only for eligible research under Section 28(e).", "firm_wide"),
  x("strong", "What is your ownership structure?", "Describe the ownership of the firm.", "The Firm is independent and owned by employees.", "firm_wide"),
  x("strong", "What is the capacity of the strategy?", "At what asset level would you close the strategy?", "Capacity is reviewed every year against liquidity in the universe."),
  x("strong", "How do you integrate ESG factors?", "Describe your approach to responsible investing.", "ESG factors are considered where they are material to growth.", "firm_wide"),
  x("strong", "How are investment professionals compensated?", "Describe the incentive structure for the investment team.", "Compensation combines salary with a bonus tied to long-term results.", "firm_wide"),
  x("strong", "Has the firm been involved in any litigation in the past five years?", "List any legal proceedings against the firm.", "The Firm would describe any litigation here.", "firm_wide"),
  x("strong", "How are trade errors handled?", "Describe your trade error policy.", "Errors are corrected promptly and clients are made whole.", "firm_wide"),
  x("strong", "What is your approach to position sizing?", "Describe the portfolio construction process.", "Positions are sized by conviction, liquidity and risk within portfolio limits."),
  x("strong", "What insurance does the firm carry?", "Describe your errors and omissions insurance coverage.", "The Firm carries E&O insurance, a fidelity bond and cyber coverage.", "firm_wide"),
  // Overlapping, but a reviewer would need to add or rework material
  x("partial", "Describe your sell discipline and expected portfolio turnover.", "Describe your sell discipline.", SELL),
  x("partial", "Describe your risk management process, including stress testing and tracking error targets.", "Describe your risk management process.", RISK),
  x("partial", "Describe the investment team, its turnover over five years and how members are compensated.", "Describe the investment team.", TEAM),
  x("partial", "Describe your cybersecurity program and how you oversee vendors.", "Describe your cybersecurity program.", CYBER, "firm_wide"),
  x("partial", "Describe your best execution policy and your use of soft dollars.", "How do you achieve best execution?", EXEC, "firm_wide"),
  x("partial", "How do you generate ideas and conduct research?", "Describe your investment process.", PROCESS),
  x("partial", "Provide the firm's history and ownership structure.", "Describe the ownership of the firm.", "The Firm is independent and owned by employees.", "firm_wide"),
  x("partial", "What is the capacity of the strategy, and how do you manage liquidity?", "How do you manage liquidity?", "Liquidity is monitored using days to liquidate."),
  x("partial", "Describe your compliance program and the results of the last SEC examination.", "Describe your compliance program.", "The Chief Compliance Officer runs the compliance program and tests it every year.", "firm_wide"),
  x("partial", "Describe portfolio construction, including sector limits and cash.", "How do you construct the portfolio?", "Positions are sized by conviction, liquidity and risk."),
  x("partial", "What is your proposed fee and do you offer most favored nation terms?", "Provide your standard fee schedule.", "The standard fee schedule is available on request."),
  x("partial", "How do you manage currency exposure and emerging markets risk?", "Describe your approach to currency hedging.", "Currency exposure results from stock selection and is not hedged."),
  x("partial", "Describe your portfolio construction process.", "Describe the country and sector limits used when constructing the portfolio.", "Country weights are limited relative to the index.", "different"),
  x("strong", "What is the expected turnover of the strategy?", "What is the typical turnover for the portfolio?", "Turnover varies with market conditions.", "different"),
  x("strong", "What is the capacity of the proposed strategy?", "What is the capacity of the strategy?", "Capacity is reviewed every year.", "different"),
  x("partial", "Describe business continuity and vendor oversight.", "Describe your business continuity plan.", BCP, "firm_wide"),
  x("partial", "Describe your client reporting and the transition process for new accounts.", "Describe your client reporting.", "Clients receive monthly holdings and quarterly commentary.", "firm_wide"),
  x("partial", "Describe your ESG policy and climate risk analysis.", "Describe your approach to ESG.", "ESG factors are considered where they are material.", "firm_wide"),
  // Different questions, some sharing a section or vocabulary
  x("weak", "Describe your sell discipline.", "Describe your proxy voting policy.", PROXY, "firm_wide"),
  x("weak", "What is the firm's insurance coverage?", "Describe the firm's code of ethics.", ETHICS, "firm_wide"),
  x("weak", "Describe your use of artificial intelligence.", "Describe your cybersecurity program.", CYBER, "firm_wide"),
  x("weak", "What is your fee schedule?", "Describe portfolio characteristics of the strategy.", "Characteristics are reported each quarter."),
  x("weak", "Describe succession planning.", "Describe the firm's trade allocation policy.", "Trades are aggregated and allocated pro rata.", "firm_wide"),
  x("weak", "Provide client references.", "Describe your research process.", PROCESS),
  x("weak", "Describe diversity initiatives at the firm.", "Describe the diversification of the portfolio.", "The portfolio is diversified across sectors."),
  x("weak", "Describe your approach to climate risk.", "Describe your risk management process.", RISK),
  x("weak", "List political contributions made by the firm.", "Describe your compliance program.", "The Chief Compliance Officer runs the compliance program.", "firm_wide"),
  x("weak", "What custodians do you work with?", "Describe your trading process.", EXEC, "firm_wide"),
  x("weak", "Is performance GIPS compliant?", "Provide assets under management by strategy.", "Assets are reported at each quarter-end.", "firm_wide"),
  x("weak", "What is the minimum account size?", "How many accounts were gained or lost?", "Account changes are reported each year.", "firm_wide"),
  x("weak", "Describe your onboarding process.", "Describe your investment process.", PROCESS),
  x("weak", "What benchmark do you propose?", "Who are the portfolio managers?", TEAM),
  x("weak", "Describe the firm's ownership.", "Describe your sell discipline.", SELL),
  x("weak", "What is your approach to securities lending?", "Describe your approach to position sizing.", "Positions are sized by conviction."),
  x("weak", "How do you use derivatives?", "How do you use soft dollars?", "Commissions pay for eligible research.", "firm_wide"),
  x("weak", "Describe your business continuity plan.", "Describe your investment philosophy.", "Markets are slow to recognize accelerating growth in small companies."),
];
