from __future__ import annotations

from pydantic import BaseModel


class Provider(BaseModel):
    id: str
    name: str
    command_count: int
    group_count: int


class CommandSummary(BaseModel):
    id: int
    provider: str
    path: str
    name: str
    full_command: str
    is_group: bool
    child_count: int
    description: str


class Option(BaseModel):
    name: str
    aliases: list[str]
    type: str | None
    required: bool
    help: str


class ControlMapping(BaseModel):
    id: str
    title: str
    family: str
    description: str
    nist_url: str
    withdrawn: bool
    method: str            # "rule" (unreviewed) | "reviewed"
    reason: str            # why the rule maps this command to this control
    rule_ids: list[str]
    reviewer: str | None
    review_note: str | None
    score: float | None
    narrative: str | None
    confidence: float | None


class Breadcrumb(BaseModel):
    name: str
    path: str


class CommandDetail(CommandSummary):
    breadcrumbs: list[Breadcrumb]
    options: list[Option]
    subcommands: list[CommandSummary]
    controls: list[ControlMapping]


class SearchHit(CommandSummary):
    rank: float


class SearchResults(BaseModel):
    query: str
    total: int
    facets: dict[str, int]
    hits: list[SearchHit]


class Control(BaseModel):
    id: str
    title: str
    family: str
    description: str
    nist_url: str
    withdrawn: bool
    command_count: int


class ControlCommand(CommandSummary):
    score: float | None


class ControlFull(BaseModel):
    id: str
    title: str
    family: str
    description: str
    guidance: str
    incorporated_into: str
    nist_url: str
    withdrawn: bool
    reviewed_count: int
    command_count: int
    provider_counts: dict[str, int]
    commands: list[ControlCommand]


class AskHit(CommandSummary):
    similarity: float
    strength: str  # "strong" | "good" | "weak"


class ControlBrief(BaseModel):
    id: str
    title: str
    family: str
    nist_url: str
    withdrawn: bool
    similarity: float | None = None


class MappedControl(ControlBrief):
    rank: int
    method: str
    reason: str
    narrative: str | None = None


class CommandControls(BaseModel):
    """Answer to "which NIST controls map to <command>?"."""
    command: CommandSummary
    controls: list[MappedControl]


class AskResponse(BaseModel):
    question: str
    search_text: str
    providers: list[str]
    best: list[AskHit]
    related: list[AskHit]
    controls: list[ControlBrief]
    command_controls: CommandControls | None = None
    control_commands: ControlFull | None = None  # set for "which commands map to AC-2?"
    mode: str = "task"                 # "task" (find commands) | "controls" (controls for a command)
    topic: str = ""                    # what was searched, for follow-up questions
    summary: str = ""                  # one plain-language sentence built from the results
    interpreted_as: str | None = None  # set when a follow-up was resolved from the previous answer
