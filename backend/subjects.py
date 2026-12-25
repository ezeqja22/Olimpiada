"""Subject names: stored in English, but people also write them in Albanian."""
import unicodedata

# The same pairs as subjectNames in the frontend's navigation.js.
ALBANIAN = {"matematike": "Mathematics", "fizike": "Physics", "kimi": "Chemistry", "biologji": "Biology",
            "informatike": "Computer Science", "te tjera": "Other"}
ENGLISH = {name.casefold(): name for name in ALBANIAN.values()}


def canonical_subject(value: str) -> str:
    """The stored English name for a subject written in either language, or the text itself if it is another subject."""
    text = " ".join(value.split())
    plain = "".join(char for char in unicodedata.normalize("NFKD", text) if not unicodedata.combining(char)).casefold()
    return ALBANIAN.get(plain) or ENGLISH.get(plain) or text


def same_subject(first: str, second: str) -> bool:
    return canonical_subject(first).casefold() == canonical_subject(second).casefold()
