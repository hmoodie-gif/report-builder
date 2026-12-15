"""Writes blueprints.json: the built-in blueprints, in three groups.

CTI Blueprints: the four CTI Blueprints report templates (Executive, Campaign, Intrusion analysis, Threat actor profile) from MITRE's Center
for Threat-Informed Defense, https://github.com/center-for-threat-informed-defense/cti-blueprints (Apache-2.0, Copyright 2023 MITRE), adapted:
their use cases, sections, guidance and reference tables, written out by hand from the Word templates.

By audience: the starter blueprints (Strategic, Operational, Tactical, Technical), written for the builder. Not from CTI Blueprints or any
other publication.

By subject: Vulnerability exploitation, written for the builder in the CTI Blueprints shape after public standards (OASIS CSAF 2.0, CISA's
VEX product status, SSVC, the CISA KEV catalogue, NIST SP 800-40), reusing the CTI Blueprints shared sections and tables.

build.py inlines blueprints.json into every page. Run: python -I engine/blueprints/make_blueprints.py
"""
from pathlib import Path
import json
# Shared guidance, as the CTI Blueprints templates word it (adapted: bullets kept, Word layout notes dropped)
GAPS = ("Key Intelligence Gaps", "Brief bullet summary of additional information the CTI team is seeking to further evaluate risk. Call out explicit gaps in understanding and what will change assessment because you don't have information yet.")
REQS = ("Intelligence Requirements", "Brief citation of CTI requirement(s) addressed by this report.")
FEED = ("Feedback", "Provide a point of contact (e.g., an email address) for customer feedback on the published CTI report, such as whether the report addressed the customers' Intelligence Requirements, how the report could be more actionable, additional Intelligence Requirement questions to answer, etc.")
PROB = {"heading": "Probability Matrix", "guide": "We recommend that analysts properly express and explain uncertainties associated with major analytic judgments.",
        "table": "| Almost no chance | Very unlikely | Unlikely | Roughly even chance | Likely | Very likely | Almost certain(ly) |\n| --- | --- | --- | --- | --- | --- | --- |\n| 01–05% | 05–20% | 20–45% | 45–55% | 55–80% | 80–95% | 95–99% |", "reference": True}
def T(cols): return "| " + " | ".join(cols) + " |\n| " + " | ".join("---" for _ in cols) + " |"
ATTACK = ["Attribution", "Tactics", "Techniques", "Sub Technique", "Procedure", "D3FEND", "Deployed Control"]
TIMELINE = ["Attribution", "Start Date", "End Date", "Location", "Sector", "Activity"]
MAL = ("Malware", "This table should detail the malware and tools associated with the campaign. The \"Associated Files Hash\" column can include any files related to the tool or malware, e.g., downloader for a memory dropper. The \"Brief Description\" column should provide a short description for context, as well as where the activity falls in the intrusion chain. The first and last reported fields are intended to memorialize the longevity of a particular tool or malware.",
       ["Attribution", "Malicious Tool Name", "Hash Type", "File Hash", "Associated Files Hash", "Brief Description", "Malware Analysis Report", "First Reported", "Last Reported"])
NET = ("Network", "This table should detail the network indicators associated with the campaign, e.g., domains and IP addresses. The \"Intrusion Phase\" column includes Initial Access, Command and Control, and Exfiltration. The first and last reported fields are intended to memorialize the longevity of a particular network artifact, providing additional insight into trends in malicious behavior. Write every indicator defanged.",
       ["Attribution", "Network Artifact", "Details", "Intrusion Phase", "First Reported", "Last Reported"])
SYS = ("System Artifacts", "This table should detail any unique artifacts associated with the campaign that could be observed on a host, e.g., processes, DLLs, registry keys. The first and last reported fields are intended to memorialize the longevity of a particular system artifact, providing additional insight into trends in malicious behavior.",
       ["Attribution", "Host Artifact", "Type", "Details", "Tactic", "First Reported", "Last Reported"])
CVE = ("Common Vulnerabilities and Exposures (CVEs)", "CVEs associated with the campaign. The date reported field is designed to capture the date when the CVE became public knowledge. To adequately fill out this table, it may require information from other internal teams.",
       ["Attribution", "CVE Number", "CVSS Score", "Patch Available (Y/N)", "Other Remediation", "Date Reported", "Patch Applied (Y/N/UNK/NA)"])
SIG = ("Signatures", "This section should include detections (e.g., YARA signatures) that correspond to the malware or malicious activity associated with the campaign.")
FLOW = ("Attack Flow and Navigator heat maps", "Attach an Attack Flow and/or ATT&CK Navigator heat maps, if applicable.")
def sec(h, g, table=None, required=False, reference=False):
    o = {"heading": h, "guide": g}
    if table: o["table"] = table
    if required: o["required"] = True
    if reference: o["reference"] = True
    return o
def tsec(x, reference=True): return sec(x[0], x[1], T(x[2]), reference=reference)
SOC = {"audience": "SOC", "decisions": "Determine threat relevance, prioritization, and triaging; identify TTPs that may require new or updated detections.", "data": ["Context and relevance of the threat to the organization", "Adversary behavior and potential goals", "IOC enrichment", "Associated malware and tools", "Newly observed TTPs"]}
HUNT = {"audience": "Threat Hunt", "decisions": "Conduct tailored, specific searches in the network for the reported malicious behavior.", "data": ["Adversary behavior and potential goals", "IOC enrichment", "Associated malware and tools", "Observed TTPs", "Difference from existing TTPs: net new capabilities, slight modifications, etc."]}
RED = {"audience": "Red/Purple Team", "decisions": "Conduct updated, threat-informed adversary emulation to better assess an organization's defensive posture against the reported malicious activity.", "data": ["Adversary behavior and potential goals", "IOC enrichment", "Associated malware and tools", "Observed TTPs"]}
KP_WHO = "These bullets should summarize:\n\n- Who is the report about?\n- What did they do?\n- How did they do it?\n- Why does it matter to the audience of the CTI analysis?"
ASSESS = lambda who: f"This section should contain:\n\n- **Key Judgement:** This {who} demonstrates X that has the potential to impact Y.\n- **Change Analysis:** Threat actor has a new tool or TTP that creates capability Y, leverages vulnerability X, etc.\n- **Relation to Your Organization:** This threat actor historically targets our sector; we have previous detections of malware associated with this threat actor; the malware leverages vulnerabilities in our software stack, etc."
EXEC_TAIL = "\n\nThis section should not summarize the underlying reports used to create the analysis. It should convey the most important analysis to the reader, so that they can skip the rest of the report and still be able to take an informed action."
BPS = [
 {"id": "executive", "name": "Executive report", "audience": "Strategic (board, executives)", "format": "Short version or blog",
  "about": "For senior leadership: a change in the cyber landscape, why it matters now, and the decision it supports.",
  "uses": [{"audience": "Executive", "decisions": "Resource allocation; evaluate options to mitigate risks to the organization.", "data": ["Analysis of change in the cyber landscape that is relevant and impactful to the organization", "Estimate of how the trend may evolve", "Key variables that could have an impact on the trend"]}],
  "sections": [
   sec("Executive Summary", "A brief narrative explaining the significance of the report to senior leadership. Focus on the decision the CTI summary is supporting and the change in circumstances that makes this timely and actionable. It should focus on:\n\n- **Bottom Line Up Front (BLUF):** the single largest takeaway from the CTI analysis.\n- What is the new information.\n- Why it is important for the audience to understand this now.\n- What is the trend and why it is significant for the decision maker.\n\nIt should not summarize the underlying reports used to create the analysis, and should not be longer than 2–3 paragraphs.", required=True),
   sec("Key Points", "This section should clearly lay out:\n\n- The trend in question.\n- The reason it is important.\n- The key decision, risk or opportunity it presents.", required=True),
   sec("Assessment", "This section needs to lay out:\n\n- What is the trend that is being assessed?\n- What is the historical baseline?\n- What is the new information that creates a need to understand this now?\n- Why is this relevant to your consumer? (For example: could it undermine existing security controls, or earnings in a region? Does it open a new market?)\n- What does the new normal likely look like if no action is taken?\n- What key variables can impact the trend (both positively and negatively) should they change from current available information?"),
   sec("Outlook", "An analysis of both the impact and the key points of leverage the organization must use to disrupt or take advantage of the trend. Focus on what key variables can impact the trend (both positively and negatively) should they change from current available information, and which of those variables are within the constituent's control."),
   sec(*GAPS), PROB, sec(*REQS, reference=True), sec(*FEED, reference=True)]},
 {"id": "campaign", "name": "Campaign report", "audience": "Tactical (SOC, detection engineers)", "format": "Long report",
  "about": "For the SOC, threat hunters and red or purple teams: one campaign, its TTPs, indicators and detections.",
  "uses": [SOC, HUNT, RED],
  "sections": [
   sec("Executive Summary", "A brief narrative explaining the significance of the report. Focus on the decision the CTI summary is supporting and the change in circumstances that makes this timely and actionable. It should focus on:\n\n- The single largest takeaway from the CTI analysis.\n- What is the new information?\n- Why is it important for the audience to understand?" + EXEC_TAIL, required=True),
   sec("Key Points", KP_WHO, required=True),
   sec("Assessment", ASSESS("activity, threat actor or malware")),
   sec(*GAPS),
   sec("MITRE ATT&CK Table", "The MITRE ATT&CK tactics and techniques/sub-techniques from the campaign. The procedure column details a particular instance of how a technique/sub-technique has been used. The D3FEND column includes the corresponding MITRE D3FEND countermeasure technique, if available.", T(ATTACK), reference=True),
   sec("Timeline of Activity", "When and where the campaign's activity was seen.", T(TIMELINE), reference=True),
   tsec(MAL), tsec(NET), tsec(SYS), tsec(CVE), sec(*SIG, reference=True), sec(*FLOW, reference=True), PROB, sec(*REQS, reference=True), sec(*FEED, reference=True)]},
 {"id": "intrusion", "name": "Intrusion analysis report", "audience": "Tactical (SOC, detection engineers)", "format": "Long report",
  "about": "For the SOC, incident response and hunt during an intrusion: what else is likely in the network, and how to contain it.",
  "uses": [{"audience": "SOC, IR, Hunt", "decisions": "Look for additional adversary behavior beyond the initial alert; stop the adversary from reaching their goals and contain the threats.", "data": ["Intelligence assessment of potential intrusion scenarios", "Set of techniques used in past adversary behavior"]}],
  "sections": [
   sec("Executive Summary", "A brief narrative explaining the significance of the report. Focus on the decision the CTI summary is supporting and the change in circumstances that makes this timely and actionable. It should focus on:\n\n- BLUF (Bottom Line Up Front) as the single largest takeaway from the CTI analysis.\n- What is the new information?\n- Why is it important for the audience to understand this now?" + EXEC_TAIL + " For this report, try to keep it to a paragraph.", required=True),
   sec("Key Points", "These bullets should summarize:\n\n- What data anchors the analysis?\n- Where the data falls in the intrusion chain.\n- Threat actors associated with the data.\n- Malicious activity generally observed before and after the known activity.", required=True),
   sec("Indicator Analysis", "This section should provide:\n\n- An assessment of what other TTPs are likely to be in the network, based on the initial information provided by the SOC or IR team. Include corresponding detections in the Signatures section, if applicable.\n- Once possible, attribution to a threat actor with a level of confidence. An Attack Flow for that threat actor, if currently available; if not, a description of end-goal TTPs is most important to aid initial containment. Only create a full Attack Flow once the IR has moved into eradication and remediation.\n- If several threat actors could be responsible, the above for each, ordered by confidence in attribution and then by potential harm, with key hunt recommendations for each."),
   sec("TTPs likely to be in the network", "The MITRE ATT&CK tactics and techniques/sub-techniques not yet observed but likely to be in the network. The procedure column details a particular instance of how a technique/sub-technique has been used; the D3FEND column the corresponding countermeasure, if available.", T(ATTACK), reference=True),
   sec("TTPs observed in the intrusion", "The MITRE ATT&CK tactics, techniques/sub-techniques and procedures observed during the intrusion, based on data provided by the SOC or IR team, with the corresponding D3FEND countermeasure if available.", T(ATTACK), reference=True),
   tsec(MAL), tsec(NET), tsec(SYS), tsec(CVE), sec(*SIG, reference=True), sec(*FLOW, reference=True), PROB, sec(*REQS, reference=True), sec(*FEED, reference=True)]},
 {"id": "threat-actor", "name": "Threat actor profile", "audience": "Tactical (SOC, detection engineers)", "format": "Long report",
  "about": "For the SOC, threat hunters and red or purple teams: who the actor is, how they operate, who they target, and what to look for.",
  "uses": [{**SOC, "decisions": "Determine alert prioritization and triaging; identify TTPs that may require new or updated detections."}, HUNT, RED],
  "sections": [
   sec("Executive Summary", "A brief narrative explaining the significance of the report. Focus on the decision the CTI summary is supporting and the change in circumstances that makes this timely and actionable. It should focus on:\n\n- The single largest takeaway from the CTI analysis.\n- Why is it important for the audience to understand?\n- How does this fit into the larger risk landscape?" + EXEC_TAIL, required=True),
   sec("Key Points", KP_WHO, required=True),
   sec("Assessment", ASSESS("threat actor")),
   sec("Threat Actor Summary", "The key differentiating features of the intrusion set. Start with an overarching summary: this intrusion set, associated with country Y, organization X, mainly targets sectors 1, 2, 3 and countries A, B, C, and has been openly tracked since a given date. Then:\n\n- **Tactics, techniques and procedures:** the types of tools and TTPs they leverage; a description of how they operate, not an exhaustive list of tool names.\n- **Infrastructure:** the types of infrastructure used for command and control, initial intrusion and exfiltration.\n- **Victims:** the countries and industries targeted, and any pattern shift over time.\n- **Attribution:** the known facts that could support attribution to a particular country or organization. Attribution is often subjective; each organization sets its own threshold."),
   sec("Timeline of Activity", "When and where the actor's activity was seen.", T(TIMELINE), reference=True),
   sec(*GAPS),
   sec("MITRE ATT&CK Table", "The MITRE ATT&CK tactics and techniques/sub-techniques the actor uses. The procedure column details a particular instance of how a technique/sub-technique has been used. The D3FEND column includes the corresponding MITRE D3FEND countermeasure technique, if available.", T(ATTACK), reference=True),
   sec("Victims", "Known victims of this threat actor, including sector and geographic location.", T(["Name", "Date Reported", "Sector", "City/State/Province", "Country/Region"]), reference=True),
   tsec(MAL), tsec(NET), tsec(SYS), tsec(CVE), sec(*SIG, reference=True), sec(*FLOW, reference=True), PROB, sec(*REQS, reference=True), sec(*FEED, reference=True)]},
]
# The sections meant to answer each question (the builder's own reading of the templates, not part of CTI Blueprints): the question, then the
# headings of the sections that answer it. A draft's This draft panel checks each question against these sections.
_TTP = {"Context and relevance of the threat to the organization": ["Executive Summary", "Assessment"],
        "IOC enrichment": ["Network", "System Artifacts"],
        "Associated malware and tools": ["Malware"],
        "Newly observed TTPs": ["Assessment"],
        "Observed TTPs": ["MITRE ATT&CK Table"],
        "Difference from existing TTPs: net new capabilities, slight modifications, etc.": ["Assessment"]}
ANSWERED_IN = {
 "executive": {"Analysis of change in the cyber landscape that is relevant and impactful to the organization": ["Executive Summary", "Assessment"],
               "Estimate of how the trend may evolve": ["Assessment", "Outlook"],
               "Key variables that could have an impact on the trend": ["Outlook"]},
 "campaign": {**_TTP, "Adversary behavior and potential goals": ["Key Points"]},
 "intrusion": {"Intelligence assessment of potential intrusion scenarios": ["Indicator Analysis"],
               "Set of techniques used in past adversary behavior": ["TTPs likely to be in the network"]},
 "threat-actor": {**_TTP, "Adversary behavior and potential goals": ["Key Points", "Threat Actor Summary"]},
}
for b in BPS:
    b["pirs"] = list(dict.fromkeys(d for u in b["uses"] for d in u["data"]))  # the questions the report must answer: each use case's decision-enabling data points, once
    b["pirSections"] = [ANSWERED_IN[b["id"]][q] for q in b["pirs"]]             # every question has its sections: a KeyError here means one was added without them
    b["group"] = "cti"

# ---------- Starter blueprints by audience ----------
# The builder's own work, written for it: nothing here is taken from CTI Blueprints or any other publication. One per audience level, and each
# audience is one of the Framework's audience list word for word (PL_AUDIENCE in engine/template.html; tests/test_schema.py checks it).
# A section's guide is its purpose in one line, a blank line, then how to write it (Markdown). Every question is answered by one or two named
# sections: Q(question, heading, ...) names them, and they are written out as `pirSections` (the question check reads them).
# No ATT&CK ID is ever written here: the guidance tells the writer to look each technique up.
def guide(purpose, *points): return purpose + "\n\n" + "\n".join("- " + p for p in points)
def Q(question, *answered_in): return (question, list(answered_in))
STARTERS = [
 {"id": "strategic", "name": "Strategic brief", "audience": "Strategic (board, executives)", "format": "Short version or blog",
  "about": "For executives and boards: what has changed in the threat to the organisation, what it puts at risk, and the decision it calls for. One to two pages, no indicators.",
  "uses": [{"audience": "Executives and board", "decisions": "Accept, reduce or transfer a risk; approve or redirect spending; decide what goes to the board, a regulator or a partner.", "data": []}],
  "pirs": [
   Q("What has changed in the threat to the organisation, and why does it matter now?", "Bottom line", "What has changed"),
   Q("Which services, obligations or plans does it put at risk, and how bad could it be?", "Business impact"),
   Q("How likely is it to affect us, and over what period?", "Likelihood and outlook"),
   Q("What decision is needed from leadership, by when, and what does waiting cost?", "Decisions for leadership")],
  "sections": [
   sec("Bottom line", guide("The whole brief in three or four sentences, for a reader who stops here.",
       "Lead with the judgement: what has changed and what it means for the organisation.",
       "Say what it puts at risk, in one sentence, in business terms.",
       "End with the decision you are asking for and when it is needed.",
       "Use one likelihood term for the judgement and state your confidence separately. Do not blend the two.",
       "No background, no history, and nothing about how the analysis was done."), required=True),
   sec("What has changed", guide("The development that makes this worth leadership's time now.",
       "Describe the change against what was normal a year ago: a new actor, a new method, a new target, or a change in scale.",
       "Keep to what is known, each fact with its source. Leave judgements for the sections that follow.",
       "Give one or two examples from comparable organisations, if there are any, with dates.",
       "One or two paragraphs. Technical detail only where the reader cannot follow the point without it."), required=True),
   sec("Business impact", guide("What the threat puts at risk, in the organisation's own terms.",
       "Name the services, revenue, safety, legal or regulatory duties, and customer trust that are exposed.",
       "Give the most likely outcome and the plausible worst case, and label which is which.",
       "Use figures only where they have a source: downtime, cost or people affected in comparable incidents.",
       "Say what existing controls or insurance already cover, so the reader sees the remaining risk and not the whole of it.",
       "Plain words. No alarm, and no adjectives doing the work of evidence."), required=True),
   sec("Likelihood and outlook", guide("How likely the threat is to reach the organisation, and how it may develop over the next six to twelve months.",
       "State each judgement in one sentence with one likelihood term, then your confidence in it and what that confidence rests on.",
       "Keep facts and judgements in separate sentences, so the reader can tell what is known from what is assessed.",
       "Say what would raise or lower the assessment: the two or three things you are watching for.",
       "Give the period each judgement covers."), required=True),
   sec("Decisions for leadership", guide("The decisions leadership is asked to make, each with an owner and a date.",
       "No more than three, in order of importance.",
       "For each: the decision, the options, what you recommend and why, and what waiting costs.",
       "Word them as decisions for a role, not tasks for a team. Say which team will carry out the work once the decision is made.",
       "If no decision is needed, say so, and say what the brief is for: awareness, or a risk to keep on the register."), required=True),
   sec("What we do not know", guide("The gaps that could change the assessment, and what is being done to close them.",
       "List the few unknowns that matter to the decision, not every open question.",
       "For each, say how the assessment would change if the answer went one way or the other.",
       "Say when the brief will be reviewed, or what event would bring it back early.")),
   sec("Basis of the assessment", guide("In a few lines, what the brief rests on, so a reader can weigh it.",
       "The kinds of sources used and how reliable you judge them, without listing every one.",
       "The cut-off date of the information.",
       "The likelihood and confidence scale used, by name, so the terms mean the same thing to every reader."))],
  "rules": {
   "length": "One to two pages, about 500 to 800 words. A reader with five minutes finishes it.",
   "include": "The judgement first; the business impact in the organisation's own terms (services, money, safety, legal duties); a likelihood and a confidence for every judgement; the decision needed, with an owner and a date.",
   "exclude": "Indicators, hashes and addresses; how tools and malware work inside; lists of ATT&CK techniques; actor names the reader does not already know, unless explained in a phrase; a long account of how the analysis was done (the few lines in Basis of the assessment are enough).",
   "actions": "Word each action as a decision for a named role: what to decide, by when, and what happens if it waits. No more than three. Give no technical tasks; say which team will carry them out."}},

 {"id": "operational", "name": "Operational assessment", "audience": "Operational (CTI leads, campaign defenders)", "format": "Long report",
  "about": "For CTI leads and the people defending against a campaign: who is running a campaign, what they want and can do, how the activity is trending, and what to put first over the next quarter.",
  "uses": [{"audience": "CTI leads and campaign defenders", "decisions": "Set defensive priorities for the next quarter; direct hunting, exercises and control improvements; decide what to ask of partners and suppliers.", "data": []}],
  "pirs": [
   Q("Who is behind the activity, what are they after, and how confident are we?", "Actor intent and capability"),
   Q("How does the campaign run from first access to its goal, and where can it be broken?", "Campaign overview", "How the campaign works"),
   Q("Is the activity growing, shifting or fading, and what is likely over the next quarter?", "Trends and outlook"),
   Q("How exposed are we, given our sector, technology and partners?", "Relevance and exposure"),
   Q("What should we put first over the next quarter, and in what order?", "Priorities for the next quarter")],
  "sections": [
   sec("Key judgements", guide("The three to five judgements the assessment stands on, readable on their own.",
       "One judgement to a bullet: the statement, its likelihood term where it looks forward, and your confidence.",
       "Order them by how much they matter to the reader's planning, not by the order of the report.",
       "Every judgement here must be argued in a section below. Add nothing that the body does not support.",
       "Close with the one priority you most want acted on."), required=True),
   sec("Campaign overview", guide("What happened, to whom and when: the facts the rest of the assessment builds on.",
       "Give a dated timeline of the activity: first seen, main phases, most recent.",
       "Say who was targeted, by sector and region, and what the outcome was where it is known.",
       "Each fact with its source. Where sources disagree, say so and say which you follow and why.",
       "Keep judgement out of this section, so it can be read as the record."), required=True),
   sec("Actor intent and capability", guide("Who is behind the campaign, what they want, and what they have shown they can do.",
       "Intent: what the actor appears to be after, and the evidence for it (targets chosen, what was taken or disrupted, what they said).",
       "Capability: the skills, tooling and resources they have shown, and what they have not shown.",
       "Attribution: who you assess is responsible, the evidence, the other candidates you considered, and your confidence. If it rests on one source, say so.",
       "Give the names other organisations use for the actor once, so readers can match it to other reporting."), required=True),
   sec("How the campaign works", guide("The campaign's stages from first access to its goal, as behaviours, and where defenders can break it.",
       "Walk through the stages in order. Describe what the actor does at each, not a list of tools.",
       "Name the ATT&CK techniques that matter by name. Look each one up before citing it; never write a technique or its ID from memory. State the ATT&CK version and domain used.",
       "Point out the stages the campaign cannot do without, and the ones where the actor has shown several options.",
       "Leave indicators and detection logic to the tactical advisory and the technical note, and point to them."), required=True),
   sec("Trends and outlook", guide("Whether the activity is growing, shifting or fading, and what is likely over the next quarter.",
       "State the baseline you are measuring against, and its limits (for example, that it counts only reported incidents).",
       "Say what has changed: tempo, targets, methods, or the actor's goals.",
       "Give the forward-looking judgements, each with one likelihood term, a period and your confidence. Keep them in separate sentences from the facts.",
       "Name the signs that would show the judgement is wrong, or that the campaign has moved on."), required=True),
   sec("Relevance and exposure", guide("How the campaign bears on the organisation: sector, technology, partners and existing defences.",
       "Compare the campaign's targets and methods with your own sector, regions, technology and suppliers.",
       "Say which stages your current controls would likely stop, slow or miss, and how you know (testing, past incidents, or assumption).",
       "Note any activity already seen in your own environment or reported by partners."), required=True),
   sec("Priorities for the next quarter", guide("What to do first, ranked, with an owner for each.",
       "Rank the priorities, and say what can wait.",
       "For each: the owner, the stage of the campaign it acts on, the effect you expect, and how you will tell it is done.",
       "Keep to what can be started within the quarter. Put longer work in one closing line.",
       "Tie each priority back to a judgement above."), required=True),
   sec("Intelligence gaps and collection", guide("What is not yet known, and how the team plans to find out.",
       "List the gaps that would change a judgement or a priority.",
       "For each, say where the answer might come from: your own telemetry, a partner, a supplier or further research.",
       "Give the date of the next review."))],
  "rules": {
   "length": "Four to six pages, about 1,500 to 2,500 words. The key judgements fit on half a page and stand on their own.",
   "include": "The actor's intent and capability, with the evidence for each; a dated timeline; the campaign's stages as behaviours; the trend against a stated baseline; your own exposure; priorities ranked for the next quarter.",
   "exclude": "Full indicator lists and detection logic (point to the tactical advisory or the technical note); incident-by-incident narration that changes no judgement; attribution stated as fact when it rests on one unverified source.",
   "actions": "Word each action as a priority with an owner, the effect it should have on the campaign, and a way to tell it is done. Rank them and say what can wait. Keep to what can be started within the quarter."}},

 {"id": "tactical", "name": "Tactical advisory", "audience": "Tactical (SOC, detection engineers)", "format": "Long report",
  "about": "For SOC, detection and hunt teams: how the adversary behaves, where that behaviour can be seen, and what to detect, hunt for and harden.",
  "uses": [{"audience": "SOC analysts, detection engineers and threat hunters", "decisions": "Build or tune detections; plan and run hunts; choose which mitigations go in first.", "data": []}],
  "pirs": [
   Q("What does the adversary do at each stage, and which behaviours are new or changed?", "Adversary behaviour"),
   Q("Where would this behaviour show in our telemetry, and what do we already detect?", "Detection opportunities"),
   Q("What should we hunt for now, and where should we look first?", "Hunting leads"),
   Q("Which mitigations stop or slow the behaviour, and in what order should they go in?", "Mitigations")],
  "sections": [
   sec("Summary for defenders", guide("What the team needs to know before the next shift: the behaviour, why it matters here, and the first three things to do.",
       "Two or three sentences on the activity and who is behind it, with a pointer to the operational assessment for the wider picture.",
       "The behaviours that are new or changed since the last report.",
       "The first three actions, each a task a team can pick up.",
       "The cut-off date of the information."), required=True),
   sec("Adversary behaviour", guide("What the adversary does at each stage, in enough detail to recognise it.",
       "Work through the stages in order. For each behaviour, give the procedure: the commands, tools, accounts or protocols actually seen.",
       "Map each behaviour to its ATT&CK technique, and state the ATT&CK version and domain. Look every technique up before it goes in the table; never write a technique or its ID from memory.",
       "Mark each row as observed (with its source) or assessed as likely, so nobody builds a detection on a guess without knowing it.",
       "Call out what is new or changed, and what the adversary does that legitimate administrators also do."),
       table=T(["Stage", "Behaviour and procedure", "ATT&CK technique", "Observed or assessed", "Source"]), required=True),
   sec("Detection opportunities", guide("Where each behaviour shows in telemetry, and what to detect.",
       "For each behaviour worth detecting: the data source, what to look for, and what normal activity looks the same.",
       "Prefer detections on behaviour, which last, over detections on indicators, which do not.",
       "Say what you already detect, what you have tested, and what is untested. Label untested logic as untested.",
       "Note any behaviour you cannot see with current telemetry, and what it would take to see it."),
       table=T(["Behaviour", "Data source", "What to look for", "Likely false positives", "Current coverage"]), required=True),
   sec("Hunting leads", guide("What to search for now in data already held, and where to look first.",
       "Write each lead as a hypothesis: if the adversary were here, this is what would be in this data source.",
       "Give the period to search, and the systems or accounts to start with.",
       "Say what a hit means and what to do next, and what a clean result does and does not rule out."), required=True),
   sec("Mitigations", guide("What stops or slows the behaviour, in the order it should go in.",
       "Order by effect on the adversary: what breaks the stages the campaign cannot do without comes first.",
       "For each: the behaviour it addresses, whether it prevents, limits or only reveals it, and what it costs to apply.",
       "Say where a change needs testing, an outage window or the system owner's agreement before it is made.",
       "Where a mitigation is not practical, give the compensating control or the detection that covers the gap."), required=True),
   sec("Indicators and their limits", guide("The few indicators worth acting on today, and how long to trust them.",
       "Keep the list short and point to the technical note or the indicator file for the rest.",
       "Write every address, domain and link defanged.",
       "Give each indicator its context and the date it was last seen, and say when it should be reviewed or dropped.")),
   sec("Gaps and confidence", guide("What the advisory could not establish, and how sure the team is of the rest.",
       "Say which stages are well evidenced and which rest on a single report or on inference.",
       "List what the team would like from readers: detections that fired, hunts that found something, behaviour that did not match."))],
  "rules": {
   "length": "Three to five pages, about 1,200 to 2,000 words, plus tables. The summary fits on half a page.",
   "include": "Behaviours by stage, each with the ATT&CK technique it maps to (looked up, with the version); the telemetry each shows in; detection and hunting opportunities; mitigations in order; what was observed as against what is assessed.",
   "exclude": "Business impact and the actor's history beyond what explains the behaviour; long indicator lists in the body; detection logic nobody has tested, unless it is labelled untested.",
   "actions": "Word each action as a task a team can pick up: detect, hunt, block or harden; the behaviour it addresses; the data source or control it needs; how to tell it worked. Say which to do first."}},

 {"id": "technical", "name": "Technical note", "audience": "Technical (malware analysts, incident responders)", "format": "Short version or blog",
  "about": "For analysts and engineers who handle the artefacts: indicators, malware and infrastructure detail, written for people and for machines, and dated because it goes stale fast.",
  "uses": [{"audience": "Malware analysts, incident responders and platform engineers", "decisions": "Block, alert on or search for the artefacts; decide how long they stay in place; decide what needs deeper analysis.", "data": []}],
  "pirs": [
   Q("Which artefacts identify this activity, and how reliable is each?", "Indicators"),
   Q("How does the malware or tooling work, and what does it leave on a host or the network?", "Malware and tooling", "Host and network artefacts"),
   Q("What infrastructure does it use, and how fast does that change?", "Infrastructure"),
   Q("How long will these indicators stay useful, and how should they be loaded and retired?", "Scope and validity", "Indicators")],
  "sections": [
   sec("Scope and validity", guide("What was analysed, when, and how long the note can be relied on.",
       "Say what the note covers: the samples, hosts, captures or infrastructure examined, with identifiers.",
       "Give the analysis dates and the cut-off date of the information.",
       "Give a review or expiry date. Indicators age quickly: say how quickly for this activity, and what should be removed when the date passes.",
       "State the handling marking, and who may receive the indicator file."), required=True),
   sec("Malware and tooling", guide("How the malware or tooling works, to the depth a responder or detection engineer needs.",
       "Name the family and version where known, and how you identified it.",
       "Describe what it does in order: how it arrives, runs, persists, communicates, and what it is built to achieve.",
       "Give configuration values, protocols, encryption and commands as observed.",
       "Separate what you saw in your own analysis from what others report, and label each."), required=True),
   sec("Host and network artefacts", guide("What the activity leaves behind on a host and on the wire.",
       "List what a responder can check for: files and paths, registry keys, services, scheduled tasks, mutexes, accounts, log entries, and network patterns.",
       "Give each artefact the stage it belongs to and how specific it is to this activity.",
       "Note what the adversary removes or alters, so an absence is not read as a clean result."),
       table=T(["Artefact", "Type", "Where it is found", "Stage", "How specific", "First seen", "Last seen"])),
   sec("Infrastructure", guide("The infrastructure the activity uses, and how fast it changes.",
       "Describe the domains, addresses, hosting, certificates and registration patterns, and what each is used for.",
       "Say how often the infrastructure rotates and how you know.",
       "Give the patterns that let an analyst find the next server, not only the current one.",
       "Write every address, domain and link defanged."), required=True),
   sec("Indicators", guide("The indicators, each with what a tool or an analyst needs to use it.",
       "One row to an indicator, written defanged, with its type, what it is in this activity, first and last seen, and your confidence in it.",
       "Say which are safe to block and which are only good for alerting, for example shared hosting or a legitimate service the adversary abuses.",
       "Supply the same list as a machine-readable file where you can, and say here where it is and what format it is in.",
       "Do not include an indicator you cannot give context for."),
       table=T(["Indicator (defanged)", "Type", "Context", "First seen", "Last seen", "Confidence", "Block or alert"]), required=True),
   sec("Detection content", guide("Rules and signatures that find the malware or the activity, and how they were tested.",
       "Give each rule in full, in a code block, with its name, author and date.",
       "Say what it was tested against and what it matched, including anything it matched that it should not have.",
       "Label any rule that has not been tested as untested.")),
   sec("Analysis notes and gaps", guide("What the analysis could not establish, and what would help.",
       "List what was not analysed and why: a missing stage, a sample that would not run, encrypted traffic.",
       "Say what further samples, logs or captures would settle the open points, and who to send them to."))],
  "rules": {
   "length": "One to three pages of text, about 500 to 1,200 words. Tables and detection content run as long as they need.",
   "include": "Every indicator with its type, context, first and last seen dates and confidence; analysis dates and sample identifiers; malware and infrastructure detail a responder can check; a review or expiry date; the same indicators as a machine-readable file where you can.",
   "exclude": "Business impact, the attribution argument and trend commentary (point to the strategic brief and the operational assessment); indicators with no context; live links and addresses (write every one defanged); anything you did not verify yourself, unless it is labelled as reported by others.",
   "actions": "Word each action as an instruction with a scope and an end date: block, alert on or search for which artefacts, in which tool, over which period, and when to review or remove them. Say which indicators are safe to block and which are only for alerting."}},
]
for b in STARTERS:
    b["pirs"], b["pirSections"] = [q for q, _ in b["pirs"]], [a for _, a in b["pirs"]]
    b["group"] = "audience"
# ---------- Blueprints by subject ----------
# Written for the builder for one kind of subject, in the CTI Blueprints shape (use cases, questions, sections with guidance, reference tables);
# a question is each use case's decision-enabling data points, once, as in the CTI Blueprints group, with the sections that answer it.
SUBJECT = [
 # Written for the builder for a vulnerability under exploitation, in the CTI Blueprints shape (use cases,
 # questions, sections with guidance, reference tables). Structure after OASIS CSAF 2.0 (ISO/IEC 20153), product status as in CISA's VEX
 # minimum requirements, prioritisation from SSVC (CISA, CERT/CC), KEV fields from CISA's catalogue, remediation and verification after
 # NIST SP 800-40 Rev. 4. The shared tables and sections (Malware, Network, System Artifacts, CVEs, Signatures, Gaps, Probability Matrix,
 # Intelligence Requirements, Feedback) are CTI Blueprints' own.
 {"id": "vulnerability", "name": "Vulnerability exploitation report", "audience": "Tactical (SOC, detection engineers)", "format": "Long report",
  "about": "For the SOC, vulnerability management and threat hunt when a vulnerability is being exploited: who is exposed, what to fix and how to check it, and how to tell an attempt from a compromise.",
  "uses": [
   {"audience": "SOC", "decisions": "Decide whether the organisation is exposed, triage alerts, and decide which systems to escalate as possibly compromised.",
    "data": ["Affected and unaffected products and versions", "Exploitation status and timeline", "Evidence that separates an attempt from a successful exploitation", "IOC enrichment"]},
   {"audience": "Vulnerability management", "decisions": "Prioritise remediation; choose between patching, mitigating and isolating; confirm the fix took effect.",
    "data": ["Affected and unaffected products and versions", "Exploitation status and timeline", "Prioritisation: exploitation, automatable, technical impact, prevalence", "Remediations, workarounds and how to verify them"]},
   {"audience": "Threat Hunt", "decisions": "Search past logs and hosts for exploitation and follow-on activity since the vulnerability was first exploited.",
    "data": ["Exploitation status and timeline", "Evidence that separates an attempt from a successful exploitation", "Post-exploitation behaviour, malware and tools", "Log sources needed and how far back to search", "IOC enrichment"]}],
  "sections": [
   sec("Executive Summary", "Bottom line up front: the key judgement, its confidence and the priority action. Then:\n\n- What is new: the vulnerability, its exploitation status, and what has changed since the last update.\n- Why it matters to this reader now.\n\nThis section should not summarise the underlying reports. A reader should be able to skip the rest of the report and still act.", required=True),
   sec("Key Points", "These bullets should summarise:\n\n- What is vulnerable, and what is not?\n- Is it being exploited, since when, and by whom (if known)?\n- How is it exploited: the access needed, whether user interaction is needed, and whether it can be automated?\n- Why does it matter to the audience?", required=True),
   sec("Assessment", "This section should contain:\n\n- **Key Judgement:** exploitation of this vulnerability is likely to do X to organisations that Y, with its confidence.\n- **Prioritisation:** the decision points that drive urgency (SSVC): exploitation (none, proof of concept, active), whether it is automatable, its technical impact (partial or total), and how widespread the affected product is in the reader's estate.\n- **Change Analysis:** what is new about this vulnerability or how it is exploited, compared with similar ones (for example a new bypass, in-memory exploitation, or effects that survive patching).\n- **Relation to Your Organisation:** exposed, not affected or not yet assessed, and the source of that answer (an asset inventory, a scan, an owner's confirmation)."),
   sec("Affected Products", "Every product and version the vendor and the evidence name, with its status as VEX states it: Affected, Not affected (with the reason, for example the vulnerable code is not present or not reachable), Fixed (from which version or update), or Under investigation. Keep a vendor's statement apart from the reader's own validation, and name third-party products built on the affected component.",
       T(["Product", "Versions", "Status", "Fixed in", "Source", "Notes"]), reference=True),
   sec("Exploitation Status and Timeline", "When the vulnerability became known and how its exploitation developed, oldest first, in UTC: disclosure, the fix, the first public proof of concept, the first reported exploitation, a listing in CISA's Known Exploited Vulnerabilities catalogue (with its due date and required action), and every material change since. Where sources disagree on a date or a count, keep both and say so.",
       T(["Date (UTC)", "Event", "Reported by", "Source"]), reference=True),
   sec("Exposure", "How a reader finds the affected systems in their own estate: the inventory or version checks to run, the configuration conditions that make a system exploitable, how to see which systems are reachable from the internet, and what a scanner or attack surface tool can and cannot tell. A system counts as exposed until it is shown to be fixed or not affected."),
   sec("Remediation and Verification", "What closes the way in and how to confirm it, by the remediation types an advisory uses (CSAF):\n\n- **Vendor fix:** the update, and any step it needs to take effect (a restart, a configuration change).\n- **Workaround** and **mitigation:** what reduces the risk until the fix is applied, and what it costs.\n- **No fix available:** isolation, or accepting the risk with the decision recorded.\n\nThen how to verify each one took effect (patch and mitigate, then confirm, after NIST SP 800-40), and what remediation does not fix: an attacker already inside, or stolen credentials, keys or sessions."),
   sec("Detection and Hunting", "How to find exploitation, attempted and successful:\n\n- The log sources needed, and whether they are commonly kept long enough.\n- What an attempt looks like, and what shows it succeeded.\n- How far back to search: from the first reported exploitation, not from the disclosure or the fix.\n- Detections that rely on behaviour rather than short-lived indicators, and the order to hunt in.\n\nPut the detection rules themselves in Signatures, and the follow-on techniques in the MITRE ATT&CK Table."),
   sec("MITRE ATT&CK Table", "The MITRE ATT&CK tactics and techniques/sub-techniques seen in exploitation and the activity that follows it, starting with initial access (for a public-facing service, T1190). Several unrelated actors may exploit the same vulnerability: use the Attribution column, and leave it empty rather than guess. The D3FEND column includes the corresponding countermeasure technique, if available.", T(ATTACK), reference=True),
   sec(*GAPS),
   tsec(MAL), tsec(NET), tsec(SYS), tsec(CVE), sec(*SIG, reference=True), PROB, sec(*REQS, reference=True), sec(*FEED, reference=True)]}
]
SUBJECT_ANSWERED_IN = {
 "vulnerability": {"Affected and unaffected products and versions": ["Affected Products", "Exposure"],
                   "Exploitation status and timeline": ["Exploitation Status and Timeline"],
                   "Evidence that separates an attempt from a successful exploitation": ["Detection and Hunting"],
                   "IOC enrichment": ["Network", "System Artifacts"],
                   "Prioritisation: exploitation, automatable, technical impact, prevalence": ["Assessment"],
                   "Remediations, workarounds and how to verify them": ["Remediation and Verification"],
                   "Post-exploitation behaviour, malware and tools": ["MITRE ATT&CK Table", "Malware"],
                   "Log sources needed and how far back to search": ["Detection and Hunting"]},
}
for b in SUBJECT:
    b["pirs"] = list(dict.fromkeys(d for u in b["uses"] for d in u["data"]))
    b["pirSections"] = [SUBJECT_ANSWERED_IN[b["id"]][q] for q in b["pirs"]]
    b["group"] = "subject"
for b in BPS + STARTERS + SUBJECT:  # a link names a section of its own blueprint, once
    heads = [x["heading"] for x in b["sections"]]
    assert len(b["pirSections"]) == len(b["pirs"]) and all(a and len(a) == len(set(a)) and all(h in heads for h in a) for a in b["pirSections"]), b["id"]

# The groups, in the order the page lists them. `from` is the line under a section's guidance; `credit` the line in the This draft panel (after the label);
# `source` a link for the credit. Only the CTI Blueprints group is adapted from MITRE's work; By subject reuses its shared sections and tables.
GROUPS = [
 {"id": "cti", "label": "CTI Blueprints", "from": "From CTI Blueprints (MITRE Center for Threat-Informed Defense)",
  "credit": "adapted from CTI Blueprints, MITRE Center for Threat-Informed Defense (Apache-2.0).", "source": "https://github.com/center-for-threat-informed-defense/cti-blueprints"},
 {"id": "audience", "label": "By audience", "from": "A starter blueprint that comes with the builder",
  "credit": "starter blueprints written for the builder, one for each audience level."},
 {"id": "subject", "label": "By subject", "from": "Written for the builder after OASIS CSAF 2.0, CISA's VEX product status, SSVC, the CISA KEV catalogue and NIST SP 800-40, with shared sections and tables from CTI Blueprints",
  "credit": "written for the builder after OASIS CSAF 2.0 (ISO/IEC 20153), CISA's VEX product status, SSVC (CISA, CERT/CC), the CISA KEV catalogue and NIST SP 800-40 Rev. 4, reusing the CTI Blueprints shared sections and tables (Apache-2.0). Not endorsed by any of them.",
  "source": "https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html"},
]
def build():
    """The document blueprints.json holds."""
    return {"about": "Built-in report blueprints, in three groups. CTI Blueprints (Executive, Campaign, Intrusion analysis, Threat actor profile): from CTI Blueprints by the MITRE Center for Threat-Informed Defense (https://github.com/center-for-threat-informed-defense/cti-blueprints), Copyright 2023 MITRE, Apache License 2.0. Adapted: section guidance from the Word templates' inline notes, lightly edited; use cases, key decisions and decision-enabling data points as given; tables as their column headings. Not endorsed by MITRE. By audience (Strategic, Operational, Tactical, Technical): starter blueprints written for the builder, not taken from CTI Blueprints. By subject (Vulnerability exploitation): written for the builder in the CTI Blueprints shape after OASIS CSAF 2.0, CISA's VEX product status, SSVC, the CISA KEV catalogue and NIST SP 800-40, reusing CTI Blueprints' shared sections and tables.",
            "source": "https://github.com/center-for-threat-informed-defense/cti-blueprints", "groups": GROUPS, "blueprints": BPS + STARTERS + SUBJECT}
if __name__ == "__main__":
    out = build()
    with open(Path(__file__).with_name('blueprints.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print(sum(len(b['sections']) for b in out["blueprints"]), [len(b['pirs']) for b in out["blueprints"]])
