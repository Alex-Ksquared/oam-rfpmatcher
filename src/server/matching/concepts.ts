/**
 * RFP vocabulary shared by the local embedder and the demo reranker. Each concept folds the many ways
 * questionnaires ask about one topic. Concepts in the same family are related but not the same question.
 */
type Concept = { id: string; name: string; family: string; pattern: RegExp };
const c = (id: string, family: string, name: string, pattern: RegExp): Concept => ({ id, name, family, pattern });

export const CONCEPTS: Concept[] = [
  c("firm_history", "firm", "firm history and background", /\b(?:history of (?:the|your) (?:firm|organi[sz]ation|company)|(?:firm|company|organi[sz]ation)(?:'s)? (?:history|background)|when was (?:the|your) firm|year (?:the firm was )?founded|founding|brief (?:history|overview|description) of (?:the|your)? ?(?:firm|organi[sz]ation|company)|(?:overview|summary|profile) of (?:the|your) (?:firm|organi[sz]ation|company))\b/i),
  c("firm_identity", "firm", "legal name and locations", /\b(?:legal name|headquarter\w*|office locations?|(?:other|branch) offices|locations? of (?:all |your )?offices?|principal place of business|address of the firm|registered address)\b/i),
  c("ownership", "firm", "ownership structure", /\b(?:owner(?:s|ship)?|equity (?:stake|interest)s?|shareholders?|parent compan(?:y|ies)|affiliat\w+|employee[- ]owned|legal structure)\b/i),
  c("org_change", "firm", "organizational changes", /\b(?:changes? (?:in|to) (?:the |your )?(?:ownership|organi[sz]ation\w*|structure|firm)|material changes?|acqui(?:red|sition)|merger|change (?:of|in) control|organi[sz]ational changes?)\b/i),
  c("succession", "people", "succession and key-person planning", /\b(?:succession|key[- ]person|unexpected(?:ly)? (?:departure|unavailable)|loss of (?:a )?key)\b/i),
  c("lines_of_business", "firm", "lines of business", /\b(?:lines? of business|other (?:business|products?|services?) (?:activities|offered)|types? of business)\b/i),
  c("headcount", "people", "staffing levels", /\b(?:headcount|number of (?:employees|staff|professionals|investment professionals|personnel)|how many (?:employees|people|staff|investment professionals|professionals)|personnel by function|staff(?:ing)? (?:levels|by)|total employees|breakdown of (?:personnel|staff|employees)|employees by)\b/i),
  c("turnover_staff", "people", "staff turnover", /\b(?:(?:personnel|staff|employee|professional|team) (?:turnover|departures|changes)|departures?|(?:joined|left|departed) (?:or left |or departed )?the (?:firm|team)|hired or departed|additions? (?:to|and)|turnover (?:of|among|in) (?:the )?(?:staff|personnel|investment (?:team|professionals)))\b/i),
  c("team", "people", "investment team structure", /\b(?:investment team|portfolio management team|key (?:investment )?(?:professionals|personnel)|team (?:structure|members|responsible)|who (?:is|are) (?:the )?(?:primarily )?responsible|roles? and responsibilit\w+|portfolio managers?)\b/i),
  c("biographies", "people", "biographies", /\b(?:biograph\w+|\bbios?\b|resum[eé]s?|years of (?:industry )?experience|professional designations?|qualifications of (?:the |your |key )*(?:team|staff|investment|personnel|professionals|individuals))\b/i),
  c("compensation", "people", "compensation and incentives", /\b(?:compensat\w+|incentive\w*|bonus\w*|remunerat\w+|how are .{0,40}paid|pay structure|retain(?:ing|ed)? (?:key )?(?:talent|staff|professionals|personnel)|retention)\b/i),
  c("philosophy", "process", "investment philosophy", /\b(?:investment philosophy|philosoph\w+|market inefficienc\w+|investment beliefs?|exploit\w* inefficienc\w+|source of (?:alpha|excess return)|why .{0,40}inefficien\w+)\b/i),
  c("process", "process", "investment process", /\b(?:investment process|stock[- ]selection process|decision[- ]making process|security selection|stock selection|select(?:s|ing)? (?:stocks|securities|investments)|how (?:are )?(?:investment )?decisions (?:are )?made|investment approach)\b/i),
  c("aperture", "process", "Oberweis Aperture", /\baperture\b/i),
  c("idea_generation", "process", "idea generation", /\b(?:idea generation|generat\w+ (?:new |investment )*ideas|source (?:new )?(?:investment )?ideas|screen(?:s|ing)?|investment universe|opportunity set|narrow(?:ed|ing)? the universe)\b/i),
  c("research", "process", "fundamental research", /\b(?:research (?:process|capabilit\w+|effort|resources|function|coverage|methods?)|fundamental research|(?:conduct\w*|perform\w*|carry out) (?:\w+ )?research|(?:company|management) (?:visits|meetings)|internal(?:ly)? (?:generated )?research|external research|third[- ]party research|sources? of (?:primary |investment )?(?:research|information)|earnings estimates)\b/i),
  c("valuation", "process", "valuation discipline", /\b(?:valuation (?:discipline|method\w*|criteria|metrics?|process|tools)|PEG|price[- ]to[- ]earnings|value (?:a )?compan(?:y|ies)|how .{0,40}undervalued)\b/i),
  c("sell_discipline", "process", "sell discipline", /\b(?:sell discipline|sell (?:decision|criteria|process|strategy)|(?:to|you|we|the firm|managers?) sell (?:a |an |out of )?(?:holding|position|stock|security|securities|investment)?|(?:decision|reasons?|criteria|triggers?) (?:to|for|that (?:lead|cause)\w*).{0,40}\bs(?:ell(?:ing)?|ale)|when (?:do|does|would|will) .{0,40}\bsell|sale of (?:a )?(?:position|holding|security|stock)|exit (?:a )?(?:position|holding)|eliminat\w+ (?:a )?(?:position|holding))\b/i),
  c("turnover_portfolio", "portfolio", "portfolio turnover", /\b(?:portfolio turnover|annual turnover|turnover (?:rate|ratio|level|for the (?:strategy|portfolio))|(?:expected|average|typical|historical) (?:annual )?(?:portfolio )?turnover|holding period)\b/i),
  c("portfolio_construction", "portfolio", "portfolio construction", /\b(?:portfolio construction|construct(?:s|ed|ing)? (?:the |a )?portfolios?|position siz\w+|size (?:of )?positions|weight(?:ing)?s? (?:of|are) .{0,30}(?:positions?|holdings?|determined)|build(?:ing)? (?:the |a )?portfolio|number of (?:holdings|positions|securities|stocks)|how many (?:holdings|positions|stocks|securities))\b/i),
  c("constraints", "portfolio", "position, sector and country limits", /\b(?:(?:position|sector|industry|country|region\w*|weight(?:ing)?|exposure|concentration) (?:limits?|constraints?|guidelines?|ranges?|maximums?)|limits? (?:on|apply to|for) (?:position|sector|country|industry|individual)\w*|maximum (?:position|sector|country|weight|exposure)|diversification)\b/i),
  c("cash", "portfolio", "cash management", /\b(?:cash (?:levels?|management|position|holdings?|allocation|balances?)|(?:fully|typical\w*) invested)\b/i),
  c("currency", "portfolio", "currency exposure and hedging", /\b(?:currenc(?:y|ies)|hedg(?:e|ing|ed))\b/i),
  c("derivatives", "portfolio", "derivatives and leverage", /\b(?:derivatives?|leverage[ds]?|futures|options contracts|short sell\w*)\b/i),
  c("emerging", "portfolio", "emerging-market exposure", /\b(?:emerging[- ]markets?|china|frontier markets?)\b/i),
  c("market_cap", "portfolio", "market-capitalization range", /\b(?:market[- ]cap(?:itali[sz]ation)?|capitali[sz]ation (?:range|limit|guideline)|cap range)\b/i),
  c("benchmark", "portfolio", "benchmark", /\b(?:benchmarks?|index (?:used|against)|preferred index)\b/i),
  c("capacity", "portfolio", "strategy capacity", /\b(?:capacity|(?:soft|hard)[- ]clos\w+|close (?:the )?(?:strategy|product)|asset (?:limit|level) at which|maximum assets)\b/i),
  c("liquidity", "risk", "liquidity management", /\b(?:liquidity|illiquid\w*|days to liquidate|average daily (?:trading )?volume)\b/i),
  c("risk_management", "risk", "risk management", /\b(?:risk (?:management|control|monitoring|oversight|framework|process|measurement)s?|(?:manage|monitor|measure|control)(?:s|ed|ing)? (?:\w+ )?(?:portfolio |investment )?risks?|risk (?:committee|function|system|models?|tools))\b/i),
  c("tracking_error", "risk", "tracking error", /\b(?:tracking error|active (?:share|risk)|information ratio)\b/i),
  c("stress_test", "risk", "stress testing", /\b(?:stress[- ]test\w*|scenario analys[ie]s|drawdowns?)\b/i),
  c("trading", "trading", "trading process", /\b(?:trad(?:ing|e) (?:process|desk|function|procedures?|staff|capabilit\w+|operations?|systems?)|execut(?:e|es|ing|ion of) (?:trades?|orders?)|order management)\b/i),
  c("best_execution", "trading", "best execution", /\b(?:best[- ]execution|execution quality|transaction cost\w*|trading costs?|market impact)\b/i),
  c("soft_dollars", "trading", "soft dollars and brokerage", /\b(?:soft[- ]dollars?|commission sharing|client commission|28\(e\)|brokerage (?:selection|arrangements?|commissions?|practices)|select(?:s|ion of|ing)? brokers?|broker selection|approved brokers?|directed brokerage|commissions?)\b/i),
  c("allocation", "trading", "trade allocation", /\b(?:trade allocation|allocat\w+ (?:of )?(?:trades?|investment opportunities|orders|ipos?|partial)|aggregat\w+ (?:trades?|orders?)|fair(?:ly)? (?:and equitabl[ey] )?(?:allocat\w+|treat\w+)|IPO allocation)\b/i),
  c("trade_errors", "trading", "trade errors", /\b(?:trad(?:e|ing) errors?|error correction)\b/i),
  c("client_service", "service", "client service and reporting", /\b(?:client (?:servic\w+|reporting|relations\w*|communication\w*|meetings)|servicing (?:of )?(?:our |the |this )?(?:account|client|relationship)s?|relationship manager|report(?:s|ing) (?:provided|to clients|package|frequency)|(?:sample|monthly|quarterly) reports?|frequency of (?:reporting|meetings|communication))\b/i),
  c("operations", "service", "operations and reconciliation", /\b(?:back[- ]office|middle[- ]office|reconcil\w+|custod(?:y|ian|ians|ial)|operational (?:infrastructure|controls)|account(?:ing)? system|SOC ?1|internal controls?)\b/i),
  c("onboarding", "service", "account transition", /\b(?:onboard\w*|transition (?:of|plan|process|management)|account (?:set[- ]?up|opening|implementation)|implementation (?:plan|timeline))\b/i),
  c("compliance_program", "compliance", "compliance program", /\b(?:compliance (?:program\w*|function|manual|policies|structure|department|officer|procedures|monitoring|staff|oversight|culture)|chief compliance officer|\bCCO\b|(?:pre|post)[- ]trade compliance|guideline (?:monitoring|compliance|breach\w*)|206\(4\)-7)\b/i),
  c("code_of_ethics", "compliance", "code of ethics and personal trading", /\b(?:code of (?:ethics|conduct)|personal (?:securities )?(?:trading|transactions|account dealing)|insider trading|material non-?public|gifts? and entertainment)\b/i),
  c("conflicts", "compliance", "conflicts of interest", /\b(?:conflicts? of interest|potential conflicts?|side[- ]by[- ]side)\b/i),
  c("regulatory", "compliance", "regulatory examinations and registration", /\b(?:regulatory (?:exam\w*|inquir\w+|action|history|findings|status|filings?|sanction)\w*|SEC (?:exam\w*|registration|registered|deficienc\w+|inspection)|registered (?:with the SEC|investment advis[eo]r|as an investment)|examin(?:ed|ation) by|deficienc\w+|form adv|state registrations?|date (?:of|the firm) .{0,20}regist\w+)\b/i),
  c("litigation", "compliance", "litigation", /\b(?:litigation|lawsuits?|legal (?:proceedings?|actions?|claims?)|(?:criminal|civil|administrative) (?:action|proceeding|charge)s?|settlements?|judg(?:e)?ments?)\b/i),
  c("insurance", "compliance", "insurance coverage", /\b(?:insurance|E&O|errors and omissions|fidelity bond|fiduciary liability|cyber (?:liability|coverage|policy))\b/i),
  c("fiduciary", "compliance", "fiduciary acknowledgment", /\b(?:fiduciar(?:y|ies)(?! liability)|ERISA)\b/i),
  c("pay_to_play", "compliance", "political contributions and placement agents", /\b(?:pay[- ]to[- ]play|political contributions?|placement agents?|lobby\w*|third[- ]party (?:solicitors?|marketers?)|206\(4\)-5)\b/i),
  c("proxy", "proxy", "proxy voting", /\b(?:prox(?:y|ies)|vot(?:e|es|ing) (?:policy|policies|shares|guidelines|record))\b/i),
  c("cyber", "it", "cybersecurity", /\b(?:cyber ?-?security|cyber (?:attack|incident|risk|program)\w*|information security|data (?:security|protection|breach\w*|privacy)|security (?:incident|breach)\w*|penetration test\w*|multi-?factor|encrypt\w+|phishing|unauthori[sz]ed access)\b/i),
  c("bcp", "it", "business continuity", /\b(?:business[- ]continuity|disaster[- ]recovery|\bBCP\b|\bDRP?\b(?= plan)|recovery time|contingency plan\w*|back-?up (?:site|facilit\w+|systems?))\b/i),
  c("vendor", "it", "vendor management", /\b(?:vendors?|third[- ]party (?:service )?providers?|service providers?|outsourc\w+)\b/i),
  c("systems", "it", "technology systems", /\b(?:(?:technology|software|IT) (?:systems?|platforms?|infrastructure|used)|systems? (?:used|and software)|(?:proprietary|vendor) systems?)\b/i),
  c("ai_use", "it", "use of artificial intelligence", /\b(?:artificial intelligence|machine learning|generative AI|\bAI\b|large language models?)\b/i),
  c("gips", "performance", "GIPS compliance", /\b(?:GIPS|global investment performance standards|composite(?:'s)? (?:definition|construction|description|dispersion|policies)?|performance (?:verif\w+|examination)|verif(?:ied|ication|ier) (?:of|by) .{0,20}(?:performance|third)|claim (?:of )?compliance)\b/i),
  c("performance", "performance", "performance results", /\b(?:(?:annuali[sz]ed|calendar[- ]year|historical|trailing|gross|net|investment|composite|past|strategy) (?:performance|returns?)|returns? (?:gross|net|since inception|for the)|performance (?:history|results|track record|data|returns|record|against|relative|vs)|track record|out-?perform\w*|under-?perform\w*|gross and net)\b/i),
  c("attribution", "performance", "performance attribution", /\b(?:attribution|sources of (?:return|performance)|market environments? .{0,60}(?:perform\w*|favor\w*)|(?:best|worst) (?:quarter|year|performing))\b/i),
  c("characteristics", "performance", "portfolio characteristics", /\b(?:portfolio characteristics|top (?:ten|10) holdings|sector weight\w*|median market cap\w*|weighted average|holdings? (?:list|report)|representative portfolio)\b/i),
  c("aum_firm", "assets", "firm assets under management", /\b(?:(?:total |firm(?:'s|-?wide)? )?(?:assets under management|AUM)|firm(?:'s)? (?:total )?assets|assets (?:managed|by (?:client|vehicle|product|strategy))|total assets)\b/i),
  c("aum_strategy", "assets", "strategy assets", /\b(?:(?:strategy|product|composite)(?:'s)? (?:assets|AUM)|(?:assets|AUM) (?:in|for|of) (?:the |this )?(?:proposed |subject )?(?:strategy|product)|assets .{0,40}(?:by vehicle|vehicle type))\b/i),
  c("client_base", "assets", "client base", /\b(?:client (?:base|types?|list|breakdown)|types? of clients?|number of (?:clients|accounts|relationships)|clients? by type|largest (?:clients?|accounts?)|public (?:fund|pension) clients)\b/i),
  c("account_changes", "assets", "accounts gained and lost", /\b(?:(?:accounts?|clients?|assets) (?:gained|lost|won|terminated|added)|(?:gained|lost|terminated) .{0,30}(?:accounts?|clients?)|client (?:turnover|terminations?|losses))\b/i),
  c("references", "assets", "client references", /\b(?:references?\b(?! to)|contact(?:s)? .{0,30}(?:clients?) .{0,30}reference)\b/i),
  c("fees", "fees", "fee schedule", /\b(?:fees?(?: schedule| proposal| structure)?|fee (?:schedule|proposal|structure)s?|basis points|management fees?|pricing)\b/i),
  c("performance_fee", "fees", "performance-based fees", /\b(?:performance[- ]based fees?|incentive fees?|performance fees?|hurdle rate)\b/i),
  c("mfn", "fees", "most-favored-client terms", /\b(?:most[- ]favou?red|\bMFN\b|lower fees? (?:to|than)|lowest fee)\b/i),
  c("minimum", "fees", "minimum account size and vehicles", /\b(?:minimum (?:account|investment)(?: size)?|(?:investment )?vehicles? (?:are |is )?(?:available|offered)|available (?:investment )?vehicles?)\b/i),
  c("esg", "esg", "ESG integration", /\b(?:ESG|environmental,? social|sustainab(?:le|ility) (?:investing|factors|policy|risk)|responsible invest\w+|\bPRI\b|stewardship|exclusion(?:ary)? (?:list|screen)\w*)\b/i),
  c("climate", "esg", "climate risk", /\b(?:climate|net[- ]zero|carbon|greenhouse|TCFD|emissions?)\b/i),
  c("dei", "dei", "diversity, equity and inclusion", /\b(?:divers(?:e|ity)(?! ?ification)|equity,? and inclusion|\bDEI\b|\bEEO\b|equal (?:employment )?opportunity|minorit\w+|women[- ]owned)\b/i),
  c("differentiators", "process", "competitive advantages", /\b(?:competitive (?:advantages?|edge)|differentiat\w+|distinguish\w*|what makes .{0,40}(?:unique|different)|sets? .{0,30}apart|strengths?)\b/i),
];

/** Broad questions whose answers usually touch these narrower topics. */
const PARTS_OF: Record<string, string[]> = {
  process: ["idea_generation", "research", "valuation", "sell_discipline", "portfolio_construction", "aperture"],
  risk_management: ["liquidity", "tracking_error", "stress_test", "constraints"],
  compliance_program: ["code_of_ethics", "conflicts", "regulatory"],
  team: ["biographies", "headcount"],
  trading: ["best_execution", "allocation", "trade_errors"],
  portfolio_construction: ["constraints", "cash", "turnover_portfolio"],
};
export const isPartOf = (a: string, b: string): boolean => !!PARTS_OF[a]?.includes(b) || !!PARTS_OF[b]?.includes(a);

/** Concepts that describe the product rather than the firm, so the answer depends on the strategy. */
const STRATEGY_CONCEPTS = new Set(["turnover_portfolio", "portfolio_construction", "constraints", "cash", "currency", "emerging", "market_cap", "benchmark", "capacity", "liquidity", "tracking_error", "performance", "attribution", "characteristics", "aum_strategy"]);

const STOP = new Set("a an the of to in on for and or by with from as at is are was were be been being do does did has have had how what which who whom when where why your you our we us their its it this that these those any all each every please provide describe explain list state detail details including include includes discuss outline indicate identify give if so not no yes than then there into over under per may can will would should could such other also more most use used using within between about following below above firm firm's firms organization company oberweis asset management manager managers applicable relevant respect regarding related general".split(" "));

export function stem(word: string): string {
  let w = word.toLowerCase().replace(/'s$|'$/g, "");
  if (w.length <= 3) return w;
  w = w.replace(/(?:ization|isation)$/, "ize").replace(/ies$/, "y").replace(/(?:sses)$/, "ss").replace(/([^su])s$/, "$1");
  for (const suffix of ["ational", "ations", "ation", "ments", "ment", "ities", "ity", "ingly", "ing", "edly", "ed", "ively", "ive", "ness", "ally", "al", "ly", "ers", "er", "ors", "or"]) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 4) { w = w.slice(0, -suffix.length); break; }
  }
  return w.replace(/([bdglmnprt])\1$/, "$1").replace(/e$/, "");
}

export const words = (s: string): string[] => s.toLowerCase().replace(/[\u2019]/g, "'").match(/[a-z][a-z0-9'&]*|\d+/g) ?? [];
export const contentStems = (s: string): string[] => words(s).filter((w) => !STOP.has(w) && w.length > 1 && !/^\d+$/.test(w)).map(stem);
export const conceptsIn = (s: string): Concept[] => {
  const found = CONCEPTS.filter((k) => k.pattern.test(s));
  const ids = new Set(found.map((k) => k.id));
  // A specific reading wins over the broader one that shares its words.
  return found.filter((k) =>
    !(k.id === "aum_firm" && ids.has("aum_strategy") && !/\bfirm/i.test(s)) &&
    !(k.id === "fees" && (ids.has("performance_fee") || ids.has("mfn")) && !/fee schedule|fee proposal|(?:proposed|standard|base|management) fees?/i.test(s)) &&
    !(k.id === "team" && ["biographies", "turnover_staff", "compensation"].filter((id) => ids.has(id)).length === 1 && !/(?:describe|identify|introduce|structure of) (?:the |your )?(?:investment |portfolio management )?team\b/i.test(s)) &&
    !(k.id === "compensation" && !/compensat|incentive|bonus|remunerat|paid|pay structure/i.test(s) && ids.has("turnover_staff")) &&
    !(k.id === "compensation" && ids.has("dei") && !/compensat|incentive|bonus/i.test(s)) &&
    !(k.id === "fees" && !/fee schedule|fee proposal|\bfees?\b/i.test(s.replace(/(?:net|gross)(?: and (?:net|gross))? of (?:\w+ )?fees/gi, ""))) &&
    !(k.id === "insurance" && ids.has("cyber") && !/insur/i.test(s)) &&
    !(k.id === "ownership" && ids.has("dei")));
};
export const conceptById = new Map(CONCEPTS.map((k) => [k.id, k]));

export function isStrategySpecific(question: string, strategyNames: string[] = []): boolean {
  if (/\b(?:proposed|subject|this|the) (?:strategy|product|composite|mandate)\b/i.test(question)) return true;
  if (strategyNames.some((n) => n && !/firm-?wide|custom/i.test(n) && question.toLowerCase().includes(n.toLowerCase()))) return true;
  return conceptsIn(question).some((k) => STRATEGY_CONCEPTS.has(k.id));
}
