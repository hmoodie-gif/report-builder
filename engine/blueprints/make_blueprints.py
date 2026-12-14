"""Writes blueprints.json: the four CTI Blueprints report templates (Executive, Campaign, Intrusion analysis,
Threat actor profile) from MITRE's Center for Threat-Informed Defense, https://github.com/center-for-threat-informed-defense/cti-blueprints
(Apache-2.0, Copyright 2023 MITRE), adapted: their use cases, sections, guidance and reference tables, written out by hand from the
Word templates. build.py inlines blueprints.json into every page. Run: python -I engine/blueprints/make_blueprints.py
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
for b in BPS:
    b["pirs"] = list(dict.fromkeys(d for u in b["uses"] for d in u["data"]))  # the questions the report must answer: each use case's decision-enabling data points, once
out = {"about": "Report blueprints from CTI Blueprints by the MITRE Center for Threat-Informed Defense (https://github.com/center-for-threat-informed-defense/cti-blueprints), Copyright 2023 MITRE, Apache License 2.0. Adapted: section guidance from the Word templates' inline notes, lightly edited; use cases, key decisions and decision-enabling data points as given; tables as their column headings. Not endorsed by MITRE.",
       "source": "https://github.com/center-for-threat-informed-defense/cti-blueprints", "blueprints": BPS}
with open(Path(__file__).with_name('blueprints.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, indent=1, ensure_ascii=False)
    f.write('\n')
print(sum(len(b['sections']) for b in BPS), [len(b['pirs']) for b in BPS])
