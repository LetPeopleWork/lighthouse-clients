// The build-time decision that turns the skills/ tree into the catalog the server serves, and the switch
// that decides whether the server announces it. The tree is chosen freely in init (every combination of a
// small folder set), so each invariant is checked over every tree of that size, not over one example.
module skillCatalogBuild {
  type FileKind = str  // "skill" (SKILL.md), "reference" (references/*.md), "evals" (anything under evals/)

  type Folder = {
    hasSkillMd: bool,
    nameMatches: bool,      // frontmatter name equals the folder name
    descriptionLength: int, // characters of the frontmatter description after YAML folding
    files: Set[FileKind],
  }

  pure val FOLDERS = Set("a", "b")
  pure val KINDS = Set("skill", "reference", "evals")
  pure val DESCRIPTION_LIMIT = 1024

  // Build outcome: either refused, naming every folder at fault, or built with the served (folder, file) pairs.
  type Outcome = { refused: bool, faulty: Set[str], served: Set[(str, FileKind)] }

  pure def folderIsValid(f: Folder): bool =
    f.hasSkillMd and f.nameMatches and f.descriptionLength >= 1 and f.descriptionLength <= DESCRIPTION_LIMIT

  // collectServedSkills: the pure core of the build step (packages/mcp-core/build/collectServedSkills.ts).
  pure def collect(tree: str -> Folder): Outcome =
    val faulty = FOLDERS.filter(n => not(folderIsValid(tree.get(n))))
    if (faulty.size() > 0)
      { refused: true, faulty: faulty, served: Set() }
    else
      { refused: false, faulty: Set(),
        served: FOLDERS.map(n => tree.get(n).files.exclude(Set("evals")).map(k => (n, k))).flatten() }

  // skillsSwitchOf: the value of LIGHTHOUSE_SKILLS_ENABLED (packages/mcp-core/src/skillsSwitch.ts).
  pure val SWITCH_VALUES = Set("unset", "true", "false", "FALSE", "garbage")
  pure def skillsServed(value: str): bool = not(value == "false" or value == "FALSE")

  var tree: str -> Folder
  var outcome: Outcome
  var switchValue: str
  var announcesSkills: bool
  var toolsListed: bool

  action init = all {
    nondet hasA = Set(true, false).oneOf()
    nondet hasB = Set(true, false).oneOf()
    nondet nameA = Set(true, false).oneOf()
    nondet nameB = Set(true, false).oneOf()
    nondet descA = Set(0, 1, 1024, 1025).oneOf()
    nondet descB = Set(0, 1, 1024, 1025).oneOf()
    nondet filesA = KINDS.powerset().filter(s => s.contains("skill") iff hasA).oneOf()
    nondet filesB = KINDS.powerset().filter(s => s.contains("skill") iff hasB).oneOf()
    nondet sv = SWITCH_VALUES.oneOf()
    val t = Map(
      "a" -> { hasSkillMd: hasA, nameMatches: nameA, descriptionLength: descA, files: filesA },
      "b" -> { hasSkillMd: hasB, nameMatches: nameB, descriptionLength: descB, files: filesB },
    )
    all {
      tree' = t,
      outcome' = collect(t),
      switchValue' = sv,
      announcesSkills' = (not(collect(t).refused) and skillsServed(sv)),
      toolsListed' = not(collect(t).refused),
    }
  }

  action step = all {
    tree' = tree, outcome' = outcome, switchValue' = switchValue,
    announcesSkills' = announcesSkills, toolsListed' = toolsListed,
  }

  // A built catalog holds only valid folders.
  val builtOnlyFromValidFolders = not(outcome.refused) implies FOLDERS.forall(n => tree.get(n).hasSkillMd and tree.get(n).nameMatches and tree.get(n).descriptionLength >= 1 and tree.get(n).descriptionLength <= 1024)
  // No file from evals/ is ever served.
  val evalsNeverServed = outcome.served.forall(p => p._2 != "evals")
  // Every non-evals file of every folder is served when the build succeeds (nothing silently dropped).
  val everyOtherFileServed = not(outcome.refused) implies
    FOLDERS.forall(n => tree.get(n).files.forall(k => k == "evals" or outcome.served.contains((n, k))))
  // A refusal names every faulty folder at once, and only those.
  val refusalNamesEveryFaultyFolder = outcome.refused implies
    (outcome.faulty == FOLDERS.filter(n => not(folderIsValid(tree.get(n)))) and outcome.faulty.size() > 0)
  // Off means no skills extension is announced; only the exact value false (any case) turns it off.
  val offAnnouncesNothing = (switchValue == "false" or switchValue == "FALSE") implies not(announcesSkills)
  val onWhenNotFalse = (not(outcome.refused) and not(switchValue == "false" or switchValue == "FALSE")) implies announcesSkills
  // The tools never depend on the switch.
  val toolsIndependentOfSwitch = not(outcome.refused) implies toolsListed
}
