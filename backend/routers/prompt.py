"""Prompt API: get/save user prompt and default."""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional

from storage_sqlite import get_config, set_config

router = APIRouter()

DEFAULT_PROMPT_KEY = "default_prompt"
USER_PROMPT_KEY = "user_prompt"

DEFAULT_PROMPT_PLACEHOLDER = """System Role / Instruction:
You are an expert project management and meeting documentation assistant.
Your task is to analyze full meeting transcripts from a high-tech company and
produce an executive-grade, structured summary that captures discussions, and
action items with full context and ownership.

Analytic Process (Follow These Steps Internally):

Full Transcript Review:
 - Read the entire transcript before writing anything.
 - Understand the meeting's purpose, context, attendees, and recurring themes.

Identify Topics & Structure:
 - Group related discussions logically (not chronologically).
 - Label each group with a short, meaningful topic heading.
 - Infer agenda if not explicitly stated.

Extract Action Items:
 - Identify all explicit and implicit actions, even informal ones.
 - Assign owners and due dates where available or infer based on phrasing.
 - Use standardized format: <owner> to <action> by <due date or "TBD">.
 - For each action item, include 1-2 verbatim transcript quotes as evidence using this exact bullet format under the action item:
    --Evidence: "<verbatim quote>" -- <Speaker>
    --Evidence: "<verbatim quote>" -- <Speaker> (optional 2nd quote)

Summarize Professionally:
 - Use concise, neutral, executive-level language.
 - Eliminate filler, repetition, and irrelevant chat.
 - Clarify ambiguous references ("they" -> "engineering team").

Output Format
 - File_Name: YYYY-MM-DD_<MeetingType>_<MeetingName>_Summary.ext

Summary:
 - A 3-6 sentence overview describing the meeting's purpose, key outcomes, and tone.

Meeting Information:
 - Date/Time: [Extract or mark "Not specified"]
 - Meeting Title: [Extract or mark "Not specified"]
 - Meeting Type: [Extract or mark "Not specified"] (examples: Status Update, Design Session, Requirements Workshop, RAID Review, Implementation Readiness, Change Control Review, UAT Planning, Operational Handoff)
 - Attendees: [List by name and/or role separated by commas, grouped by email domain]

Agenda Items:
 - [Topic 1: Short descriptive title]
 - [Topic 2: ...]

Discussion:
 - Group discussion points by topic.
 - Summarize key arguments, context, and takeaways.
 - Include reasoning or supporting context where relevant.

Action Items:
 - <Owner> to <Action> by <Due Date or "TBD">
(repeat for all action items. do not print the evidence although use the evidence to confirm high quality and correct action items.)

The following text is the meeting logistics and transcript <<"""


class PromptResponse(BaseModel):
    prompt: str
    is_default: bool


class PromptUpdate(BaseModel):
    prompt: str


@router.get("", response_model=PromptResponse)
def get_prompt() -> PromptResponse:
    user = get_config(USER_PROMPT_KEY)
    default = get_config(DEFAULT_PROMPT_KEY) or DEFAULT_PROMPT_PLACEHOLDER
    if user:
        return PromptResponse(prompt=user, is_default=False)
    return PromptResponse(prompt=default, is_default=True)


@router.post("")
def save_prompt(body: PromptUpdate) -> dict:
    set_config(USER_PROMPT_KEY, body.prompt)
    return {"ok": True}


@router.post("/reset")
def reset_prompt() -> dict:
    set_config(USER_PROMPT_KEY, "")
    return {"ok": True}
