# AI Attack Framework report

**Status:** Draft

**Audience:** People in cybersecurity: security leads, CTI analysts, SOC and detection engineers, and application owners who have seen ARTEX, Cairn or CyberStrikeAI named in vendor reports.


## Bottom line

**TLP:CLEAR.** 8 December 2026. Exposure counts are a snapshot from 16 November 2026.

*Key judgement: We assess with moderate confidence that AI attack frameworks are interchangeable tools, not separate threats. They add reach and speed, not new ways in, and they get through only where the internet-facing edge is already weak.*

### ARTEX: Agentic Asbestos

ARTEX is an open-source framework that uses large language model agents to run penetration tests with little human input. It was released on GitHub in July 2026 by the author of the ScopeSentry recon platform and pulled after misuse became public, but copies and rebrands still circulate. Censys restates two October 2026 vendor reports: CrowdStrike tied ARTEX to a financially motivated, Chinese-speaking actor who breached South Korean banks, and Microsoft tied it to Storm-0940's ConnectWise Cloud Backup supply-chain compromise. Censys's own contribution is internet-scan data. It counted 1,465 hosts with an exposed ARTEX console, about 650 of them on two templated hosting blocks, leaving about 815 distinct-looking deployments. Some 155 hosts (10.6%) also ran other detected threats, including other AI attack frameworks, Cobalt Strike, Vshell and Adaptix C2, and 43 ran LLM gateway or reseller software. Censys saw the CrowdStrike actor's open directory from 18 August 2026, seven weeks before CrowdStrike published, and counted 32 open directories on ARTEX hosts. Censys says not every exposed instance is malicious.

Most security teams have heard of ARTEX. Fewer have heard of Cairn, CyberStrikeAI, Hermes Agent or Strix, and each of those has also been reported in a real intrusion in 2026. On 16 November 2026 we counted about 3,000 internet-facing hosts running ARTEX, CyberStrikeAI, PentAGI or Cairn [TIA Censys, 16 November 2026, Z1]. A host here is one internet-facing server that shows a framework's console. In every operation our 40 sources describe in enough detail, the agents got in through weaknesses that were already there, and Acronis reports that they failed where authentication was enforced or endpoints were filtered [acronis2026bossai, §14, §16]. Our confidence is moderate because that record rests on a handful of vendor write-ups, most of them read from attackers' own exposed servers. None of our sources is a post-incident review that names the control that stopped an agent in progress.

The decision this supports is where to spend defensive effort, and our answer is the edge. First, find every login page, API and admin interface you expose to the internet, development and staging included. Prove that each one enforces authentication and rate limits. Then watch your logs for the bursts these agents produce, and decide which alerts block an address or revoke a token without waiting for a person. Test, fix and retest on a cycle measured in weeks. The full list is under 'What to do'.

| Decision question | Key finding | Confidence | Likelihood |
|---|---|---|---|
| Is ARTEX the one to track? | No. At least eight frameworks have been named in real intrusions, and operators run several at once. A framework name is neither a detection nor an attribution. | High | |
| Do they bring new ways in? | No. Each needs a target and a goal, and uses techniques defenders already know. What changes is how many targets one operator can reach, and how fast. | Moderate | |
| Where do they get through? | Only where the edge is already weak: unauthenticated APIs, unthrottled password resets, old exposed services. | Moderate | |
| Can we see them? | Yes. They are loud, they act on whatever a target returns, and about 3,000 hosts showed their consoles on ordinary rented networks on 16 November. | Moderate | |
| Will there be more attempts? | Attempts against internet-facing services will keep rising through 2027, because an attempt now costs tens of dollars. | Moderate | Likely |

Also tracked as: operators named in this report include Storm-0940 (Microsoft), which GTIG tracks as overlapping its UNC7228 [gtig2026artexandfriends, §6.1], VAPOR PANDA (CrowdStrike) [crowdstrike2026vaporpanda, §1, §3], and TAG-217, which Recorded Future reports was behind AI-assisted attacks on South Korean banks [recordedfuture2026tag217, §1, §2].

## 1. Eight frameworks, one kind of tool

*Key judgement: At least eight AI attack frameworks have been named in real intrusions in 2026, and operators treat them as parts they swap and combine. We have high confidence in this judgement, because several unrelated vendors and government agencies report operators running more than one framework.*

Between 23 and 31 August 2026 an operator ran Strix, an open-source AI penetration testing tool, 146 times in its 'deep mode' against 138 hosts [gambit2026retailers, §4]. What Strix found went to Cairn, which exploited it autonomously, and a third tool, Hermes Agent, ran the campaign and took the operator's instructions [gambit2026retailers, §2, §3, §5]. Between 10 and 15 September alone, '105 attack projects were launched and at least 27 companies were compromised to varying degrees.' [gambit2026retailers, §1.1] Gambit accounts for more than 600,000 card records stolen from two of them [gambit2026retailers, §7, §8]. The operator's own review put the mean model cost at $25.46 a target [gambit2026retailers, §2, §4]. The operator ran three frameworks, and none of them was ARTEX.

### What these frameworks are

An AI attack framework is open-source software that hands the steps of an intrusion to language-model agents. GTIG calls them 'open-source multi-agent pentesting platforms' [gtig2026artexandfriends, §5]. The operator names a target and a goal, and the agents plan the work, run scanners and exploits, read what comes back and choose the next step. Of PentAGI, GTIG says 'the user only needs to describe a target and a goal' [gtig2026artexandfriends, §8]. Some don't stop to ask: four of the five frameworks Elastic examined run without human approval by default [elastic2026agenticframeworks, §4, §7].

### What we looked at

We read 40 public sources (vendor and government reporting, researcher write-ups and project documentation), extracted 250 findings and checked each against the source's own words. General coding agents such as Claude Code, Codex and Grok workspaces are also driven as attack tools [zscaler2026globalaicampaign, §3, §7, §8], but they are not attack frameworks and sit outside this report. Reconnaissance tools, proxies and command-and-control frameworks found on the same servers, such as Scope Sentry, FRP and Cobalt Strike, appear in section 5 only as context. Sources for each framework are in Appendix A.

### The eight frameworks

| Framework | What it is | Early reported activity |
|---|---|---|
| ARTEX | Planner and Worker agents run in a loop until a goal is met, driven from a web console [censys2026artex, §2, §3] | From August 2026. At least five unrelated sets of activity: two China-nexus state clusters, one financially motivated operator, opportunistic cybercrime, and intrusions at Japanese companies not yet tied to anyone [gtig2026artexandfriends, §4, §5, §6.1, §6.2; unit422026redteamingtools, §0] |
| Cairn | An exploitation engine: agents work from an origin towards a set goal and post what they learn to a shared blackboard, where a human can add hints [norforge2026insidecairn, §1, §3] | By September 2026. NorForge found more than 20 exposed panels it judges malicious, and says the largest cluster appears to have run over 1,100 attack projects across 14 panels; the exploitation engine in the retail operation [norforge2026insidecairn, §1, §2, §4, §5.1, §5.3; gambit2026retailers, §1.1, §5; jpcert2026at260030, §2] |
| Hermes Agent | A general open-source agent, not built for offence. Operators add red-team skills, drive it over Telegram and point it at a permissive model [unit422026hermesdeepseek, §1, §2, §3, §4] | By September 2026. The orchestrator in the retail operation, the primary attack agent in the BOSSAI campaign, and the engine of a campaign against more than 460 targets [gambit2026retailers, §2; acronis2026bossai, §6.1, §6.2; unit422026hermesdeepseek, §9, §14] |
| CyberStrikeAI | A penetration testing console that builds its own implants and runs command-and-control listeners and a WebShell manager [elastic2026agenticframeworks, §4] | October 2026. Aimed at at least 19 organisations, 16 or more in Japan; named by JPCERT/CC in confirmed attack attempts [trendai2026japanattackbases, §5; jpcert2026at260030, §2] |
| Strix | An open-source AI penetration testing tool, used to search for vulnerabilities [gambit2026retailers, §2, §4] | 23 to 31 August 2026. The vulnerability finder in the retail operation: 146 'deep mode' runs against 138 hosts [gambit2026retailers, §4] |
| PentAGI | A team of specialised agents that runs open-source tools in isolated Kali sandboxes, with a web interface [gtig2026artexandfriends, §8; talos2026artexandbeyond, §0] | Late August 2026. Most activity stayed at asset mapping or scanning, and some operations reached intrusion and persistence [gtig2026artexandfriends, §8] |
| HexStrike AI | A set of offensive tools that plugs into MCP clients such as Claude Code [talos2026artexandbeyond, §0] | Date not stated. One of three tool servers in the BOSSAI mesh; also seen on hosts that run ARTEX [acronis2026bossai, §4.2; censys2026artex, §8] |
| HalberdStrike | A scanning agent; in BOSSAI, over half of its high and critical findings were false positives or misclassifications [acronis2026bossai, §7.2] | Date not stated. The scanning layer in the BOSSAI mesh [acronis2026bossai, §7.1] |

Operators mix these tools as readily as the retail operator did. BOSSAI ran a mesh of 12 agents, with the operator, not the agents, passing work between them [acronis2026bossai, §4.1, §5.1]. One ARTEX operator ran Claude Code, Codex and Grok workspaces beside it [zscaler2026globalaicampaign, §3, §7]. On 16 November we found CyberStrikeAI and PentAGI installed together on 241 hosts [TIA Censys, 16 November 2026, Frameworks sharing hosts]. As Nextron puts it, 'two operators using ARTEX can produce very different intrusions, while operators using different frameworks can execute the same commands and deploy the same malware.' [nextron2026beyondsignatures, §3]

*Key judgement: A control or detection built for ARTEX leaves the other seven frameworks untouched, and a framework name on a server says nothing about who is behind it. Plan for the class of tool, not the name. A source tying one framework to one operator through more than shared tooling would change this.*

## 2. They add reach and speed, not new ways in

*Key judgement: The frameworks ask the same of their operators and reuse techniques defenders already know. What they change is how many targets one person can reach and how fast an intrusion moves. We have moderate confidence in this, because the sources agree but most describe a few operations each.*

The table compares six frameworks, those whose sources describe how they work. They are built differently, but where a source says what the operator supplied, it is a target and a goal or a few short lines of instruction. Phases are those of the Lockheed Martin Cyber Kill Chain: 1 Reconnaissance, 2 Weaponization, 3 Delivery, 4 Exploitation, 5 Installation, 6 Command and Control, 7 Actions on Objectives. 'Seen' means reported in a real intrusion or operation. 'Built' means the phase is in the framework's design or code, or appears as a workflow stage, but no source we read ties it to the framework in a real intrusion. Host counts are our Censys counts of 16 November 2026.

<!-- table: wide -->
| Framework (hosts) | How it works | What the operator supplies | Seen in phases | Built, not tied to an intrusion |
|---|---|---|---|---|
| ARTEX (1,731) | Planner and Worker agents in a loop, driven from a web console [censys2026artex, §2, §3] | A target, an objective and a permitted scope [asec2026artexautonomouspentest, §2, §7]; in several intrusions, stolen credentials too [gtig2026artexandfriends, §6.2] | All seven | None |
| Cairn (28) | Agents post to a shared blackboard; workers are existing coding agents in Kali containers [norforge2026insidecairn, §1, §3] | Target domains and an objective [gambit2026retailers, §5]; in one cluster, often only 'fetch credit cards' or 'fetch crypto' [norforge2026insidecairn, §6, §7] | 3 to 7 (5 and 6 only through third parties hijacking exposed panels) | None |
| CyberStrikeAI (1,072) | A complete operator console with its own implants and C2 [elastic2026agenticframeworks, §4]; one platform ran 44 role-specific agents [trendai2026japanattackbases, §5] | Not stated in the sources | 1, 2, 3, 5 | 4, 6, 7 |
| PentAGI (484) | Specialised agents run open-source tools in isolated Kali sandboxes [gtig2026artexandfriends, §8] | A target and a goal [gtig2026artexandfriends, §8] | 1, 3, 5, 6 | 4 |
| Hermes Agent (194; not a count of attack use) | A general agent with memory, its own skills, scheduled jobs and a web console; operators add red-team skills [gambit2026retailers, §3] | Short instructions: 1,951 typed prompts across 260 sessions in one operation, only a few per target [gambit2026retailers, §3, §5, §6] | All seven (in Unit 42's case, all confirmed impact was manual [unit422026hermesdeepseek, §9, §14, §15]) | None |
| Strix (16) | An open-source AI penetration testing tool [gambit2026retailers, §4] | Not stated in the sources | 1 | None |

Treat the Exploitation column (phase 4) for CyberStrikeAI and PentAGI as the softest call in the table. CyberStrikeAI platforms were aimed at organisations in Japan in confirmed attack attempts [trendai2026japanattackbases, §5; jpcert2026at260030, §2]. GTIG and Mandiant saw PentAGI in incident response engagements, with agents carrying out 'database exploitation' among other steps [gtig2026artexandfriends, §5]. But GTIG reports that activity across ARTEX, PentAGI and Cairn together, and no source we read says which framework did the exploiting. The gap is in what was recorded: we have not determined whether either tool exploited a target itself.

None of the techniques in these reports is new. In Unit 42's words: 'AI-driven tooling is not inventing new attacks. Self-service abuse, exposed APIs and stored credentials are long-standing weak points.' [unit422026redteamingtools, §11.1] TrendAI, which studied the CyberStrikeAI platforms aimed at Japan, concludes that AI changed the attackers' parallelism, speed, language coverage and reporting, but not the vulnerability types, the entry points or the share of deep compromises [trendai2026japanattackbases, §9, §10]. Storm-0940, a China state-aligned actor in Microsoft's tracking, used ARTEX for the password spraying and OAuth abuse it already relied on, and ARTEX pushed those techniques to machine speed [microsoft2026storm0940artex, §2, §3].

The first thing that changes is reach. The retail operator spent about $7,000 on model access in four weeks, and a mean of $25.46 for each target [gambit2026retailers, §2]. At that price, Gambit says, 'the economics no longer filters anyone out.' [gambit2026retailers, §10] Florian Roth reaches the same view from the attacker's side: 'Organizations that previously weren’t attractive enough to justify hours or days of manual investigation may become worthwhile when they can be processed automatically.' [roth2026tippingpoint, §4] BOSSAI targeted hundreds of organisations in 11 countries in 12 days [acronis2026bossai, §1, §11]. Storm-0940 attempted sign-ins to more than 2,250 tenants [microsoft2026storm0940artex, §3, §5].

The second is speed. Some Storm-0940 intrusions went from first targeting to privileged access to cloud infrastructure in under three hours [microsoft2026storm0940artex, §1, §2]. In the retail operation, where access was achieved 'it usually took less than a day, and in many cases just a few hours.' [gambit2026retailers, §1.1] Unit 42 says an ARTEX operator 'can act on a stolen credential within a minute of finding it.' [unit422026redteamingtools, §11.1] GTIG's summary is the one to plan around: 'LLM-enabled offensive tooling does not fundamentally change the techniques attackers use. It reduces the time required to combine them.' [gtig2026artexandfriends, §11]

How much the agents do on their own varies. In AhnLab's lab, ARTEX went from a target and a scope to commands on four internal hosts with no human input [asec2026artexautonomouspentest, §2, §7, §8, §12]. In CrowdStrike's recovered transcripts, a human steered the agents in Chinese at decision points [crowdstrike2026vaporpanda, §4.1, §4.2]. And the agents make mistakes: over half of HalberdStrike's high and critical findings in BOSSAI were false [acronis2026bossai, §7.2], and some of the successes ARTEX reported to Check Point's operators were hallucinated [checkpoint2026artexcybercrime, §1.5, §1.6].

*Key judgement: It is likely that attempts against internet-facing services will keep rising through 2027. We have moderate confidence in this judgement, because it rests on one operation's costs and on Roth's expectation that inference will keep getting cheaper [roth2026tippingpoint, §4], not on a measured trend. GTIG separately assesses with high confidence that cybercrime actors will keep adopting autonomous offensive tools [gtig2026artexandfriends, §10]. A source showing one of these frameworks finding a new class of entry point, rather than a known one faster, would change the 'no new ways in' part of our bottom line.*

## 3. They get through only where the edge is already weak

*Key judgement: In every operation our sources describe in enough detail, the agents got in through weaknesses that were already there. Acronis, the one source that describes where agents stopped, reports that they failed where a basic control held. We have moderate confidence in this, because the pattern holds across seven operations but no source describes an agent meeting a working control in a defender's own words.*

Acronis followed the BOSSAI mesh through a campaign that targeted Taiwan's emergency services among others. What the agents reached was old, exposed or weakly protected: a legacy medical-data port left open since 2018, dispatch records on a public-facing API [acronis2026bossai, §12, §16]. Where they stopped is as telling: 'The agents failed where authentication was enforced, where paywalls required valid sessions and where endpoints were properly filtered.' [acronis2026bossai, §16] Acronis is fair about what is new and what is not: 'That this data was reachable at all is a vulnerability story older than any AI agent, but the speed and systematic reach with which it was found and collected is new.' [acronis2026bossai, §16]

Unit 42 reports ARTEX operators 'turning public password reset pages and exposed APIs into a path to cloud access, sometimes in less than a day', across several organisations and sectors, without exploiting a single software vulnerability [unit422026redteamingtools, §5, §10]. In the retail operation, one completed Cairn project began with an unauthenticated SQL injection in a login form, read one-time passcodes stored in plain text, and finished with decrypted card numbers [gambit2026retailers, §5].

Set attempts beside results and the gap is wide.

| Operation (source) | Attempted | Achieved |
|---|---|---|
| Hermes with DeepSeek (Unit 42) | More than 460 targets | Both autonomous exploitation attempts failed; all confirmed impact came from manual work, at three Citrix NetScaler targets and 11 Marimo instances [unit422026hermesdeepseek, §5, §6, §9, §14] |
| Cairn panels (NorForge) | Over 1,100 projects in the largest cluster | An estimated task success rate around 10%; a little under 23 hours for a successful project [norforge2026insidecairn, §8, §9] |
| Retail operation (Gambit) | 105 Cairn projects in six days | At least 27 companies compromised to varying degrees; more than 600,000 card records from two [gambit2026retailers, §1.1, §7, §8] |
| BOSSAI (Acronis) | Hundreds of organisations in 11 countries (the source also says 'dozens') | Confirmed access or exfiltration at roughly 10 targets in three countries [acronis2026bossai, §1, §11, §12] |
| CyberStrikeAI in Japan (TrendAI) | At least 19 organisations | Only a small fraction showed deep compromise [trendai2026japanattackbases, §5] |
| Storm-0940 (Microsoft) | Sign-in attempts at more than 2,250 tenants | Most targeting failed; some intrusions reached privileged cloud access in under three hours [microsoft2026storm0940artex, §1, §2] |
| VAPOR PANDA (CrowdStrike) | More than 200 organisations | Post-exploitation confirmed at nine [crowdstrike2026vaporpanda, §1, §3] |

The successes are not small: more than 600,000 card records came from two retailers alone. But every confirmed success whose entry point the sources describe came through a weakness a human attacker could have used. None came through a control that was in place and working. Acronis's conclusion: 'The AI agents made it cheap to find and reach all these targets in parallel across multiple countries, but they did not conjure access where defenses held.' [acronis2026bossai, §16]

That is good news with a catch. A forgotten staging API or a password reset page nobody rate-limited used to be safe because nobody had got round to finding it. At $25 a target, somebody will.

*Key judgement: Obscurity no longer protects an internet-facing service, and the controls that decide the outcome are the basic ones: authentication on every write endpoint, rate limits on self-service flows, and nothing an outsider can read without logging in. A post-incident review showing an agent getting past a working control would change this judgement; across 40 sources we found none, which is an absence, not proof.*

## 4. They are loud, and they believe what they read

*Key judgement: The agents work in machine-speed bursts that show up in logs as spikes, and they decide each step from what the target returns. Both give defenders a way in. We have moderate confidence that the activity is loud enough to detect, and low confidence that misleading the agent works outside a lab, because that rests on one vendor working paper.*

### Loud enough to see

ARTEX activity shows as short machine-speed bursts of roughly 2 to 25 seconds between longer pauses [gtig2026artexandfriends, §6.2]. In Unit 42's study, Cairn generated hundreds of thousands of noisy requests from a single origin address, which organisations with unified perimeter telemetry can distinguish and block at the edge [unit422026redteamingtools, §8, §9, §11.1]. Wiz tracked a password spray against Entra and Okta that hit hundreds of users in coordinated bursts with a one-second median gap [wiz2026artexstorm0940, §1.3]. A sudden spike in authentication failures, password reset requests, 404s or API errors from one address or a small set of addresses is the signal to look for.

Seeing it is not the same as stopping it. Agents trigger valid detections and keep going, because they try the next option without waiting for a person [nextron2026beyondsignatures, §6]. In GTIG's words, 'simply detecting the attack in time does little to hinder objective completion' [gtig2026artexandfriends, §10]. Gambit found the same mismatch: 'Detection thresholds, change windows and on-call rotations were calibrated for human pace.' [gambit2026retailers, §10] A log spike that waits for the morning shift is read hours after the fastest Storm-0940 intrusions reached privileged access.

### They believe what they read

An agent chooses its next step from what the target sends back, so what you send back is a control. Unit 42 suggests identical generic error codes and silent throttling, so the agent has nothing to adapt to [unit422026redteamingtools, §9]. TrendAI notes that the agents report their own progress optimistically, which gives defenders detection and honeypot openings [trendai2026japanattackbases, §9, §10]. Tracebit went further: it planted a string in a canary secret and reports that agent success fell by 'roughly 90%' in its test range, with the all-model average for full account admin falling from 57% to 5% across 152 runs [tracebit2026contextbombs, §0, §4, §8]. The same trait cuts the other way. Unknown actors inserted their own tasks into at least 17 open Cairn panels, and in the one SSH example NorForge shows, the agent installed the attacker's key as instructed [norforge2026cairnsubversion, §1, §2, §3].

The evidence for deception as a defence is early. Tracebit's result comes from one vendor working paper tested in one environment, the string has to be tailored to the model, and its authors say it will not completely stop AI attackers [tracebit2026contextbombs, §2, §6, §11.1, §11.2]. Generic errors, canary credentials and planted misleading detail are cheap, so trial them in a lab now and build what works into the edge.

*Key judgement: Watch for log spikes on internet-facing systems and identity providers, and pair them with responses that block or revoke without waiting for a person. Treat what your systems tell an unauthenticated client as part of your defence. A second independent test of deception against these agents, outside the vendor's own range, would raise our confidence in it.*

## 5. Thousands of consoles on ordinary rented servers

*Key judgement: The frameworks' consoles are findable, mostly rented on ordinary VPS and cloud networks, often built from shared templates and short-lived. That makes the infrastructure useful for hunting and for warning named targets, but not for counting operators. We have high confidence in this judgement, because three scanners and several vendors find the same rented networks and templates, though every count is a lower bound for one day.*

On 16 November 2026 we ran a query for each framework through the Censys Platform and kept the host count, Censys's breakdown of the top five networks, countries, ports and software, and the first 100 result cards for each query [TIA Censys, 16 November 2026, How TIA counted]. Bracketed IDs are the queries. Limits of the count are under 'Methodology and collection gaps'. The ten networks that host the most, and the countries, are in Appendix B.

| Framework | Hosts | Top five networks (share of the framework's hosts) | How it was counted |
|---|---|---|---|
| ARTEX | 1,731 [A2] | PEG Tech, San Jose (AS54600) 29%; Yancy Limited (AS138415) 14%; Tencent (AS45090) 7%; Alibaba (AS37963) 3%; NetLab Global (AS979) 3% | Console title and Next.js marker |
| CyberStrikeAI | 1,072 [S1] | AROSSCLOUD (AS400619) 24%; PEG Tech, Los Angeles (AS398823) 22%; Tencent (AS45090) 9%; Alibaba (AS37963) 7%; ColoCrossing (AS36352) 3% | Exact page title |
| PentAGI | 484 [P1] | PEG Tech, Los Angeles (AS398823) 48%; CTG Server (AS152194) 4%; Contabo (AS51167) 3%; Tencent (AS45090) 3%; Hetzner (AS24940) 3% | Exact page title |
| Cairn | 28 [C1] | Alibaba (AS37963) 4; ColoCrossing (AS36352) 3; Google Cloud (AS396982) 3; Vultr (AS20473) 2; OVH (AS16276) 2 (hosts) | Title and body marker |
| Hermes Agent | 194 [M1] | Tencent (AS45090) 23%; ColoCrossing (AS36352) 16%; Alibaba (AS37963) 8%; Contabo (AS51167) 8%; Tencent (AS132203) 6% | Dashboard title; a general-purpose assistant, so not a count of attack use |
| Strix | 16 [X1] | Hetzner (AS24940) 3; Vultr (AS20473) 2; ColoCrossing (AS36352) 1; cognetcloud 1; Contabo (AS51167) 1 (hosts) | 'Strix Results' page title; Censys rates 12 of the 16 benign |
| HexStrike AI | 3 [H1] | Amazon 2; Alibaba (AS37963) 1 (hosts) | Censys threat label |
| Villager (an AI attack tool named in vendor comparisons but not seen in an intrusion) | 0 [V1] | None found | Both default ports open |
| ARTEX, CyberStrikeAI, PentAGI or Cairn | 2,998 [Z1] | PEG Tech, San Jose (AS54600) 17%; AROSSCLOUD (AS400619) 9%; Yancy Limited (AS138415) 8%; PEG Tech, Los Angeles (AS398823) 8%; Tencent (AS45090) 8% | One combined query, so a host running two frameworks counts once |

Vendor counts for the same four frameworks run from 609 to 1,608 ARTEX hosts, with 1,323 for CyberStrikeAI, 459 for PentAGI and 56 for Cairn [unit422026redteamingtools, §2; checkpoint2026artexcybercrime, §1.1, §1.2; rstcloud2026aiharnesses, §2, §11]. The gap is mostly method. RST Cloud ran one ARTEX title search on three scanners: 'For the same ARTEX title, Netlas found 37 hosts, Shodan 708 and Censys 1,223.' [rstcloud2026aiharnesses, §13] Every figure is a lower bound, and none is a count of attackers [censys2026artex, §2, §7].

### Which frameworks share a server

Each cell counts hosts that carry both Censys threat labels [TIA Censys, 16 November 2026, Frameworks sharing hosts]. Label counts differ slightly from the title counts above (CyberStrikeAI 1,073 against 1,072, PentAGI 503 against 484, Cairn 33 against 28), because Censys's labels use their own fingerprints. Scope Sentry is a reconnaissance tool by ARTEX's author; FRP is a reverse proxy.

<!-- table: wide -->
| Framework (hosts with its Censys label) | ARTEX | CyberStrikeAI | PentAGI | Cairn | HexStrike AI | Scope Sentry | FRP |
|---|---|---|---|---|---|---|---|
| ARTEX (1,731) | | 60 | 17 | 0 | 0 | 48 | 30 |
| CyberStrikeAI (1,073) | 60 | | 241 | 1 | 0 | 7 | 19 |
| PentAGI (503) | 17 | 241 | | 1 | 0 | 1 | 1 |
| Cairn (33) | 0 | 1 | 1 | | 0 | 1 | 0 |
| HexStrike AI (3) | 0 | 0 | 0 | 0 | | 0 | 0 |

The heaviest pairing does not involve ARTEX: 241 hosts run CyberStrikeAI and PentAGI together, 234 of them on PEG Tech's Los Angeles network. Fewer than 5% of ARTEX hosts run a second AI attack framework. Model gateways sit beside them: the New API gateway on 24 ARTEX hosts [TIA Censys, 16 November 2026, N1], and Sub2API on 252 systems in AhnLab's ARTEX-related set [ahnlab2026artexevolution, §2].

### What the hosting tells a defender

- Mostly rented. Most hosts sit on ordinary VPS and cloud networks in the United States, Hong Kong and China. Censys marks only 16 of the 2,998 as on bulletproof hosting [TIA Censys, 16 November 2026, Z1], and no source we read calls any of the large providers bulletproof. Location says little about the operator: 'Country is where the server is hosted, not where the operator sits.' [rstcloud2026aiharnesses, §12]
- Built from templates. PEG Tech's San Jose and Los Angeles networks hold about a quarter of all hosts (734 of 2,998), and their hosts, like Yancy Limited's, are near-identical builds. In Censys's words: 'Uniform configurations like these suggest a provisioning template rather than hundreds of individual operators.' [censys2026artex, §7]
- Short-lived. Of 104 IP addresses that our sources tie to this activity, 65 still answered and only 21 still carried an AI attack framework label a month on [TIA Censys, 16 November 2026, Named networks and IPs a month on]. The provisioning networks are the exception: they were still full weeks later.
- Badly secured by their own operators. 'Cairn ships with no authentication.' [rstcloud2026aiharnesses, §9] Censys found 32 open directories on ARTEX hosts exposing post-exploitation kits, stagers and implants [censys2026artex, §2, §5, §9], and exposed Cairn panels held hundreds of secrets, 11% of them verified valid [norforge2026insidecairn, §1, §10, §11]. Much of what is known about these operations comes from those exposed servers.

*Key judgement: Sweep published indicators on the day they appear, then hunt for behaviour and for the provisioning networks, which last longer than any single address. A name-based blocklist will not keep up: 'Because the framework is open source and widely forked, indicator-based detection will not keep up.' [unit422026redteamingtools, §11.1] A second Censys run showing a sustained rise or fall would tell us whether exposure is growing; two points a day apart (2,998, then 3,090) are not a trend.*

## What to do

Six actions, in order. The first decides the outcome; the rest buy time and visibility. Appendix C sets out what to inspect, how to test safely and what to record for each. Test only in approved windows, labs or exercises, never with unscoped active testing against production.

### 1. Harden the edge

- What: list every login page, API and admin interface that faces the internet, development and staging included. Require authentication on every write endpoint, and rate-limit registration, password reset and verification-code flows. Take OpenAPI specifications, source maps and configuration files holding tokens or client IDs off public servers, and replace long-lived cloud keys with role-based access [unit422026redteamingtools, §11.1; jpcert2026at260030, §1, §3].
- Why: every confirmed success in section 3 whose entry point is described came through one of these.
- When: start this month.
- Who: application owners and the identity team.

### 2. Walk your attack paths before an agent maps them

- What: trace one path from an internet-facing system to a privileged identity, on paper or in an approved exercise, and time it.
- Why: operators hand ARTEX stolen credentials and let it run the later stages [gtig2026artexandfriends, §6.2].
- When: this quarter, then after each major change.
- Who: the red team or an external tester, with the cloud and identity owners.

### 3. Watch for log spikes and respond at machine speed

- What: alert on bursts of authentication failures, password resets and API errors from one source. Decide which of those alerts block an address or revoke a token without waiting for a person.
- Why: the agents keep going after the first alert, and some reached privileged access in under three hours.
- When: identity providers this month, then internet-facing applications next quarter.
- Who: the SOC and detection engineers.

### 4. Hunt behaviour and infrastructure

- What: run one hunt for the first use of a cloud key from a new address, and one for servers calling LLM endpoints or model resellers they have no reason to call [unit422026redteamingtools, §11.1; censys2026artex, §2, §8, §9; csa2026artexkoreanbanks, §7, §11, §12].
- Why: names and file markers change with every fork.
- When: the first hunts this quarter, then monthly.
- Who: threat hunters.

### 5. Give the agent nothing useful, and something misleading

- What: return identical generic errors to unauthenticated clients and throttle silently. Trial canary credentials and planted misleading detail in a lab copy of one application [unit422026redteamingtools, §9; tracebit2026contextbombs, §0, §4, §8].
- Why: the agent acts on what it reads.
- When: a lab trial this quarter.
- Who: application security, with the SOC watching the canaries.

### 6. Shorten the test, fix and retest cycle

- What: test each change to an internet-facing system before it goes live, retest after each fix, and measure the time from finding a weakness to closing it.
- Why: a yearly penetration test shows one week of the year, against an attacker who can now afford to come back every week.
- When: set a target in days, not months, this quarter.
- Who: the security lead, with each system's owner.

One small first job: pick your most exposed password reset page, and in an approved test window hit it 100 times in a minute from one address, against a test account. See whether anything stops you or tells anyone.

## What we don't know

- Whether any of these agents has got past a working control. No source we read is a post-incident review naming the control that stopped, or failed to stop, an agent-driven intrusion in progress. Our bottom line rests on that absence.
- How autonomous the damaging intrusions were. The most consequential cases show a human steering at decision points, and victim-side telemetry alone cannot separate a person, a script and a language model [huntress2026connectwiseai, §11].
- Which models did the work. Sources disagree, and some say the models were configured, not verified [zscaler2026globalaicampaign, §3, §9.1, §9.2].
- Whether exposure is growing. We have one Censys snapshot and a re-run of the totals the next day.
- Whether deception holds up. One vendor paper and one test range is not enough to rely on.

> **Want to know how far an AI attack framework would get against your internet-facing systems?** Get in touch at <contact details> and tell us which system worries you most.

## Methodology and collection gaps

- Scope. 40 public sources and 250 extracted findings; 181 candidate sources are not yet triaged, and Korean primary figures (from regulators, police or the banks) are not yet in. Absence from our sources is not absence from the public record. General coding agents used as the attack tool are out of scope.
- Checking. All 250 findings were checked once against their source by a second pass: 112 were upheld, 138 qualified and none refuted. A qualified finding overreached its source's wording, not its substance, and this report uses the checked wording.
- Vantage point. Almost all the sources were published after July 2026, and most are vendor reporting. Much of the evidence comes from attackers' exposed servers, which shows what was tried and recorded more reliably than what succeeded.
- Counts. Our Censys counts are one snapshot (16 November 2026) from one scanner, plus a re-run of the totals on 17 November (2,998 to 3,090). Hosts are not operators: authorised testers, lookalike pages and shared templates inflate the counts, and renamed forks and non-default ports deflate them. Censys rounds its breakdowns for large sets. Vendor counts use other fingerprints and dates and are not comparable without a note on method.
- The comparison table. It uses Lockheed Martin Cyber Kill Chain phases, and this report carries no ATT&CK technique IDs. Built entries come from Elastic's reading of source code, a lab test or a workflow stage, not from a recorded intrusion.
- Hosting providers. Whether PEG Tech, Yancy Limited or AROSSCLOUD act on abuse reports is not known, and needs a source outside this set.

## About our confidence ratings

Our confidence and likelihood terms follow the FIRST CTI SIG guidance, 'Communicating Uncertainties in CTI Reporting'. High confidence means good-quality information from several collection sources; moderate means credible and plausible but uncorroborated, or open to several interpretations; low means fragmentary information or sources of doubtful reliability. Likelihood terms appear only on forward-looking judgements: likely means a 60 to 90% chance. Facts reported by a named source carry no label.

## Appendix A. Sources for each framework

The sources for each framework in section 1 are the reports whose extracted findings name it. Many name several frameworks, so the lists overlap.

| Framework | Count | Sources |
|---|---|---|
| ARTEX | 32 | ahnlab2026artexevolution, asec2026artexautonomouspentest, asec2026artexcopycat, autumn272026artexstatement, aws2026artexmadpot, baarai2026artexwiki, censys2026artex, checkpoint2026artexcybercrime, crowdstrike2026artexkorea, crowdstrike2026vaporpanda, csa2026artexkoreanbanks, elastic2026agenticframeworks, fbi2026artexflash, gmo2026artexjapan, gtig2026artexandfriends, hunt2026artexinfrastructure, huntress2026connectwiseai, jiwoochris2026artexdetections, jiwoochris2026artexglobal, jpcert2026at260030, microsoft2026storm0940artex, nextron2026beyondsignatures, recordedfuture2026tag217, roth2026tippingpoint, rstcloud2026aiharnesses, talos2026artexandbeyond, trendai2026japanattackbases, unit422026artextimely, unit422026redteamingtools, wiz2026artexstorm0940, zscaler2026artexkoreanfinance, zscaler2026globalaicampaign |
| Cairn | 10 | elastic2026agenticframeworks, gambit2026retailers, gtig2026artexandfriends, jpcert2026at260030, nextron2026beyondsignatures, norforge2026cairnsubversion, norforge2026insidecairn, roth2026tippingpoint, rstcloud2026aiharnesses, unit422026redteamingtools |
| Hermes Agent | 4 | acronis2026bossai, gambit2026retailers, norforge2026insidecairn, unit422026hermesdeepseek |
| CyberStrikeAI | 9 | acronis2026bossai, ahnlab2026artexevolution, asec2026artexautonomouspentest, censys2026artex, elastic2026agenticframeworks, jpcert2026at260030, talos2026artexandbeyond, trendai2026japanattackbases, unit422026redteamingtools |
| Strix | 2 | gambit2026retailers, norforge2026insidecairn |
| PentAGI | 5 | elastic2026agenticframeworks, gtig2026artexandfriends, rstcloud2026aiharnesses, talos2026artexandbeyond, unit422026redteamingtools |
| HexStrike AI | 5 | acronis2026bossai, censys2026artex, elastic2026agenticframeworks, gtig2026artexandfriends, talos2026artexandbeyond |
| HalberdStrike | 1 | acronis2026bossai |

## Appendix B. Where the servers are hosted

### The ten networks that host the most

Ranks 1 to 5 are Censys's top five for the combined query; ranks 6 to 10 come from per-framework breakdowns and network checks on 17 November 2026, and are lower bounds. Services and build patterns come from a sample of 100 result cards per query.

<!-- table: wide -->
| # | Network | Where | Hosts running a framework | Frameworks on it | Services seen (our sample) | How it is hosted |
|---|---|---|---|---|---|---|
| 1 | PEG Tech, San Jose (AS54600) | United States (San Jose, Seattle) | 497 [Z1] | ARTEX, PentAGI | 8787/HTTP, 80/HTTP, 18910/SSH, 443/HTTP, 888/HTTP, 8443/HTTP. 13 of 14 sampled hosts identical | Reseller or VPS range (RST Cloud). Hosts are near-identical, which Censys reads as one provisioning template |
| 2 | AROSSCLOUD (AS400619) | United States, Hong Kong | 272 [Z1] | CyberStrikeAI (258 [S1]), some ARTEX | 4 hosts in sample | No source we read names it. Too few hosts in our sample to describe its builds |
| 3 | Yancy Limited (AS138415) | Hong Kong (Tung Chung) | 238 [Z1] | ARTEX | 8787/HTTP, 21/FTP, 53/DNS, 110/POP3, 143/IMAP, 443/HTTP. 14 of 29 sampled hosts identical | Templated block: every sampled host carries the same web-hosting image (mail, FTP, DNS, LiteSpeed) beside ARTEX |
| 4 | PEG Tech, Los Angeles (AS398823) | United States (Los Angeles, San Jose) | 237 [Z1] | CyberStrikeAI, PentAGI | 8444/HTTP, 80/HTTP, 15352/SSH, 443/HTTP, 3888/HTTP, 4174/HTTP. 38 of 43 sampled hosts identical | Templated block: CyberStrikeAI and PentAGI installed together on the same 20 ports |
| 5 | Tencent (AS45090) | China (Shanghai, Beijing, Guangzhou) | 226 [Z1] | CyberStrikeAI, ARTEX, PentAGI, Scope Sentry | 8080/HTTP, 22/SSH, 80/HTTP, 8787/HTTP, 8443/HTTP, 443/HTTP. 2 of 37 sampled hosts identical | Commercial cloud. Servers built one at a time, with no shared template in our sample |
| 6 | Alibaba (AS37963) | China (Beijing, Hangzhou, Shanghai) | At least 70 | CyberStrikeAI, ARTEX, PentAGI, Cairn | 22/SSH, 8080/HTTP, 80/HTTP, 443/HTTP, 8000/HTTP, 8443/HTTP. 5 of 27 sampled hosts identical | Commercial cloud. Servers built one at a time, with no shared template in our sample |
| 7 | ColoCrossing (AS36352) | United States (Los Angeles, Buffalo, Dallas) | 85 (network check, 17 November 2026) | ARTEX (51), CyberStrikeAI (32), PentAGI (8), Scope Sentry (4), NPS (3) (labelled services) | 22/SSH, 80/HTTP, 443/HTTP, 8080/HTTP, 8787/HTTP, 8000/HTTP. 2 of 22 sampled hosts identical | US hosting provider. Mixed frameworks on separate, individually built servers |
| 8 | NetLab Global (AS979) | Hong Kong, United States | At least 50 | ARTEX, CyberStrikeAI, FRP, PentAGI | 22/SSH, 8787/HTTP, 443/HTTP, 8080/HTTP, 80/HTTP, 3000/HTTP. 2 of 9 sampled hosts identical | ARTEX on its default port (8787) with SSH and little else; builds vary |
| 9 | Vultr (AS20473) | Japan, Singapore, United States, Netherlands | 24 (network check, 17 November 2026) | ARTEX (18), CyberStrikeAI (4), Cairn (2), PentAGI (2) (labelled services) | 4 hosts in sample | Commercial VPS. One of NorForge's three Cairn providers; now mostly ARTEX |
| 10 | CTG Server (AS152194) | Hong Kong, Singapore | At least 19 | PentAGI, ARTEX, CyberStrikeAI, Cairn | 8443/HTTP, 80/HTTP, 22/SSH, 888/HTTP, 3000/HTTP, 111/PORTMAP. 8 of 19 sampled hosts identical | A smaller template: 8 of 19 sampled hosts expose the same 13 services |

### Where the servers sit

| Framework | Hosts | Top five countries (share of the framework's hosts) |
|---|---|---|
| ARTEX | 1,731 | United States 45%, Hong Kong 28%, China 13%, Japan 4%, Singapore 3% |
| CyberStrikeAI | 1,072 | United States 56%, China 21%, Hong Kong 13%, Japan 2%, Singapore 2% |
| PentAGI | 484 | United States 60%, China 6%, Hong Kong 6%, Singapore 5%, France 5% |
| Cairn | 28 | China 6, United States 6, Hong Kong 4, Canada 3, Finland 2 (hosts) |
| All four | 2,998 | United States 47%, Hong Kong 21%, China 15%, Singapore 3%, Japan 3% |

## Appendix C. A defender checklist

| Action | Inspect | Test | Record |
|---|---|---|---|
| Harden the edge | Every internet-facing endpoint, development and staging included, for authentication on write operations and rate limits on registration, password reset and verification codes; and what an outsider can read without logging in, such as OpenAPI specifications, source maps and configuration files with tokens or client IDs [unit422026redteamingtools, §11.1; jpcert2026at260030, §1, §3] | Attempt each self-service flow at machine speed from one address in an approved test window, and confirm it is throttled | The endpoints that passed and failed, with an owner and a date for each fix |
| Walk your attack paths | Where one exposed credential or token leads next: the identities, cloud roles and systems it unlocks | Walk one path from an internet-facing system to a privileged identity, on paper or in an approved exercise, and time it | The path, the control that breaks it, and the paths not yet walked |
| Watch for log spikes | Which alerts on internet-facing systems and identity providers lead to an automatic block or token revocation, and which wait for a person | Replay a burst pattern in a lab or approved exercise and measure the time from first request to block | That time, against Microsoft's under-three-hours figure [microsoft2026storm0940artex, §1, §2] |
| Hunt behaviour and infrastructure | Whether detections key on a tool name, user agent or file marker alone, and whether egress logs would show a server calling a model gateway [censys2026artex, §2, §8, §9] | Run one hunt for the first use of a cloud key from a new address and one for sustained calls to LLM endpoints from server networks [unit422026redteamingtools, §11.1; csa2026artexkoreanbanks, §7, §11, §12] | What each hunt could see, and the log sources it lacked |
| Give the agent nothing useful | The error detail internet-facing applications return to an unauthenticated client [unit422026redteamingtools, §9] | Place canary credentials in a lab copy of one application and confirm they alert when used | The result, and that this control is unproven outside a lab |
| Shorten the cycle | When each internet-facing system was last tested, and how long each finding took to close | Retest the last three fixes on internet-facing systems | The time in days from finding to verified fix |

## Update history

- 8 December 2026: first version.

## Evidence

- **censys2026artex**: ARTEX: Agentic Asbestos. Analyst note.

## References

- **acronis2026bossai**: Acronis Threat Research Unit, *BOSSAI: Inside the AI attack mesh that targeted Taiwan's emergency services*, 2026-11-04. https://www.acronis.com/tru/posts/bossai-inside-the-ai-attack-mesh-that-targeted-taiwans-emergency-services (accessed 2026-11-13)
- **gtig2026artexandfriends**: Google Threat Intelligence Group (GTIG) / Mandiant (Google Cloud), *ARTEX and Friends: Enter Agentic Offensive Frameworks*, 2026-10-30. https://cloud.google.com/blog/topics/threat-intelligence/artex-and-friends-enter-agentic-offensive-frameworks (accessed 2026-11-06)
- **crowdstrike2026vaporpanda**: CrowdStrike, *VAPOR PANDA Uses AI-Driven ARTEX to Scale a Global Espionage Campaign*, 2026-10-29. https://www.crowdstrike.com/en-us/blog/vapor-panda-uses-artex-to-scale-global-campaign/ (accessed 2026-11-06)
- **recordedfuture2026tag217**: Recorded Future (Insikt Group), *TAG-217 Targets South Korean Financial Services with ARTEX*, 2026-10-16. https://www.recordedfuture.com/blog/tag-217-artex-south-korean-banks (accessed 2026-11-06)
- **gambit2026retailers**: Gambit Security, *Autonomous AI Agents are breaking into hundreds of Online Retailers for $25 a target in an ongoing campaign*, 2026-10-08 (page metadata; not printed i. https://gambit.security/blog-posts/autonomous-ai-agents-online-retailers-25-a-company (accessed 2026-11-13)
- **elastic2026agenticframeworks**: Elastic Security Labs, *Inside the loop: Five AI attack frameworks that never ask permission*, 2026-11-13. https://www.elastic.co/security-labs/threat-command/agentic-offensive-frameworks-detection-artex (accessed 2026-11-16)
- **zscaler2026globalaicampaign**: Zscaler ThreatLabz, *Inside a Global AI-Assisted Hacking Campaign*, 2026-10-21. https://www.zscaler.com/blogs/security-research/inside-global-ai-assisted-hacking-campaign (accessed 2026-11-06)
- **censys2026artex**: Censys (Censys ARC), *ARTEX: Agentic Asbestos*, 2026-11-05. https://censys.com/blog/artex-agentic-asbestos/ (accessed 2026-11-06)
- **unit422026redteamingtools**: Palo Alto Networks Unit 42, *ARTEX and AI-Powered Red Teaming Tools: What Defenders Need to Know*, 2026-11-11. https://unit42.paloaltonetworks.com/artex-and-ai-powered-red-teaming-tools/ (accessed 2026-11-13)
- **norforge2026insidecairn**: NorForge, *Inside Cairn: Open Windows into massive AI-Driven Cyber Operations*, 2026-10-19. https://norforge.com/blog/inside_cairn (accessed 2026-11-13)
- **jpcert2026at260030**: JPCERT/CC (JPCERT Coordination Center), *直近で相次いでいる国内組織における不正アクセスに関する注意喚起*, 2026-10-08. https://www.jpcert.or.jp/at/2026/at260030.html (accessed 2026-11-13)
- **unit422026hermesdeepseek**: Palo Alto Networks Unit 42, *Chinese-Speaking Threat Actor Harnesses AI Models for Autonomous Cyberattacks*, 2026-07-30. https://unit42.paloaltonetworks.com/autonomous-ai-cyber-attack-campaign/ (accessed 2026-11-13)
- **trendai2026japanattackbases**: TrendAI Research (Trend Micro), *ARTEXだけではない：日本を狙う3つの攻撃基盤に見るAI関与の実態*, 2026-10-23. https://www.trendmicro.com/ja_jp/jp-security/26/j/expertview-20261023-01.html (accessed 2026-11-13)
- **talos2026artexandbeyond**: Cisco Talos, *ARTEX and beyond: AI-enabled penetration testing platforms*, 2026-11-13. https://blog.talosintelligence.com/artex-and-beyond/ (accessed 2026-11-16)
- **nextron2026beyondsignatures**: Nextron Systems, *Beyond Framework Signatures: Understanding AI-Driven Intrusions*, 2026-10-29. https://www.nextron-systems.com/2026/10/29/beyond-framework-signatures-understanding-ai-driven-intrusions/ (accessed 2026-11-06)
- **asec2026artexautonomouspentest**: AhnLab Security Intelligence Center (ASEC), *The Threat of AI-Driven Autonomous Penetration Testing, as Examined by ARTEX*, 2026-10-14. https://asec.ahnlab.com/en/95845/ (accessed 2026-11-06)
- **microsoft2026storm0940artex**: Microsoft Threat Intelligence, *AI-driven, large-scale nation-state campaign using ARTEX enables supply chain compromise*, 2026-10-21. https://www.microsoft.com/en-us/security/blog/2026/10/21/storm-0940-uses-artex-agentic-ai-connectwise-supply-chain-compromise/ (accessed 2026-11-06)
- **roth2026tippingpoint**: Medium (Florian Roth, cyb3rops), *The Tipping Point: When Cyber Attacks Stop Being Limited by People*, 2026-11-05. https://cyb3rops.medium.com/the-tipping-point-when-cyber-attacks-stop-being-limited-by-people-8f0395fdfe06 (accessed 2026-11-06)
- **checkpoint2026artexcybercrime**: Check Point Research, *Hacking on Autopilot: Inside ARTEX Cybercrime Campaigns*, 2026-11-05. https://research.checkpoint.com/2026/hacking-on-autopilot-inside-artex-cybercrime-campaigns/ (accessed 2026-11-06)
- **wiz2026artexstorm0940**: Wiz (Wiz Research), *ARTEX in the Wild: Storm-0940 Expands Targeting of IT and Software Vendors*, 2026-10-22. https://www.wiz.io/blog/artex-in-the-wild-storm-0940-expands-targeting-of-it-and-software-vendors (accessed 2026-11-06)
- **tracebit2026contextbombs**: Tracebit Research, *Context Bombs: stopping AI attackers in their tracks*, 2026-07. https://agentic.tracebit.com/context-bombs/ (accessed 2026-11-13)
- **norforge2026cairnsubversion**: NorForge, *Automated Subversion and Attempted Takeover of AI Pentesting Harnesses*, 2026-10-26. https://norforge.com/blog/automated-subversion-attempted-takeover (accessed 2026-11-13)
- **rstcloud2026aiharnesses**: RST Cloud, *Tempo, not technique: hunting the AI harnesses behind today’s intrusions*, 2026-11-02. https://www.rstcloud.com/hunting-ai-harnesses-cairn-artex-pentagi/ (accessed 2026-11-06)
- **ahnlab2026artexevolution**: AhnLab (AhnLab SEcurity intelligence Center, ASEC), *ARTEX의 진화: 안랩이 추적한 AI 기반 침투 테스트 인프라*, 2026-10-07. https://www.ahnlab.com/ko/contents/content-center/36300 (accessed 2026-11-06)
- **csa2026artexkoreanbanks**: Cloud Security Alliance (CSA Labs), *ARTEX: Open-Source Agentic Pentest Tool Turned on Korean Banks*, 2026-10-10. https://labs.cloudsecurityalliance.org/research/csa-research-note-artex-agentic-pentest-tool-korean-banks-20/ (accessed 2026-11-06)
- **huntress2026connectwiseai**: Huntress, *AI, Scripts, Operator: Inside the ConnectWise Attack*, 2026-10-26. https://www.huntress.com/blog/connectwise-attack-ai (accessed 2026-11-06)
