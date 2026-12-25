// One source for the sample questionnaire. scripts/build-samples.mjs renders it to .docx, .pdf and .txt.
// The issuer is fictional.
export const rfp = {
  title: "Request for Proposal: Domestic Small-Cap Growth Equity Investment Management Services",
  issuer: "Prairie Example Public Employees Retirement System",
  notice: "Sample data. This retirement system is fictional and this document was written for demonstration only.",
  cover: [
    ["RFP ID", "SAMPLE-2027-014"],
    ["Strategy", "Small-Cap Opportunities"],
    ["Issued", "January 11, 2027"],
    ["Due date", "February 26, 2027"],
    ["Submission contact", "Procurement Desk, procurement@prairie-example.test"],
  ],
  instructions: [
    "Answer every question in the order issued. Keep the section and question numbers shown in this document.",
    "Where a length limit is stated, responses that exceed it may not be scored.",
    "Submit one electronic copy to the submission contact by the due date.",
  ],
  sections: [
    { title: "I. Summary Information", questions: [
      { n: "1.", q: "Provide a one-paragraph summary of the firm and the strategy proposed for this mandate.", note: "Please limit your response to 5 sentences or less." },
      { n: "2.", q: "State the name, title, telephone number and email address of the person authorized to bind the firm to this proposal." },
      { n: "3.", q: "Does the firm meet the minimum qualifications of being a registered investment adviser under the Investment Advisers Act of 1940?" },
    ] },
    { title: "II. General Information", questions: [
      { n: "1.", q: "Provide the firm's legal name, headquarters address and the location of all other offices." },
      { n: "2.", q: "Provide a brief history of the firm, including the year it was founded and any changes in name or structure." },
      { n: "3.", q: "Describe the ownership structure of the firm.", subs: [
        ["(a)", "Identify each owner with an interest of 5% or more."],
        ["(b)", "Describe any change in ownership during the past five years."],
        ["(c)", "Describe any change in ownership that is planned or anticipated."],
      ] },
    ] },
    { title: "III. Firm Information", questions: [
      { n: "1.", q: "Provide total firm assets under management and assets under management by vehicle type as of the most recent quarter-end. Complete the table below.", table: [["Vehicle type", "Number of accounts", "Assets (USD millions)"], ["Separate accounts", "", ""], ["Commingled funds", "", ""], ["Mutual funds", "", ""], ["Other", "", ""], ["Total", "", ""]] },
      { n: "2.", q: "How many people does the firm employ, and how many are investment professionals? Provide a table of personnel by function." },
      { n: "3.", q: "List the accounts gained and lost in the proposed strategy during each of the past three years, and explain the reasons for any losses." },
      { n: "4.", q: "Describe the firm's approach to client service, including reporting frequency and the availability of portfolio managers for meetings." },
      { n: "5.", q: "Describe the firm's approach to diversity, equity and inclusion in recruiting, retention and promotion." },
    ] },
    { title: "IV. Compliance and Operational Information", questions: [
      { n: "1.", q: "Describe the firm's compliance program and the reporting line of the Chief Compliance Officer." },
      { n: "2.", q: "Has the firm, or any of its principals or employees, been the subject of any litigation, regulatory action or investigation in the past ten years? If so, explain." },
      { n: "3.", q: "Describe the firm's code of ethics, including its policy on personal securities trading." },
      { n: "4.", q: "Describe the firm's proxy voting policy and how conflicts of interest are resolved." },
      { n: "5.", q: "Describe the levels of errors and omissions, fiduciary liability and cyber insurance coverage carried by the firm." },
      { n: "6.", q: "Attach a copy of the firm's most recent Form ADV Parts 1 and 2A." },
    ] },
    { title: "V. Product Information", questions: [
      { n: "1.", q: "What is the benchmark for the proposed strategy, and why is it appropriate?" },
      { n: "2.", q: "What is the estimated capacity of the proposed strategy, and at what asset level would it close to new investors?" },
      { n: "3.", q: "What investment vehicles are available for the proposed strategy, and what is the minimum account size for each?" },
      { n: "4.", q: "Can the firm apply an exclusion list to this mandate that prohibits holdings in tobacco and civilian firearms manufacturers? Describe how the restriction would be coded and monitored." },
    ] },
    { title: "VI. Investment Team", questions: [
      { n: "1.", q: "Identify the members of the investment team responsible for the proposed strategy. Complete the table below.", table: [["Name", "Title", "Role on the strategy", "Years with firm", "Years of experience"], ["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]] },
      { n: "2.", q: "Describe any departures from or additions to the investment team during the past three years." },
      { n: "3.", q: "How are investment professionals compensated, and how is compensation aligned with client results?" },
      { n: "4.", q: "Describe the succession plan for the lead portfolio manager of the proposed strategy." },
    ] },
    { title: "VII. Investment Philosophy & Process", questions: [
      { n: "1.", q: "Describe your investment philosophy and the market inefficiency you seek to exploit.", note: "Your response must be no more than 250 words." },
      { n: "2.", q: "Describe your investment process from idea generation through portfolio inclusion.", subs: [
        ["(a)", "Describe how the investable universe is defined and screened."],
        ["(b)", "Describe the fundamental research performed on each candidate."],
        ["(c)", "Describe who makes the final decision to buy a security."],
      ] },
      { n: "3.", q: "Describe your sell discipline." },
      { n: "4.", q: "What sources of research do you use, and what proportion is generated internally?" },
      { n: "5.", q: "Describe any use of artificial intelligence or machine learning in the investment process, including the controls that govern it." },
      { n: "6.", q: "How are environmental, social and governance factors considered in the investment process?" },
      { n: "7.", q: "Describe how the firm would report portfolio alignment with a net-zero climate transition pathway, including the carbon accounting methodology used." },
    ] },
    { title: "VIII. Portfolio Construction & Risk Management", questions: [
      { n: "1.", q: "Describe how portfolios are constructed, including position sizing and the typical number of holdings." },
      { n: "2.", q: "What limits apply to sector weights, individual positions and cash?" },
      { n: "3.", q: "Describe your approach to risk management.", subs: [
        ["(a)", "Describe the risk measures monitored and how often they are reviewed."],
        ["(b)", "Describe who is responsible for risk oversight independent of the portfolio managers."],
      ] },
      { n: "4.", q: "Describe your trading process and how you seek best execution in less liquid small-cap stocks." },
    ] },
    { title: "IX. Performance and Characteristics", questions: [
      { n: "1.", q: "Does the firm claim compliance with the GIPS standards? If so, has the firm been verified, and by whom?" },
      { n: "2.", q: "Provide annualized gross and net returns for the strategy composite for the one-, three-, five- and ten-year periods ended at the most recent quarter-end." },
      { n: "3.", q: "Describe the market environments in which the strategy would be expected to outperform and underperform its benchmark." },
      { n: "4.", q: "Provide current portfolio characteristics, including weighted average market capitalization, price-to-earnings ratio, earnings growth and turnover." },
    ] },
    { title: "X. Fees", questions: [
      { n: "1.", q: "Provide the proposed fee schedule for a separate account of $50 million." },
      { n: "2.", q: "Is the firm willing to offer a performance-based fee?" },
      { n: "3.", q: "Will the firm agree to a most favored nation clause for this mandate?" },
    ] },
    { title: "XI. IT & Cybersecurity", questions: [
      { n: "1.", q: "Describe the firm's information security program and the framework on which it is based." },
      { n: "2.", q: "Describe the firm's business continuity and disaster recovery plans, and state when they were last tested." },
      { n: "3.", q: "Has the firm experienced a cybersecurity breach in the past five years?" },
    ] },
  ],
};
