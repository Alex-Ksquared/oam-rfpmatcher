import type { Category } from "@/lib/types";

/** Weighted keywords. The question counts more than the section it sits in. */
const KEYWORDS: [Category, [RegExp, number][]][] = [
  ["Ownership", [[/\bownership\b|\bowners?\b|\bshareholders?\b|\bparent compan|\bequity (?:interest|stake|holders?)\b|\bowned\b/i, 4], [/\bsuccession of ownership\b|\bemployee[- ]owned\b/i, 3]]],
  ["Investment Team & Biographies", [[/\bbiograph|\bresumes?\b|\bportfolio managers?\b(?!.*meeting)|\binvestment team\b/i, 3], [/\bteam members?\b|\bkey (?:investment )?(?:professionals|person)|\bsuccession plan\b|\bdepartures?\b/i, 2]]],
  ["Personnel & Staffing", [[/\bemployees\b|\bheadcount\b|\bstaff(?:ing)?\b|\bpersonnel\b|\bpeople\b.*\bemploy\b/i, 3], [/\bcompensat|\bturnover of (?:staff|personnel)|\brecruit|\bretention\b|\bincentive/i, 3]]],
  ["DEI", [[/\bdiversity\b|\binclusion (?:program|initiative|polic|effort)|\bequity,? and inclusion\b|\bDE&?I\b|\bwomen\b|\bminorit/i, 6]]],
  ["ESG / Responsible Investment", [[/\bESG\b|\benvironmental, social\b|\bresponsible invest|\bsustainab(?:le|ility) (?:invest|factor|report)|\bclimate\b|\bnet[- ]zero\b|\bcarbon\b|\bPRI\b|\bstewardship\b|\btobacco\b|\bfirearms\b|\bexclusion list\b/i, 6]]],
  ["Investment Philosophy", [[/\bphilosophy\b|\binefficienc|\binvestment beliefs?\b|\bcompetitive advantage\b/i, 5]]],
  ["Investment Process & Research", [[/\binvestment process\b|\bidea generation\b|\bsell discipline\b|\bstock selection\b|\bscreen(?:ed|ing|s)?\b|\bAperture\b|\bbuy (?:and|or) sell\b/i, 4], [/\bresearch\b|\bvaluation\b|\buniverse\b|\bartificial intelligence\b|\bmachine learning\b|\bsell\b/i, 2]]],
  ["Portfolio Construction", [[/\bportfolio construction\b|\bportfolios? (?:is|are) constructed\b|\bposition siz|\bnumber of holdings\b|\bsector (?:weights?|limits?|constraints?)\b|\bconcentration\b|\bcash (?:level|position|and)\b|\bweights?\b.*\bpositions?\b/i, 4]]],
  ["Risk Management & Risk Control", [[/\brisk (?:management|control|measure|oversight|monitor)|\brisks?\b.*\b(?:monitor|manage|control)|\bstress test|\btracking error (?:target|limit)|\bliquidity risk\b/i, 4], [/\brisks?\b/i, 1]]],
  ["Trading & Best Execution", [[/\btrad(?:e|es|ing)\b(?!.*(?:personal|employee))|\bbest execution\b|\bsoft dollars?\b|\bbroker(?:age|s)?\b|\bcommissions?\b|\btransaction costs?\b/i, 4]]],
  ["Proxy Voting", [[/\bproxy\b|\bproxies\b/i, 7]]],
  ["IT, Cybersecurity & Business Continuity", [[/\bcyber|\binformation security\b|\bdisaster recovery\b|\bbusiness continuity\b|\bdata (?:security|protection|privacy)\b|\bpenetration test|\bIT\b(?! )|\binformation technology\b|\bencrypt/i, 6]]],
  ["Compliance, Ethics & Regulatory", [[/\bcompliance (?:program|officer|manual|function|policies|department|polic)|\bcode of ethics\b|\bregulat|\bSEC\b|\bForm ADV\b|\blitigation\b|\binvestigation\b|\bpersonal (?:securities )?trading\b|\bconflicts? of interest\b|\bregistered investment advis/i, 4], [/\bcompliance\b/i, 1]]],
  ["Performance & GIPS", [[/\bGIPS\b|\bcomposite\b|\b(?:gross|net)(?: and net)? returns?\b|\bannualized\b|\boutperform|\bperformance (?:record|history|results|returns|attribution)\b/i, 5], [/\bperformance\b|\breturns?\b/i, 1]]],
  ["Portfolio Characteristics", [[/\bportfolio characteristics\b|\bmarket capitali[sz]ation\b|\bprice[- ]to[- ]earnings\b|\bP\/E\b|\bportfolio turnover\b|\bbenchmark\b|\btop ten holdings\b|\bcapacity\b/i, 4]]],
  ["Client Base & AUM", [[/\bassets under management\b|\bAUM\b|\bclient (?:base|list|types?)\b|\baccounts (?:gained|lost)\b|\brepresentative clients?\b|\breferences\b|\bvehicle types?\b/i, 5]]],
  ["Fees & Terms", [[/\bfees?\b|\bmost[- ]favou?red[- ]nation\b|\bminimum account\b|\bMFN\b|\bexpense ratio\b/i, 5]]],
  ["Operations & Client Servicing", [[/\bclient serv|\breporting frequency\b|\breports?\b.*\bclients?\b|\bcustod|\breconcil|\bback office\b|\bonboarding\b|\btransition\b(?!.*climate)|\bvehicles?\b.*\bavailable\b|\bmiddle office\b/i, 4]]],
  ["Legal & Disclosures", [[/\binsurance\b/i, 7], [/\bdisclosures?\b|\bindemnif|\bfiduciary liability\b|\berrors and omissions\b|\bcontract terms\b/i, 4]]],
  ["Firm Overview & Organization", [[/\bhistory\b|\bheadquarter|\boffices?\b|\bfounded\b|\blegal name\b|\borgani[sz]ation(?:al)?\b|\boverview\b|\bsummary of the firm\b|\bfirm structure\b/i, 3], [/\bfirm\b/i, 0.4]]],
];

export function classifyCategory(question: string, section: string | string[] = ""): Category {
  const context = Array.isArray(section) ? section.join(" ") : section;
  let best: Category = "Other", top = 0;
  for (const [category, patterns] of KEYWORDS) {
    let score = 0;
    for (const [pattern, weight] of patterns) score += (pattern.test(question) ? weight : 0) + (pattern.test(context) ? weight * 0.3 : 0);
    if (score > top) { top = score; best = category; }
  }
  return best;
}
