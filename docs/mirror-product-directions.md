# MIRROR — Product Direction & Concept Notes

> Last updated: 2026-12-16  
> Status: Product concept / direction document  
> Scope: This document captures the MIRROR-related product ideas and decisions discussed so far. It is not a complete technical specification or implementation plan.

---

## 1. Product Vision

**MIRROR** is a personal system that reflects how a person thinks, decides, acts, and changes over time.

Its central concept is a persistent **Digital Life**: a digital entity shaped by the user's real decisions, actions, experiences, and reflections.

The Digital Life is not simply:
- an AI chatbot with a visual avatar;
- a virtual pet that grows through repeated interaction;
- a personality test that assigns fixed labels;
- a game character whose progress is determined by points or activity volume.

Instead, it should become a continuously evolving representation of the user's patterns of judgment and behavior. The user shapes its identity and appearance; their real-life experiences provide the evidence that shapes its development.

Possible brand language:

- **MIRROR — Your Life, Taking Shape.**
- **Your Life. Reflected.**

A guiding idea:

> The user chooses what the digital life looks like. Their real decisions and experiences shape what it becomes.

---

## 2. Product Structure and Relationship to MARKET MIND

MIRROR is the umbrella product and long-term system. **Digital Life** is its central experience and evolving entity.

**MARKET MIND** is the first domain-specific application within this broader direction. It focuses on investment decisions: recording a thesis, preserving the original judgment, tracking evidence and outcomes, and conducting structured reviews.

The relationship is:

- **MIRROR:** the overall product world and personal decision-growth system.
- **Digital Life / MIRROR LIFE:** the persistent digital entity and its growth experience.
- **MARKET MIND:** the first practical decision-recording and evaluation module.

The longer-term possibility is to connect other decision domains—such as career, learning, and business—without prematurely building them all.

MIRROR should not become a collection of unrelated tools. The shared foundation is the user's decisions, experiences, evidence, reflection, and long-term behavioral patterns.

---

## 3. Digital Life — User-Created Visual Identity

### 3.1 Four visual directions

The visual system must not force users to select only one predefined style. Users can select **A, B, C, and D together**, combine them, or describe an entirely custom form.

| Direction | Concept | Possible visual language |
|---|---|---|
| **A — Biological evolution** | A life-form based on natural organisms | Brain, organs, skeleton, protective structures, limbs, biological growth |
| **B — Science fiction** | A synthetic or technologically evolved life-form | Digital neural networks, energy cores, crystals, luminous circuits, organic-mechanical structures |
| **C — Humanoid avatar** | A human-like digital counterpart | Face, body, posture, expression, and appearance that evolve over time |
| **D — Abstract / unknown life** | A non-human form without fixed anatomy | Abstract structures, tentacles, distributed perception, Cthulhu-like or unfamiliar life-forms |

These are visual vocabularies, not mutually exclusive character classes.

Examples of combinations:
- A + B: biological organism with a digital neural system.
- B + D: abstract cosmic intelligence made of energy and network structures.
- A + D: deep-sea or alien organism with unfamiliar anatomy.
- C + B: humanoid avatar with synthetic organs and luminous neural structures.
- A + B + C + D: a fully custom hybrid.

A user might describe a form in natural language, for example:

> A deep-sea organism fused with a cosmic neural network, with translucent bones, a luminous brain, and tentacles that act as sensory organs.

The system should support this kind of open-ended creation rather than limiting the user to a fixed set of skins.

### 3.2 Appearance and growth data must be separate

A critical design principle:

**Changing the Digital Life's appearance must not change its underlying growth attributes or history.**

The user should be free to redesign the entity, change its style, or move from a biological form to an abstract one without erasing or manipulating its actual development record.

The same internal growth state can be expressed through different visual forms. For example, stronger perception might appear as more developed eyes, sensory organs, tentacles, or a denser neural network, depending on the user's chosen visual language.

### 3.3 Three visual layers

A possible rendering model:

1. **Base Form** — the basic body or visual identity selected or created by the user.
2. **Growth Anatomy** — organs, structures, and features that reflect long-term development.
3. **Visual Effects** — particles, light, texture, animation, and other expressive effects.

This separation allows the product to preserve a stable identity while showing gradual change.

---

## 4. Growth System — How the Digital Life Evolves

The growth model should reflect both the **decision process** and the **eventual outcome**.

The current direction is:

- The quality of the process determines the foundation of growth.
- Execution and behavior provide additional evidence.
- Outcomes calibrate the user's expectations and judgment.
- Reflection and adaptation influence longer-term development.

A good outcome should not automatically mean good decision-making. A profitable investment can result from a poor process or luck. A loss does not automatically mean the decision was poor if the reasoning and risk management were sound.

### 4.1 Proposed shared attributes

The current proposed model contains six dimensions:

| Attribute | Meaning | Example evidence |
|---|---|---|
| **Cognition** | Reasoning, logic, evidence evaluation, and hypothesis formation | Clear reasoning, relevant evidence, explicit assumptions |
| **Perception** | Information gathering and recognition of relevant signals | Identifying important information, noticing changes in the environment |
| **Resilience** | Risk awareness, preparation, and handling uncertainty | Risk scenarios, downside planning, defined boundaries |
| **Discipline** | Consistency between plans and actions | Following a plan, controlling impulsive actions |
| **Reflection** | Reviewing decisions and learning from errors | Identifying mistakes, explaining discrepancies, recording lessons |
| **Adaptability** | Updating judgments in response to new evidence | Revising a thesis when assumptions change |

These are product-level behavioral dimensions, not psychological diagnoses or objective measurements of a person's worth.

### 4.2 Process and outcome

The proposed evaluation structure may consider:

- **Process quality:** evidence, reasoning, assumptions, and risk awareness.
- **Execution quality:** whether actions followed the intended plan.
- **Outcome calibration:** how actual outcomes compare with expectations.
- **Reflection quality:** whether the user identifies errors and makes useful adjustments.

An early conceptual weighting discussed was:

- Process quality: 50%
- Execution quality: 20%
- Outcome calibration: 20%
- Reflection quality: 10%

These weights are only an initial experiment, not a validated formula. The system should preserve dimension-level assessments rather than relying only on one total score.

A possible growth calculation concept is:

`Growth Δ = Relevance × Quality × Evidence Confidence × Significance`

Where:
- **Relevance:** how closely the decision relates to a particular attribute.
- **Quality:** how well the user demonstrated the relevant behavior.
- **Evidence Confidence:** how reliable and sufficient the available evidence is.
- **Significance:** how important the event is to the user's development.

The actual scoring method still needs testing and refinement.

### 4.3 Growth should be evidence-based

The growth engine should not award progress merely because the user:
- creates many records;
- chats frequently with the AI;
- repeats easy actions;
- receives a positive outcome.

Instead, growth should depend on meaningful evidence and the quality of behavior.

Every important assessment should be explainable:
- What event caused the change?
- Which evidence supports it?
- Which attribute was affected?
- How confident is the system?
- Which assessment or algorithm version was used?

Users should be able to inspect, question, supplement, or challenge an assessment.

### 4.4 Three levels of evolution

A possible progression model:

1. **Micro Growth** — small changes after meaningful individual events.
2. **Structural Evolution** — organs or structures develop after sustained evidence accumulates.
3. **Metamorphosis** — larger changes in form or developmental stage after long-term patterns emerge.

One failure should not permanently damage or degrade the Digital Life. Growth may slow or temporarily stagnate, but the system should allow recovery and renewed development.

---

## 5. AI Role — A Co-Evolving Companion

The current direction is for AI to act as a **co-evolving companion**, not merely a command-based assistant.

The intended experience is that the AI has continuity: it can refer to past decisions, recognize recurring patterns, explain changes, and help the user think through future choices.

This does not require claiming that the AI has real consciousness or human feelings. The product can create a consistent role, memory, and interaction style without making misleading claims about sentience.

### 5.1 Four interaction modes

- **Companion:** maintains continuity and provides a familiar interaction experience.
- **Observer:** identifies patterns across the user's decisions and behavior.
- **Thinker:** explores alternatives, challenges assumptions, and raises risks.
- **Evolver:** explains changes in the Digital Life and discusses possible growth directions.

### 5.2 Division of responsibility

The AI should interpret, communicate, and explain. It should not independently write or manipulate the Digital Life's underlying growth attributes.

A safer division is:

- **AI layer:** understands context, extracts evidence, proposes assessments, explains patterns, and interacts with the user.
- **Growth engine:** validates evidence, applies explicit rules, calculates changes, and updates the state.
- **User:** can inspect the reasoning, add context, and challenge assessments.

This prevents unsupported AI output from silently becoming permanent product data.

### 5.3 Memory model

A possible memory structure:

- **Episodic Memory:** specific decisions, events, and experiences.
- **Semantic Memory:** accumulated knowledge, concepts, and established beliefs.
- **Behavioral Memory:** recurring patterns in how the user decides and acts.
- **Identity Memory:** the Digital Life's name, visual configuration, preferences, and interaction history.

Important conclusions should remain traceable to the events and evidence from which they were derived.

---

## 6. Product Experience and Information Architecture

The main interface should feel like a place where the Digital Life exists, rather than a conventional analytics dashboard.

A possible four-part structure:

### Life
The Digital Life's home:
- current visual form;
- growth attributes;
- anatomy and development stage;
- current state and recent changes;
- direct interaction with the AI companion.

### Mind
The thinking and analysis space:
- AI dialogue;
- historical decision analysis;
- recurring behavioral patterns;
- alternative perspectives and future questions.

### Evolution
The development record:
- growth timeline;
- attribute changes;
- anatomy changes;
- visual snapshots;
- explanations of why evolution occurred.

### Memory
The record and knowledge space:
- decisions;
- experiences;
- research;
- reviews;
- important events;
- connected external knowledge.

The experience should make the Digital Life feel continuous and recognizable, while keeping the underlying evidence accessible.

---

## 7. Relationship with Obsidian

MIRROR should **coexist with Obsidian, not compete with it**.

A possible division:

- **Obsidian:** user-owned notes, knowledge organization, writing, and personal knowledge management.
- **MIRROR:** structured decisions, evidence, outcomes, behavioral patterns, and Digital Life growth.

Possible integration path:

1. Markdown import and export.
2. User-selected note and folder linking.
3. An official Obsidian plugin.
4. More advanced event and knowledge synchronization.

The system should not automatically ingest an entire vault. Users should choose which notes or folders to connect.

Original decision records in MIRROR must remain protected from being overwritten by external note synchronization.

---

## 8. Technical Direction

The architecture should separate four concerns:

1. **Decision and Experience Layer** — MARKET MIND and future domain modules provide structured events.
2. **Growth Engine** — evaluates evidence and calculates growth changes.
3. **Life State** — stores the Digital Life's attributes, identity, and historical snapshots.
4. **Rendering Engine** — translates the current state and visual configuration into a visual entity.

AI and memory services sit alongside these layers, interpreting events and supporting interaction without bypassing the growth engine.

### Possible technology choices

- **Application:** Next.js + React.
- **Database and backend:** Supabase + PostgreSQL.
- **Early visual prototype:** SVG, layered 2D assets, and simple animations.
- **Later 3D rendering:** Three.js / React Three Fiber.
- **3D assets:** GLB / glTF, modular models, skeletons, morph targets, shaders, and particles.
- **Background processing:** worker or queue for assessments and evolution events.

### Progressive visual implementation

Avoid starting with a fully generative 3D organism system.

A more practical sequence:

- **Phase 1:** layered 2D or SVG prototype; validate identity, growth, and interaction.
- **Phase 2:** lightweight 3D scene using Three.js / React Three Fiber.
- **Phase 3:** modular 3D anatomy and procedural assembly.
- **Phase 4:** AI-assisted asset creation combined with controlled procedural composition.

The visual engine should not be coupled directly to the scoring algorithm.

---

## 9. Data and Integrity Principles

The existing MARKET MIND system uses immutable decision records. MIRROR should preserve the same philosophy.

Key principles:

1. Original decisions and source evidence should not be silently rewritten by the growth system.
2. Growth events should be append-only.
3. Current state should be reconstructable from historical growth events.
4. Growth calculations should be idempotent: the same source event must not grant growth repeatedly.
5. Every assessment should record its evidence, confidence, source, and algorithm version.
6. Visual customization must not modify the underlying growth state.
7. User data should be private by default, with clear controls for access, export, and deletion.

Possible future data entities include:

- `life_profiles` — identity and visual configuration.
- `life_attributes` — current attribute values and confidence.
- `growth_assessments` — proposed evaluations and supporting evidence.
- `life_growth_events` — append-only growth changes.
- `life_snapshots` — historical state snapshots.
- `life_evolution_rules` — explicit evolution conditions.
- `life_visual_assets` — reusable visual components.
- `life_memories` — categorized memories and source links.
- `life_conversations` — interaction sessions.

These are conceptual entities only. They should not be merged into the existing MARKET MIND database without a separate design and migration review.

---

## 10. Risks and Design Constraints

### Gamification replacing real development
If growth is driven by activity volume, users will optimize for points rather than better decisions.

**Constraint:** growth must depend on meaningful evidence and behavior quality.

### AI assessment errors
AI may misunderstand context or overstate conclusions.

**Constraint:** assessments need evidence, confidence, traceability, and user challenge mechanisms.

### Negative emotional effects
A system that visibly punishes failure may discourage reflection or create unnecessary pressure.

**Constraint:** no permanent degradation from isolated failures; support recovery and user control over appearance.

### Visual instability
Regenerating the entire creature after every event may destroy visual continuity and make historical states impossible to reproduce.

**Constraint:** use stable base forms and modular anatomy; apply controlled changes over time.

### Privacy
A long-term decision and memory system may contain highly personal information.

**Constraint:** private by default, selective integrations, clear data controls, and no unapproved exposure of personal decisions.

### Overbuilding before validation
A complex life simulation could consume substantial engineering effort before its core value is proven.

**Constraint:** validate the smallest meaningful experience before building advanced 3D generation or cross-domain intelligence.

---

## 11. Proposed Roadmap

### P0 — Protect the existing foundation
- Complete the independent security review of MARKET MIND.
- Complete the remaining demo-mode integration and acceptance work.
- Avoid destabilizing the existing immutable decision architecture.

### P1 — Define MIRROR clearly
- Finalize the MIRROR product vision and terminology.
- Write a separate Life System PRD.
- Define the boundary between MARKET MIND and the shared MIRROR system.
- Specify the first version of the six growth attributes and evidence model.

### P2 — Build a small Digital Life prototype
The prototype should test only the essential loop:

1. User creates a Digital Life and chooses or describes its visual form.
2. A meaningful decision or experience is recorded.
3. The system evaluates relevant evidence.
4. The growth engine updates the relevant attributes.
5. The Digital Life changes in a small, explainable way.
6. The user can inspect why the change happened.

The first prototype does not need a complex 3D body. A stable 2D or lightweight visual representation is sufficient.

### P3 — Validate the experience
Questions to test:

- Do users want to create and maintain a Digital Life?
- Do they understand why it changes?
- Do they trust the growth assessments?
- Does visible evolution encourage useful reflection?
- Does the experience make users more willing to record meaningful decisions?
- Does it feel like a long-term mirror of their behavior rather than a virtual pet?

### P4 — Expand carefully
Only after validation:
- add advanced 3D anatomy and procedural evolution;
- add Obsidian integration;
- introduce additional decision domains such as career, learning, and business;
- deepen long-term memory and cross-domain pattern recognition.

---

## 12. Current Decisions vs. Open Questions

### Current direction

- MIRROR is the umbrella product vision.
- Digital Life is the central evolving entity.
- Users can combine all four visual directions—biological, science fiction, humanoid, and abstract—or fully customize the form.
- Visual identity and internal growth data are separate.
- Growth reflects both process and outcome, with process as the foundation and outcomes used for calibration.
- The proposed shared attributes are Cognition, Perception, Resilience, Discipline, Reflection, and Adaptability.
- AI acts as a continuous co-evolving companion, while a controlled growth engine owns state changes.
- Obsidian is an integration partner, not a competitor.
- MARKET MIND is the first domain-specific application and a potential source of structured decision evidence.

### Still to be decided and validated

- The exact scoring and calibration method for each growth attribute.
- How much of an assessment is automated versus confirmed by the user.
- The initial Digital Life creation and customization experience.
- The minimum visual system needed for the first prototype.
- How to represent uncertainty and low-confidence growth.
- How to handle conflicting evidence across different life domains.
- What the first measurable product success criteria should be.

---

*This document records the current MIRROR product direction. It is intentionally separate from implementation-specific MARKET MIND documentation. Update it when a product decision is validated or materially changed.*

---

## 13. Current Project Status — Paused (2026-12-16)

**MIRROR is currently on hold due to limited compute resources.**

The project has reached a stage where its next meaningful steps depend on sustained AI inference and compute capacity, particularly for the intended long-term companion, memory, reasoning, and Digital Life experience. Those requirements cannot currently be supported, so active development is paused.

This is a resource constraint, not a conclusion that the product direction has been fully validated or disproven. The existing concepts, product directions, design notes, architecture explorations, and code are being preserved as they are. No new implementation phase is currently planned, and there is no committed restart date.

The current decision is to leave the broader MIRROR vision dormant rather than continue building a reduced version that would not represent the intended experience. The existing MARKET MIND foundation and project materials remain in the repository for future reference.

